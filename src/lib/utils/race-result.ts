import type { Entry, Schedule, ScheduledTraining } from '#lib/server/trenara/types.js';
import { dayKeyOf } from './date';
import { matchDay } from './entry-match';
import { isGoalRace } from './race-target';
import { isRun } from './session-setup';

/**
 * What the runner actually ran on race day, read off the week that holds it.
 *
 * Trenara's goal carries the target and its stats carry a prediction, but
 * neither says how the race went: the only record of that is the activity
 * that synced from the watch and the session the calendar pairs it with. The
 * goal archive used to keep the target and the last prediction and nothing
 * else, so the one figure a finished goal is remembered by was never written
 * down — and once the runner sets their next goal, `/api/goal` stops naming
 * the old one and the week it ended in is no longer looked at.
 */
export interface RaceResult {
	/** As Trenara writes it on the entry: `3:41:07`, `48:15`. */
	time: string;
	/** As Trenara writes it, unit included (`05:04 min/km`). */
	pace: string | null;
	/** What the watch measured, which is rarely the race's nominal distance. */
	distance: string | null;
}

/**
 * The race session on `raceDay`: the one Trenara marks as the goal race, or —
 * failing that — the day's only run.
 *
 * The fallback is there because `can_change_pacing_plan`, which is what marks
 * the goal race, has only ever been captured on a race still to be run. Once
 * the race is behind the runner Trenara may well stop offering a pacing plan
 * for it, and a result that went unrecorded for that reason would be lost
 * for good. A race day with two runs on it and neither marked is ambiguous,
 * and nothing is guessed.
 */
function raceSessionOn(trainings: readonly ScheduledTraining[]): ScheduledTraining | null {
	const marked = trainings.find(isGoalRace);
	if (marked) return marked;
	const runs = trainings.filter(isRun);
	return runs.length === 1 ? runs[0] : null;
}

/**
 * The race result on `raceDay` (`YYYY-MM-DD`), or null when there is none yet.
 *
 * Entries are dated by the wall clock written in `start_time`, not through
 * `Date`: this runs on a server in UTC, and a race started at 00:30 in Berlin
 * is the 5th there but the 6th where it was run. The written date is the
 * runner's own (`entryClockTime` reads the time the same way).
 */
export function findRaceResult(schedule: Schedule, raceDay: string): RaceResult | null {
	const trainings = schedule.trainings.filter((t) => dayKeyOf(t.day_long) === raceDay);
	const race = raceSessionOn(trainings);
	if (!race) return null;

	const entries = schedule.entries.filter((e: Entry) => dayKeyOf(e.start_time) === raceDay);
	const entry = matchDay(trainings, entries, false).byTraining.get(race.id);
	if (!entry?.time) return null;

	return { time: entry.time, pace: entry.pace || null, distance: entry.distance || null };
}
