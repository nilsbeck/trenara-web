import { z, type ZodType } from 'zod';
import { MalformedResponseError } from './client';
import type { Goal, Schedule, UserStats } from './types';

/**
 * The fields of the three busiest responses that the app reads, checked
 * before anything reads them.
 *
 * `expectObject` and `expectCollections` (`shape.ts`) check the outside of a
 * response — an object, lists where lists go. Everything inside was taken on
 * trust from `types.ts`, so a field that changed type upstream surfaced as a
 * crash several components away: a `distance_value` that arrived as a string
 * does arithmetic into `NaN` silently, and a `trainings[0].id` that is
 * missing breaks every keyed `{#each}` on the dashboard at once
 * (`each_key_duplicate`). These check what those reads rely on, so the same
 * change is a 502 that names the endpoint and the field instead.
 *
 * Every object is loose: a field nobody reads is not checked, and a field
 * Trenara adds passes through untouched. `shape.ts` explains why that
 * matters — a strict schema over a reverse-engineered API fails on the API's
 * own additions, which is a worse failure than the one it prevents. What
 * `types.ts` says can be null is allowed to be null here, and no more.
 *
 * The captures in `docs/backend-api.md` are run through these in
 * `response-schemas.test.ts`, so a schema that refuses real traffic fails
 * there before it fails a runner. A field added here is read somewhere; a
 * field nobody reads is left out.
 */

const text = z.string();
const maybeText = z.string().nullable().optional();
const count = z.number();

/** `/api/goal`: what the goal card, the goal page and the history writer read. */
export const goalResponse = z.looseObject({
	id: count,
	name: text,
	start_date: text,
	end_date: text,
	distance: text,
	distance_value: count,
	time: text,
	time_in_sec: count,
	pace: text
});

/** `/api/me/stats`: the predictions, and the goal's done/to-do totals. */
export const userStatsResponse = z.looseObject({
	best_times: z
		.looseObject({
			time_for_goal: maybeText,
			pace_for_goal: maybeText,
			time_for_5: maybeText,
			pace_for_5: maybeText,
			time_for_10: maybeText,
			pace_for_10: maybeText,
			time_for_half_marathon: maybeText,
			pace_for_half_marathon: maybeText,
			time_for_marathon: maybeText,
			pace_for_marathon: maybeText
		})
		.nullable()
		.optional(),
	graph_stats: z
		.looseObject({
			goal: z
				.looseObject({ data: z.array(z.unknown()), done_value: count, todo_value: count })
				.nullable()
				.optional(),
			weeks: z.unknown().optional()
		})
		.nullable()
		.optional()
});

const scheduledTraining = z.looseObject({
	id: count,
	day_long: text,
	title: text,
	cross_type: maybeText,
	training: z.looseObject({ blocks: z.array(z.unknown()).nullable().optional() }).nullable()
});

const entry = z.looseObject({
	id: count,
	start_time: text,
	type: maybeText,
	cross_type: maybeText,
	distance_value: count,
	rpe: count.nullable(),
	ask_feedback: z.boolean().optional()
});

const strengthTraining = z.looseObject({ id: count, day: text });

/** A list the week may leave out; `expectCollections` read a missing one as empty, and so does this. */
const list = <T extends ZodType>(item: T) => z.array(item).nullable().optional();

/** `/api/schedule/week/`: every session, entry and strength session the calendar draws. */
export const scheduleResponse = z.looseObject({
	trainings: list(scheduledTraining),
	strength_trainings: list(strengthTraining),
	entries: list(entry)
});

/**
 * `value`, checked against `schema`, or a {@link MalformedResponseError}
 * naming the endpoint and the first field that did not fit — which
 * `describeFailure` answers with 502 and "Trenara sent a response this app
 * could not read".
 *
 * Hands back the value it was given, not Zod's copy: the check is a gate, and
 * a parsed copy would drop nothing (every object is loose) while costing an
 * allocation per row of a six-week month.
 */
export function expectResponse<T>(schema: ZodType, value: unknown, endpoint: string): T {
	const result = schema.safeParse(value);
	if (!result.success) {
		const issue = result.error.issues[0];
		const path = issue?.path.join('.') || '(root)';
		throw new MalformedResponseError(`${endpoint} answered with ${path}: ${issue?.message}`);
	}
	return value as T;
}

export const expectGoal = (value: unknown) =>
	expectResponse<Goal>(goalResponse, value, '/api/goal');
export const expectUserStats = (value: unknown) =>
	expectResponse<UserStats>(userStatsResponse, value, '/api/me/stats');
export const expectSchedule = (value: unknown) =>
	expectResponse<Schedule>(scheduleResponse, value, '/api/schedule/week/');
