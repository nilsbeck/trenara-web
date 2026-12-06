import { describe, it, expect } from 'vitest';
import type { Schedule, ScheduledTraining } from '#lib/server/trenara/types.js';
import { activityEntry } from '../../test-utils/activity-week';
import { findRaceResult } from './race-result';

const RACE_DAY = '2026-12-06';

function training(
	id: number,
	day: string,
	overrides: Partial<ScheduledTraining> = {}
): ScheduledTraining {
	return {
		id,
		day: 6,
		day_long: day,
		title: 'Race',
		cross_type: null,
		can_change_pacing_plan: false,
		training: { total_time_in_sec: 12600 },
		...overrides
	} as ScheduledTraining;
}

function week(
	trainings: ScheduledTraining[],
	entries: ReturnType<typeof activityEntry>[]
): Schedule {
	return {
		id: 1,
		start_day: 0,
		start_day_long: '2026-11-30',
		training_week: 20,
		type: 'ultimate',
		trainings,
		strength_trainings: [],
		entries
	};
}

const raceRun = activityEntry({
	id: 900,
	start_time: `${RACE_DAY}T09:01:12+01:00`,
	name: 'Valencia Marathon',
	distance: '42.41km',
	time: '3:27:44',
	pace: '04:54 min/km'
});

describe('findRaceResult', () => {
	it('reads the activity paired with the session Trenara marks as the race', () => {
		const schedule = week(
			[
				training(1, '2026-12-04', { title: 'Shakeout' }),
				training(2, RACE_DAY, { can_change_pacing_plan: true })
			],
			[raceRun]
		);
		expect(findRaceResult(schedule, RACE_DAY)).toEqual({
			time: '3:27:44',
			pace: '04:54 min/km',
			distance: '42.41km'
		});
	});

	it('falls back to the day’s only run once the race is no longer marked', () => {
		const schedule = week([training(2, RACE_DAY)], [raceRun]);
		expect(findRaceResult(schedule, RACE_DAY)?.time).toBe('3:27:44');
	});

	it('guesses nothing on a race day with two unmarked runs', () => {
		const schedule = week([training(2, RACE_DAY), training(3, RACE_DAY)], [raceRun]);
		expect(findRaceResult(schedule, RACE_DAY)).toBeNull();
	});

	it('is null before the activity has synced', () => {
		const schedule = week([training(2, RACE_DAY, { can_change_pacing_plan: true })], []);
		expect(findRaceResult(schedule, RACE_DAY)).toBeNull();
	});

	it('does not take an activity from another day', () => {
		const dayBefore = activityEntry({ id: 901, start_time: '2026-12-05T10:00:00+01:00' });
		const schedule = week([training(2, RACE_DAY, { can_change_pacing_plan: true })], [dayBefore]);
		expect(findRaceResult(schedule, RACE_DAY)).toBeNull();
	});

	it('dates the activity by the clock it was run on, not the server’s', () => {
		// Seven in the morning in Tokyo is still the 5th in UTC, where the server
		// runs, and in Berlin, where the suite does.
		const pastMidnight = activityEntry({
			id: 902,
			start_time: `${RACE_DAY}T07:00:00+09:00`,
			time: '45:00'
		});
		const schedule = week(
			[training(2, RACE_DAY, { can_change_pacing_plan: true })],
			[pastMidnight]
		);
		expect(findRaceResult(schedule, RACE_DAY)?.time).toBe('45:00');
	});

	it('does not take a ride for the race', () => {
		const ride = activityEntry({
			id: 903,
			start_time: `${RACE_DAY}T15:00:00+01:00`,
			type: 'cycling'
		});
		const schedule = week([training(2, RACE_DAY, { can_change_pacing_plan: true })], [ride]);
		expect(findRaceResult(schedule, RACE_DAY)).toBeNull();
	});

	it('keeps a missing pace or distance as null rather than an empty string', () => {
		const bare = activityEntry({
			id: 904,
			start_time: `${RACE_DAY}T09:00:00+01:00`,
			pace: '',
			distance: ''
		});
		const schedule = week([training(2, RACE_DAY, { can_change_pacing_plan: true })], [bare]);
		expect(findRaceResult(schedule, RACE_DAY)).toEqual({
			time: '48:15',
			pace: null,
			distance: null
		});
	});
});
