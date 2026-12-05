import { describe, it, expect } from 'vitest';
import type { Entry, ScheduledTraining } from '#lib/server/trenara/types.js';
import {
	activityKindOf,
	entryClockTime,
	entryKind,
	matchDay,
	trainingKind
} from './entry-match.js';

function entry(id: number, type: string, crossType: string | null = null): Entry {
	return {
		id,
		type,
		cross_type: crossType,
		start_time: '2026-08-31T18:42:30+02:00'
	} as unknown as Entry;
}

function training(id: number, crossType: string | null = null): ScheduledTraining {
	return { id, cross_type: crossType } as unknown as ScheduledTraining;
}

describe('activityKindOf', () => {
	it.each([
		[null, 'run'],
		[undefined, 'run'],
		['run', 'run'],
		['trail_run', 'run'],
		['road_bike', 'bike'],
		['mountain_bike', 'bike'],
		['indoor_cycling', 'bike'],
		['Cycling', 'bike'],
		['ride', 'bike'],
		['swimming', 'swim'],
		['elliptical', 'elliptical'],
		['crosstrainer', 'elliptical'],
		['strength', 'strength'],
		['yoga', 'other']
	] as const)('%s is %s', (value, kind) => {
		expect(activityKindOf(value)).toBe(kind);
	});
});

describe('entryKind / trainingKind', () => {
	it("reads an entry's cross_type before its type", () => {
		expect(entryKind(entry(1, 'run', 'road_bike'))).toBe('bike');
	});

	it('reads an entry with no type as nothing in particular, not a run', () => {
		expect(entryKind(entry(1, ''))).toBe('other');
	});

	it('reads a session with no cross_type as a run', () => {
		expect(trainingKind(training(1))).toBe('run');
		expect(trainingKind(training(1, 'swimming'))).toBe('swim');
	});
});

describe('matchDay', () => {
	it('pairs a run session with the run', () => {
		const run = entry(1, 'run');
		const m = matchDay([training(7)], [run], false);
		expect(m.byTraining.get(7)).toBe(run);
		expect(m.unmatched).toEqual([]);
	});

	it('pairs a swapped session with an entry of the same family', () => {
		const ride = entry(1, 'cycling');
		const m = matchDay([training(7, 'road_bike')], [ride], false);
		expect(m.byTraining.get(7)).toBe(ride);
	});

	it("prefers the entry carrying the session's own cross_type", () => {
		const other = entry(1, 'indoor_cycling');
		const linked = entry(2, 'whatever', 'road_bike');
		const m = matchDay([training(7, 'road_bike')], [other, linked], false);
		expect(m.byTraining.get(7)).toBe(linked);
		expect(m.unmatched).toEqual([other]);
	});

	it('pairs a swapped session with an activity under a name it does not know', () => {
		const unknown = entry(1, 'workout');
		const m = matchDay([training(7, 'crosstrainer')], [unknown], false);
		expect(m.byTraining.get(7)).toBe(unknown);
	});

	it('never pairs a run session with something that is not a run', () => {
		const ride = entry(1, 'cycling');
		const m = matchDay([training(7)], [ride], false);
		expect(m.byTraining.size).toBe(0);
		expect(m.unmatched).toEqual([ride]);
	});

	it('does not pair a swapped session with a run', () => {
		const run = entry(1, 'run');
		const m = matchDay([training(7, 'road_bike')], [run], false);
		expect(m.byTraining.size).toBe(0);
		expect(m.unmatched).toEqual([run]);
	});

	it('gives each entry to one session at most', () => {
		const run = entry(1, 'run');
		const m = matchDay([training(7), training(8)], [run], false);
		expect(m.byTraining.get(7)).toBe(run);
		expect(m.byTraining.has(8)).toBe(false);
	});

	it('lets a strong match keep its entry from a weak one earlier in the day', () => {
		// Session 7 (an elliptical) would take any non-run activity in the last
		// pass; the swim must go to session 8, which asked for a swim.
		const swim = entry(1, 'swimming');
		const m = matchDay([training(7, 'elliptical'), training(8, 'swimming')], [swim], false);
		expect(m.byTraining.get(8)).toBe(swim);
		expect(m.byTraining.has(7)).toBe(false);
	});

	it('leaves a second run over', () => {
		const first = entry(1, 'run');
		const second = entry(2, 'run');
		const m = matchDay([training(7)], [first, second], false);
		expect(m.byTraining.get(7)).toBe(first);
		expect(m.unmatched).toEqual([second]);
	});

	it('pairs strength with a strength session, and leaves it over without one', () => {
		const gym = entry(1, 'strength');
		expect(matchDay([], [gym], true)).toMatchObject({ strength: gym, unmatched: [] });
		expect(matchDay([], [gym], false)).toMatchObject({ strength: null, unmatched: [gym] });
	});

	it('leaves everything over on a rest day', () => {
		const run = entry(1, 'run');
		expect(matchDay([], [run], false).unmatched).toEqual([run]);
	});
});

describe('entryClockTime', () => {
	it('reads the wall-clock time written in start_time', () => {
		expect(entryClockTime(entry(1, 'run'))).toBe('18:42');
	});

	it('is null when start_time has no time in it', () => {
		expect(entryClockTime({ start_time: '2026-08-31' } as Entry)).toBeNull();
	});
});
