import type { Cookies } from '@sveltejs/kit';
import { trainingApi, userApi } from '#lib/server/trenara/index.js';
import { goalHistoryDAO } from '#lib/server/db/goal-history.js';
import { predictionHistoryDAO } from '#lib/server/db/prediction-history.js';
import { refreshShareSnapshot, revokeStaleShares } from '#lib/server/share/refresh.js';
import { stripPaceUnit } from './chart-points';
import type { Goal } from '#lib/server/trenara/types.js';
import { addDays, parseLocalDateString, toLocalDateString, weekAnchorOf } from '#lib/utils/date.js';
import { findRaceResult, type RaceResult } from '#lib/utils/race-result.js';

/**
 * Writing the runner's history from what Trenara says, not from what a browser
 * sends.
 *
 * Two problems met here, and they turned out to be the same problem.
 *
 * The values used to be composed in `goal-card.svelte` and posted up: the
 * server validated their *shape* with Zod and stored whatever arrived. So the
 * goal archive — a record meant to be trusted years later, after the goal it
 * describes is gone from the API — was authored by the client, and a runner
 * could rewrite their own past by hand. The server had the authoritative
 * source the whole time: `getUserStats` and `getGoal` are one cached call away.
 *
 * And because the recording lived in a component, it only happened when
 * somebody opened the page it was on. Nobody looks at the goal card for a
 * fortnight and the series has a fortnight-shaped hole in it, permanently —
 * the API only ever returns today's prediction, so a day not written down is a
 * day gone. Reading the source server-side means it can also be recorded from
 * the loads that already hold it.
 *
 * Both are best-effort by design: this is a side record, and failing to write
 * it must never fail the page that triggered it.
 */

export interface RecordResult {
	stored: boolean;
}

/**
 * Record today's predictions, as Trenara currently reports them.
 *
 * Idempotent: `prediction_history` is unique on `(user_id, recorded_at)` and
 * the DAO only writes when something changed, so calling this on every
 * dashboard load costs one query and produces at most one row a day.
 */
export async function recordCurrentPrediction(
	cookies: Cookies,
	userId: number
): Promise<RecordResult> {
	const stats = await userApi.getUserStats(cookies);
	const best = stats?.best_times;

	const time = best?.time_for_goal;
	const pace = stripPaceUnit(best?.pace_for_goal);
	if (!time || !pace) return { stored: false };

	const time10k = best?.time_for_10;
	const pace10k = stripPaceUnit(best?.pace_for_10);

	const result = await predictionHistoryDAO.storeIfChanged(
		userId,
		time,
		pace,
		time10k && pace10k ? { time: time10k, pace: pace10k } : null,
		{
			time5k: best?.time_for_5,
			timeHalf: best?.time_for_half_marathon,
			timeMarathon: best?.time_for_marathon
		}
	);

	return { stored: result.stored };
}

/**
 * How long after race day the archive keeps looking for the race in the plan.
 * A watch normally syncs within the hour; a fortnight covers one left in a
 * drawer, and bounds the extra week read for a race that was never run.
 */
const RESULT_WINDOW_DAYS = 14;

/**
 * The race result, if it is time to look for one and the plan has it.
 *
 * Looked for from the day before race day: this runs on a server in UTC, and
 * a race run at eight in the morning in Tokyo has finished before the
 * server's calendar reaches that day. Before that there is nothing to find and
 * no week is read; within the window it is the week holding race day, asked
 * for by the anchor the dashboard's own month read uses, so on race week it is
 * the dashboard's cached copy rather than another request to Trenara.
 *
 * Never rejects: a week that cannot be read leaves the result to the next
 * visit and must not stop the goal itself being archived.
 *
 * The goal page reads it too, for the card's "Goal Completed": it holds no
 * plan of its own, and this is the same cached week `keepHistory` asks for.
 */
export async function readRaceResult(cookies: Cookies, goal: Goal): Promise<RaceResult | null> {
	const raceDay = parseLocalDateString(goal.end_date);
	if (!raceDay) return null;

	const day = toLocalDateString(new Date());
	if (day < toLocalDateString(addDays(raceDay, -1))) return null;
	if (day > toLocalDateString(addDays(raceDay, RESULT_WINDOW_DAYS))) return null;

	const timestamp = Math.floor(weekAnchorOf(raceDay).getTime() / 1000);
	try {
		return findRaceResult(await trainingApi.getSchedule(cookies, timestamp), goal.end_date);
	} catch {
		return null;
	}
}

/**
 * Archive the goal that is current right now.
 *
 * Runs for active goals too, not only finished ones: `/api/goal` only ever
 * returns the goal in force today, so a goal replaced before anyone looked
 * would otherwise be lost for good. The table upserts on
 * `(user_id, goal_name, end_date)`, so repeat calls refresh the stored final
 * prediction rather than piling up rows.
 *
 * Around race day it also records how the race went (`readRaceResult`), and
 * once it has, stops refreshing the final prediction: Trenara predicts from
 * the runner's runs, the race among them, so the reading after it is a
 * prediction made from the result and no longer the one the race was run
 * against. The row keeps the last one from before.
 */
export async function archiveCurrentGoal(cookies: Cookies, userId: number): Promise<RecordResult> {
	const [goal, stats] = await Promise.all([
		trainingApi.getGoal(cookies),
		userApi.getUserStats(cookies).catch(() => null)
	]);

	if (!goal?.name || !goal.start_date || !goal.end_date) return { stored: false };

	const goalPace = stripPaceUnit(goal.pace);
	if (!goal.time || !goalPace) return { stored: false };

	const result = await readRaceResult(cookies, goal);

	const archived = await goalHistoryDAO.archiveGoal(userId, {
		goal_name: goal.name,
		distance: goal.distance,
		goal_time: goal.time,
		goal_pace: goalPace,
		start_date: goal.start_date,
		end_date: goal.end_date,
		...(result
			? {
					result_time: result.time,
					result_pace: stripPaceUnit(result.pace),
					result_distance: result.distance
				}
			: {
					final_predicted_time: stats?.best_times?.time_for_goal ?? null,
					final_predicted_pace: stripPaceUnit(stats?.best_times?.pace_for_goal)
				})
	});

	return { stored: archived.stored };
}

/**
 * Both of the above, plus keeping any shared link's snapshot current, for a
 * page load that wants the record kept up to date.
 *
 * Never rejects: a history write is a side effect of looking at the app, and a
 * page must not fail because one did.
 *
 * Handed to `afterResponse` by the page loads, not awaited by them. It used
 * to be awaited — inside the dashboard's `Promise.all`, on the reasoning that
 * it cost no wall-clock time beside six weeks of schedule — but it is two
 * Trenara reads followed by a chain of database round trips, and the page
 * needs nothing it writes: the chart overlays today's reading from the stats
 * it already holds (`withCurrentReading`). Left running without
 * `afterResponse` it would not be reliable, since a serverless function can be
 * frozen the moment it has answered; with it, the invocation stays alive until
 * this settles.
 *
 * The goal and stats are read once, here, rather than left to
 * `recordCurrentPrediction` and `archiveCurrentGoal`'s own independent reads —
 * `refreshShareSnapshot` needs them as arguments (see there for why), and
 * reading them here costs nothing extra: `trainingApi.getGoal` and
 * `userApi.getUserStats` are cached, so this joins the exact same upstream
 * call the caller's own page load already made rather than issuing a second
 * one. That shared cache entry is also what keeps this reading and the one
 * `recordCurrentPrediction`/`archiveCurrentGoal` make internally in step —
 * see "One consistency unit" in `.kiro/specs/goal-sharing/design.md`.
 *
 * The same `goal` read is also what `revokeStaleShares` uses to reconcile a
 * share against whichever goal is current now — the one signal this app ever
 * gets that a shared goal was deleted or replaced.
 */
export async function keepHistory(cookies: Cookies, userId: number): Promise<void> {
	const [goal, stats] = await Promise.all([
		trainingApi.getGoal(cookies).catch(() => null),
		userApi.getUserStats(cookies).catch(() => null)
	]);

	const labels = [
		'record prediction',
		'archive goal',
		'refresh share snapshot',
		'revoke stale shares'
	];
	const results = await Promise.allSettled([
		recordCurrentPrediction(cookies, userId),
		archiveCurrentGoal(cookies, userId),
		refreshShareSnapshot(userId, goal, stats),
		revokeStaleShares(userId, goal)
	]);

	// Best-effort means the page must never fail for these, not that a failure
	// should vanish with no trace anywhere. Before this, a schema mismatch or a
	// dead connection here left the runner with a page that looked fine and a
	// history table that silently stopped growing, with nothing in the logs to
	// say why.
	for (const [i, result] of results.entries()) {
		if (result.status === 'rejected') {
			console.error(`[keepHistory] ${labels[i]} failed for user ${userId}:`, result.reason);
		}
	}
}
