import { describe, it, expect } from 'vitest';
import type { ScheduledTraining, TrainingBlock } from '#lib/server/trenara/types.js';
import {
	applyRaceTarget,
	averagePace,
	forecastForRace,
	isGoalRace,
	nudgeTarget,
	parseRaceTarget,
	raceTargetCookie,
	RACE_TARGET_COOKIE,
	readRaceTargetCookie,
	scaleStepText,
	splitClock,
	targetFactor,
	targetFor,
	trenaraClock,
	trenaraPace
} from './race-target';

// ── Fixtures ──────────────────────────────────────────────────

/** A distance step as Trenara draws one on race day. */
function step(km: number, seconds: number, pace: number): TrainingBlock {
	const time = trenaraClock(seconds);
	const paceText = trenaraPace(pace);
	return {
		order: 1,
		type: 'run',
		prior: 'distance',
		time,
		time_in_sec: seconds,
		time_value: seconds,
		time_unit: 'sec',
		distance: `${km}km`,
		distance_value: km,
		distance_unit: 'km',
		distance_unit_text: 'km',
		calc_distance_in_km: km,
		pace: `${paceText} min/km`,
		pace_value: pace,
		pace_unit: 'min/km',
		pace_per_hour: `${(3600 / pace).toFixed(2)} km/h`,
		pace_per_hour_value: pace,
		text: `Run ${km}km in ${time} (${paceText} min/km)`,
		text_pph: `Run ${km}km in ${time} (${(3600 / pace).toFixed(2)} km/h)`
	};
}

/**
 * The race card in the screenshot this feature was asked for: Valencia, 42 km
 * in 02:50:39, four steps in one group under the "trenara" pacing plan.
 */
function valencia(overrides: Partial<ScheduledTraining> = {}): ScheduledTraining {
	const steps = [
		step(5, 1245, 249),
		step(16.1, 3928, 244),
		step(10.71, 2579, 241),
		step(10.2, 2487, 244)
	];
	return {
		id: 9001,
		day: 6,
		day_long: '2026-12-06',
		title: 'Valencia 42k',
		description: '',
		show_description_from: 0,
		nutritional_advice: '',
		type: 'run',
		icon_url: '',
		hex_training: '#44A6D3',
		hex_completed: null,
		can_change_pacing_plan: true,
		training: {
			blocks: [{ order: 1, type: 'core', repeat: 1, blocks: steps }],
			total_time_in_sec: 10239,
			core_time_in_sec: 10239,
			total_distance_in_km: 42,
			core_distance: '42km',
			core_distance_value: 42,
			core_distance_unit: 'km',
			core_distance_unit_text: 'km',
			core_time: '02:50:39',
			core_time_value: 10239,
			core_time_unit: 'sec',
			total_distance: '42km',
			total_distance_value: 42,
			total_distance_unit: 'km',
			total_distance_unit_text: 'km',
			total_time: '02:50:39',
			total_time_value: 10239,
			total_time_unit: 'sec'
		},
		last_garmin_sync: '',
		can_be_edited: false,
		training_condition: {
			id: 1,
			height_difference: 'flat',
			surface: 'road',
			updated_at: 0,
			height: null,
			height_value: null,
			height_unit: null,
			height_unit_text: null
		},
		...overrides
	} as ScheduledTraining;
}

function leaves(training: ScheduledTraining): TrainingBlock[] {
	return (training.training?.blocks ?? []).flatMap((b) => b.blocks ?? [b]);
}

// ── Cookie ────────────────────────────────────────────────────

describe('parseRaceTarget', () => {
	it('reads `<training id>:<seconds>`', () => {
		expect(parseRaceTarget('9001:10680')).toEqual({ trainingId: 9001, seconds: 10680 });
	});

	it('ignores anything not exactly in that shape', () => {
		for (const value of [
			undefined,
			null,
			'',
			'9001',
			'9001:',
			':10680',
			'9001:10680:1',
			'9001:-5',
			'abc:10680',
			'9001:10680<script>',
			'0:10680'
		]) {
			expect(parseRaceTarget(value)).toBeNull();
		}
	});

	it('refuses a time no race is run in', () => {
		expect(parseRaceTarget('9001:59')).toBeNull();
		expect(parseRaceTarget('9001:86401')).toBeNull();
		expect(parseRaceTarget('9001:60')).not.toBeNull();
	});
});

describe('raceTargetCookie', () => {
	it('writes what parseRaceTarget reads back', () => {
		const cookie = raceTargetCookie({ trainingId: 9001, seconds: 10680.4 }, true);
		expect(cookie).toContain(`${RACE_TARGET_COOKIE}=9001:10680;`);
		expect(cookie).toContain('Path=/');
		expect(cookie).toContain('SameSite=Lax');
		expect(cookie).toContain('Secure');
		expect(cookie).not.toContain('HttpOnly');
		expect(readRaceTargetCookie(cookie.split(';')[0])).toEqual({
			trainingId: 9001,
			seconds: 10680
		});
	});

	it('expires the cookie at once when there is no target', () => {
		const cookie = raceTargetCookie(null, false);
		expect(cookie).toMatch(/^race-target=; /);
		expect(cookie).toContain('Max-Age=0');
		expect(cookie).not.toContain('Secure');
	});
});

describe('readRaceTargetCookie', () => {
	it('picks its own cookie out of the whole header', () => {
		expect(readRaceTargetCookie('calendar-view=week; race-target=9001:10680; x=1')).toEqual({
			trainingId: 9001,
			seconds: 10680
		});
	});

	it('is null when the cookie is missing or not a target', () => {
		expect(readRaceTargetCookie('calendar-view=week')).toBeNull();
		expect(readRaceTargetCookie('race-target=nonsense')).toBeNull();
		expect(readRaceTargetCookie('')).toBeNull();
		expect(readRaceTargetCookie(undefined)).toBeNull();
	});
});

// ── Which session ─────────────────────────────────────────────

describe('isGoalRace / targetFor', () => {
	it('is the session that offers a pacing plan', () => {
		expect(isGoalRace(valencia())).toBe(true);
		expect(isGoalRace(valencia({ can_change_pacing_plan: false }))).toBe(false);
		expect(isGoalRace(valencia({ can_change_pacing_plan: undefined }))).toBe(false);
		expect(isGoalRace(null)).toBe(false);
	});

	it('is not a cross-trained session, which has no pace to scale', () => {
		expect(isGoalRace(valencia({ cross_type: 'road_bike' }))).toBe(false);
	});

	it('applies a target only to the training it was chosen for', () => {
		const target = { trainingId: 9001, seconds: 10680 };
		expect(targetFor(valencia(), target)).toBe(10680);
		expect(targetFor(valencia({ id: 9002 }), target)).toBeNull();
		expect(targetFor(valencia({ can_change_pacing_plan: false }), target)).toBeNull();
		expect(targetFor(valencia(), null)).toBeNull();
	});
});

describe('targetFactor', () => {
	it('is target over plan', () => {
		expect(targetFactor(3600, 3960)).toBeCloseTo(1.1);
	});

	it('refuses a slip of the thumb rather than drawing it', () => {
		// 2:58 typed as 0:58 against a 2:50 plan.
		expect(targetFactor(10239, 3480)).toBeNull();
		expect(targetFactor(10239, 30000)).toBeNull();
		expect(targetFactor(0, 3600)).toBeNull();
		expect(targetFactor(3600, Number.NaN)).toBeNull();
	});
});

// ── Formatting ────────────────────────────────────────────────

describe('trenaraClock / trenaraPace', () => {
	it('writes durations as Trenara does', () => {
		expect(trenaraClock(1245)).toBe('20:45');
		expect(trenaraClock(3928)).toBe('01:05:28');
		expect(trenaraClock(10239)).toBe('02:50:39');
		expect(trenaraClock(59.6)).toBe('01:00');
		expect(trenaraClock(-3)).toBe('00:00');
	});

	it('writes paces with two-digit minutes', () => {
		expect(trenaraPace(249)).toBe('04:09');
		expect(trenaraPace(259.6)).toBe('04:20');
	});
});

describe('scaleStepText', () => {
	it('scales the time, the pace and nothing else', () => {
		expect(scaleStepText('Run 1.5km in 05:36 (03:44 min/km)', 1.1, '05:36', '06:10')).toBe(
			'Run 1.5km in 06:10 (04:06 min/km)'
		);
	});

	it('scales both ends of a pace range', () => {
		expect(
			scaleStepText('Run 12km in 01:07:11 (05:23-05:49 min/km)', 1.1, '01:07:11', '01:13:54')
		).toBe('Run 12km in 01:13:54 (05:55-06:24 min/km)');
	});

	it('turns speed down as pace goes up', () => {
		expect(scaleStepText('Run 1.5km in 05:36 (16.07 km/h)', 1.1, '05:36', '06:10')).toBe(
			'Run 1.5km in 06:10 (14.61 km/h)'
		);
		expect(scaleStepText('Rest 04:00 at 7.36-8.70 km/h (532m)', 2, '04:00', '08:00')).toBe(
			'Rest 08:00 at 3.68-4.35 km/h (532m)'
		);
	});

	it('tells a time and a pace that read the same apart', () => {
		expect(scaleStepText('Run 1km in 04:09 (04:09 min/km)', 2, '04:09', '08:18')).toBe(
			'Run 1km in 08:18 (08:18 min/km)'
		);
		expect(scaleStepText('Run 1km in 04:09 (04:09 min/km)', 1.5, '04:09', '06:14')).toBe(
			'Run 1km in 06:14 (06:14 min/km)'
		);
	});

	it('leaves a clock alone that is not the step time', () => {
		expect(scaleStepText('Start at 09:00, run 05:00', 2, '05:00', '10:00')).toBe(
			'Start at 09:00, run 10:00'
		);
	});

	it('leaves distances alone, including ones next to a unit that looks like speed', () => {
		expect(scaleStepText('Run 5km in 20:45 (04:09 min/km)', 1, '20:45', '20:45')).toBe(
			'Run 5km in 20:45 (04:09 min/km)'
		);
	});
});

// ── The rescale ───────────────────────────────────────────────

describe('applyRaceTarget', () => {
	it('lands exactly on the chosen finish time', () => {
		const shown = applyRaceTarget(valencia(), 10680);
		expect(shown.training?.total_time_in_sec).toBe(10680);
		expect(shown.training?.total_time_value).toBe(10680);
		expect(shown.training?.total_time).toBe('02:58:00');
		expect(shown.training?.core_time).toBe('02:58:00');
	});

	it('keeps every distance and the shape of the pacing plan', () => {
		const before = leaves(valencia());
		const after = leaves(applyRaceTarget(valencia(), 10680));
		const factor = 10680 / 10239;

		expect(after.map((b) => b.distance_value)).toEqual(before.map((b) => b.distance_value));
		expect(after.map((b) => b.calc_distance_in_km)).toEqual(
			before.map((b) => b.calc_distance_in_km)
		);
		after.forEach((b, i) => {
			expect(b.time_in_sec).toBe(Math.round(before[i].time_in_sec! * factor));
			// From time over distance, not from Trenara's rounded pace (`unroundedPace`).
			const exact = before[i].time_in_sec! / before[i].distance_value!;
			expect(b.pace_value).toBe(Math.round(exact * factor));
		});
		// The steps add up to the target to within their rounding.
		const sum = after.reduce((total, b) => total + (b.time_in_sec ?? 0), 0);
		expect(Math.abs(sum - 10680)).toBeLessThanOrEqual(2);
	});

	it('rewrites what the card prints for each step', () => {
		const [first] = leaves(applyRaceTarget(valencia(), 10680));
		// 1245 s × 1.0431 = 1298.6; 249 s/km × 1.0431 = 259.7; 14.46 km/h ÷ 1.0431 = 13.86.
		expect(first.time).toBe('21:39');
		expect(first.pace).toBe('04:20 min/km');
		expect(first.text).toBe('Run 5km in 21:39 (04:20 min/km)');
		expect(first.pace_per_hour).toBe('13.86 km/h');
		expect(first.text_pph).toBe('Run 5km in 21:39 (13.86 km/h)');
	});

	it('paces a step from its time over its distance, not from the rounded pace', () => {
		const race = valencia();
		// 2:50:39 over 42 km in one step: 243.8 s/km, stored by Trenara as 244.
		race.training!.blocks = [{ ...step(42, 10239, 244) }];
		const [block] = applyRaceTarget(race, 10680).training!.blocks;
		// 10680 / 42 = 254.3 — 04:14, where scaling 244 would say 04:15.
		expect(block.pace).toBe('04:14 min/km');
		expect(block.text).toBe('Run 42km in 02:58:00 (04:14 min/km)');
	});

	it('goes faster as readily as slower', () => {
		const [first] = leaves(applyRaceTarget(valencia(), 10000));
		expect(first.time_in_sec).toBeLessThan(1245);
		expect(first.text).toMatch(/^Run 5km in 20:1\d \(04:0\d min\/km\)$/);
	});

	it('crosses the hour in a step when it has to', () => {
		const shown = applyRaceTarget(valencia(), 12000);
		expect(leaves(shown)[1].time).toMatch(/^01:\d{2}:\d{2}$/);
		const short = valencia();
		const [only] = leaves(applyRaceTarget(short, 20000));
		// 1245 s doubled-ish is still under the hour, written without one.
		expect(only.time).toMatch(/^\d{2}:\d{2}$/);
	});

	it('returns the session itself when there is nothing to apply', () => {
		const race = valencia();
		expect(applyRaceTarget(race, null)).toBe(race);
		// Outside the guard: drawn as Trenara planned it rather than as a typo.
		expect(applyRaceTarget(race, 3480)).toBe(race);
		const empty = valencia({ training: undefined });
		expect(applyRaceTarget(empty, 10680)).toBe(empty);
	});

	it('does not touch the session it was given', () => {
		const race = valencia();
		const snapshot = JSON.stringify(race);
		applyRaceTarget(race, 10680);
		expect(JSON.stringify(race)).toBe(snapshot);
	});

	it('scales a simple block and a range as well as a group', () => {
		const simple: TrainingBlock = {
			...step(12, 4031, 336),
			pace_range: '05:23-05:49 min/km',
			pace_range_value_min: 349,
			pace_range_value_max: 323,
			pace_per_hour_range: '10.32-11.15 km/h',
			text: 'Run 12km in 01:07:11 (05:23-05:49 min/km)'
		};
		const race = valencia();
		race.training!.blocks = [simple];
		race.training!.total_time_in_sec = 4031;
		race.training!.core_time_in_sec = 4031;

		const [block] = applyRaceTarget(race, 4434).training!.blocks;
		expect(block.time).toBe('01:13:54');
		expect(block.pace_range).toBe('05:55-06:24 min/km');
		expect(block.pace_range_value_min).toBe(384);
		expect(block.pace_range_value_max).toBe(355);
		expect(block.pace_per_hour_range).toBe('9.38-10.14 km/h');
		expect(block.text).toBe('Run 12km in 01:13:54 (05:55-06:24 min/km)');
	});

	it('leaves a step with no time of its own unscaled in time but scaled in pace', () => {
		const race = valencia();
		const bare: TrainingBlock = { order: 1, type: 'run', pace: '04:00 min/km', text: 'Run easy' };
		race.training!.blocks = [bare];
		const [block] = applyRaceTarget(race, 10239 * 1.5).training!.blocks;
		expect(block.time).toBeUndefined();
		expect(block.pace).toBe('06:00 min/km');
		expect(block.text).toBe('Run easy');
	});
});

// ── The dialog's arithmetic ───────────────────────────────────

describe('forecastForRace', () => {
	it('is the forecast itself when the goal is the race', () => {
		expect(forecastForRace(10680, 42, 42)).toBe(10680);
		expect(forecastForRace(10680.4, null, 42)).toBe(10680);
	});

	it('carries the forecast across when the two distances differ', () => {
		const over42 = forecastForRace(10800, 42.195, 42)!;
		expect(over42).toBeLessThan(10800);
		expect(over42).toBeGreaterThan(10700);
	});

	it('is null without a forecast', () => {
		expect(forecastForRace(null, 42, 42)).toBeNull();
		expect(forecastForRace(0, 42, 42)).toBeNull();
		expect(forecastForRace(undefined, 42, 42)).toBeNull();
	});
});

describe('nudgeTarget', () => {
	it('moves the finish by a second a kilometre', () => {
		// 2:58:00 over 42 km is 254.29 s/km; rounded, 254; +1 is 255.
		expect(nudgeTarget(10680, 42, 1)).toBe(255 * 42);
		expect(nudgeTarget(10680, 42, -1)).toBe(253 * 42);
	});

	it('walks through whole paces on repeated taps', () => {
		let t = 10680;
		t = nudgeTarget(t, 42, 1);
		t = nudgeTarget(t, 42, 1);
		expect(averagePace(t, 42)).toBe(256);
	});

	it('does nothing without a distance', () => {
		expect(nudgeTarget(10680, 0, 1)).toBe(10680);
	});
});

describe('splitClock', () => {
	it('splits a duration for the three fields', () => {
		expect(splitClock(10680)).toEqual({ h: 2, m: 58, s: 0 });
		expect(splitClock(3599.6)).toEqual({ h: 1, m: 0, s: 0 });
	});
});
