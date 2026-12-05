/**
 * Which completed activity belongs to which planned session on one day.
 *
 * The calendar used to pair a session with the day's first entry typed `run`
 * and ignore the rest. That was right while every session was a run, and it
 * went wrong in two ways once it was not:
 *
 * - a session swapped to another activity (`cross_type`, e.g. `road_bike`)
 *   and then done as planned showed as never done — the ride synced as an
 *   entry that is not a `run`, so nothing paired with it and the day read as
 *   missed;
 * - anything else the runner did that day — a second run, a swim, a ride on a
 *   rest day — was read from Trenara and then shown nowhere at all.
 *
 * So a day's entries are now split in two: the one each session is paired
 * with, and everything left over, which the calendar lists on its own tab.
 *
 * What an entry's `type` holds for anything but a run or a strength session
 * has not been captured (`docs/backend-api.md` has only run entries), so an
 * activity is read by family rather than by exact value: `road_bike`,
 * `cycling` and `ride` are all a bike. An entry swapped from a session is
 * believed to carry that session's `cross_type`, which is the strongest
 * signal there is, and is tried first.
 */
import type { Entry, ScheduledTraining } from '#lib/server/trenara/types.js';

export type ActivityKind = 'run' | 'bike' | 'swim' | 'elliptical' | 'strength' | 'other';

/**
 * The family an activity name belongs to: a `cross_type`, an entry's `type`,
 * or `null` for a run (which is how a session that was never swapped says so).
 *
 * Matched by fragment, not by list, because only some of the values are known
 * (`trail_run` is a run, `bicycle` a bike). `crosstrainer` and `elliptical`
 * are the same machine and one family.
 */
export function activityKindOf(value: string | null | undefined): ActivityKind {
	if (!value) return 'run';
	const v = value.toLowerCase();
	if (v.includes('strength')) return 'strength';
	if (v.includes('bik') || v.includes('cycl') || v.includes('ride')) return 'bike';
	if (v.includes('swim')) return 'swim';
	if (v.includes('ellip') || v.includes('crosstrain') || v.includes('cross_train')) {
		return 'elliptical';
	}
	if (v.includes('run') || v.includes('jog')) return 'run';
	return 'other';
}

/**
 * What the runner actually did. An entry's `cross_type` names the activity a
 * swapped session was done as, so it outranks `type`; an entry with neither is
 * read as nothing in particular rather than as a run, since `null` there means
 * "not given", not "a run".
 */
export function entryKind(entry: Entry): ActivityKind {
	if (entry.cross_type) return activityKindOf(entry.cross_type);
	return entry.type ? activityKindOf(entry.type) : 'other';
}

/** What the session asks for: its `cross_type`, or a run when it has none. */
export function trainingKind(training: ScheduledTraining): ActivityKind {
	return activityKindOf(training.cross_type);
}

export interface DayMatch {
	/** The entry paired with each session, by training id. A session absent here was not done. */
	byTraining: Map<number, Entry>;
	/** The strength entry paired with the day's strength session, if both exist. */
	strength: Entry | null;
	/** Everything the day holds that no session claimed, in the order Trenara sent it. */
	unmatched: Entry[];
}

/**
 * Pair one day's sessions with that day's entries.
 *
 * Each session takes at most one entry and each entry goes to at most one
 * session, in three passes so that a weak match never takes an entry a strong
 * one wanted:
 *
 * 1. an entry carrying exactly the session's `cross_type` — Trenara's own link;
 * 2. an entry of the same family (a run for a run, any bike for a ride);
 * 3. for a swapped session only, any entry that is neither a run nor strength.
 *    The runner told Trenara they would do something other than run, so the
 *    one other activity that day is very probably it, even under a name we
 *    have not seen. A run session gets no such pass: a ride on a day a run was
 *    planned is not the run, and the day should still read as missed.
 *
 * A strength entry pairs with the day's strength session when there is one,
 * and is otherwise left over like anything else.
 */
export function matchDay(
	trainings: readonly ScheduledTraining[],
	entries: readonly Entry[],
	hasStrengthSession: boolean
): DayMatch {
	const byTraining = new Map<number, Entry>();
	const used = new Set<Entry>();
	let strength: Entry | null = null;

	if (hasStrengthSession) {
		strength = entries.find((e) => entryKind(e) === 'strength') ?? null;
		if (strength) used.add(strength);
	}

	const passes: ((t: ScheduledTraining, e: Entry) => boolean)[] = [
		(t, e) => t.cross_type != null && e.cross_type === t.cross_type,
		(t, e) => entryKind(e) === trainingKind(t),
		(t, e) => {
			if (trainingKind(t) === 'run') return false;
			const kind = entryKind(e);
			return kind !== 'run' && kind !== 'strength';
		}
	];

	for (const pass of passes) {
		for (const training of trainings) {
			if (byTraining.has(training.id)) continue;
			const entry = entries.find((e) => !used.has(e) && pass(training, e));
			if (!entry) continue;
			byTraining.set(training.id, entry);
			used.add(entry);
		}
	}

	return { byTraining, strength, unmatched: entries.filter((e) => !used.has(e)) };
}

/**
 * When the activity started, as the wall clock where it was recorded: the
 * `HH:MM` written in `start_time` itself (`2026-08-31T18:42:30+02:00` is
 * `18:42`). Read from the string rather than through `Date`, which would
 * convert it to the zone of whichever machine draws it — the server's UTC on
 * the first paint, the browser's zone after hydration.
 */
export function entryClockTime(entry: Entry): string | null {
	return /T(\d{2}:\d{2})/.exec(entry.start_time ?? '')?.[1] ?? null;
}
