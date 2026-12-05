import { afterEach, describe, it, expect } from 'vitest';
import type { ScheduledTraining } from '#lib/server/trenara/types.js';
import { RaceTargetDraft, RaceTargetStore } from './race-target.svelte';

function race(overrides: Partial<ScheduledTraining> = {}): ScheduledTraining {
	return {
		id: 9001,
		title: 'Valencia 42k',
		can_change_pacing_plan: true,
		training: {
			blocks: [
				{
					order: 1,
					type: 'run',
					time: '02:50:39',
					time_in_sec: 10239,
					pace: '04:04 min/km',
					pace_value: 244,
					pace_unit: 'min/km',
					distance_value: 42,
					distance_unit: 'km',
					text: 'Run 42km in 02:50:39 (04:04 min/km)'
				}
			],
			total_time_in_sec: 10239,
			core_time_in_sec: 10239,
			total_time: '02:50:39',
			total_distance: '42km',
			total_distance_value: 42
		},
		...overrides
	} as ScheduledTraining;
}

function clearCookie() {
	document.cookie = 'race-target=; Path=/; Max-Age=0';
}

describe('RaceTargetStore', () => {
	afterEach(clearCookie);

	it('starts from the cookie in the browser, not from the load', () => {
		document.cookie = 'race-target=9001:10680; Path=/';
		const store = new RaceTargetStore({ trainingId: 9001, seconds: 10000 });
		expect(store.target).toEqual({ trainingId: 9001, seconds: 10680 });
	});

	it('has no target when the cookie has none', () => {
		const store = new RaceTargetStore({ trainingId: 9001, seconds: 10000 });
		expect(store.target).toBeNull();
	});

	it('draws the race for the target and leaves every other session alone', () => {
		const store = new RaceTargetStore();
		store.save(9001, 10680);

		expect(store.shown(race()).training?.total_time).toBe('02:58:00');
		expect(store.shown(race()).training?.blocks[0].text).toBe(
			'Run 42km in 02:58:00 (04:14 min/km)'
		);
		const other = race({ id: 9002 });
		expect(store.shown(other)).toBe(other);
		expect(store.shown(null)).toBeNull();
	});

	it('keeps the target in the cookie, and removes it on reset', () => {
		const store = new RaceTargetStore();
		store.save(9001, 10680.4);
		expect(document.cookie).toContain('race-target=9001:10680');
		expect(new RaceTargetStore().target).toEqual({ trainingId: 9001, seconds: 10680 });

		store.reset();
		expect(store.target).toBeNull();
		expect(document.cookie).not.toContain('race-target=9001');
		expect(store.shown(race()).training?.total_time).toBe('02:50:39');
	});

	it('says which time applies to a session', () => {
		const store = new RaceTargetStore();
		expect(store.secondsFor(race())).toBeNull();
		store.save(9001, 10680);
		expect(store.secondsFor(race())).toBe(10680);
		expect(store.secondsFor(race({ can_change_pacing_plan: false }))).toBeNull();
	});
});

describe('RaceTargetDraft', () => {
	const init = {
		plannedSeconds: 10239,
		forecastSeconds: 10692,
		currentSeconds: null,
		distance: 42
	};

	it('opens on the time already chosen', () => {
		const draft = new RaceTargetDraft({ ...init, currentSeconds: 10500 });
		expect(draft.seconds).toBe(10500);
	});

	it('opens on the forecast when nothing is chosen', () => {
		const draft = new RaceTargetDraft(init);
		expect([draft.h, draft.m, draft.s]).toEqual([2, 58, 12]);
		expect(draft.is(10692)).toBe(true);
		expect(draft.is(10239)).toBe(false);
	});

	it("opens on Trenara's own time without a forecast", () => {
		const draft = new RaceTargetDraft({ ...init, forecastSeconds: null });
		expect(draft.seconds).toBe(10239);
		expect(draft.difference).toBe(0);
	});

	it('reads the three fields as one time, with its pace and gap to the plan', () => {
		const draft = new RaceTargetDraft(init);
		draft.h = 3;
		draft.m = 0;
		draft.s = 0;
		expect(draft.seconds).toBe(10800);
		expect(draft.pace).toBeCloseTo(257.14, 1);
		expect(draft.difference).toBe(10800 - 10239);
		expect(draft.valid).toBe(true);
	});

	it('refuses a field that is empty, out of range or a typo', () => {
		const draft = new RaceTargetDraft(init);
		draft.m = 60;
		expect(draft.seconds).toBeNull();
		expect(draft.valid).toBe(false);

		draft.m = 58;
		draft.s = Number.NaN;
		expect(draft.seconds).toBeNull();
		expect(draft.pace).toBeNull();
		expect(draft.difference).toBeNull();

		// 0:58:00 for a 2:50 plan — a slip, not a race.
		draft.h = 0;
		draft.s = 0;
		expect(draft.seconds).toBe(3480);
		expect(draft.valid).toBe(false);
	});

	it('nudges a second a kilometre at a time', () => {
		const draft = new RaceTargetDraft({ ...init, forecastSeconds: 10680 });
		draft.nudge(-1);
		expect(draft.seconds).toBe(253 * 42);
		draft.nudge(1);
		draft.nudge(1);
		expect(draft.seconds).toBe(255 * 42);
	});

	it("nudges from Trenara's time when the fields hold nothing usable", () => {
		const draft = new RaceTargetDraft(init);
		draft.h = Number.NaN;
		draft.nudge(1);
		// 10239 / 42 = 243.8, rounded 244, +1.
		expect(draft.seconds).toBe(245 * 42);
	});

	it('fills the fields from a preset', () => {
		const draft = new RaceTargetDraft(init);
		draft.use(10239);
		expect([draft.h, draft.m, draft.s]).toEqual([2, 50, 39]);
	});
});
