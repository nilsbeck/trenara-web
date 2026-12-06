import { describe, it, expect } from 'vitest';
import { createGoalCardModel, type GoalCardInput } from './goal-card.svelte';
import type { ChartDataPoint } from '#lib/stores/prediction-chart.svelte.js';

/**
 * The goal card's model, read directly — what used to be reachable only by
 * mounting the card and looking for its text. The card's own tests still
 * cover what is drawn; these cover what is known.
 */

const NOW = new Date(2026, 9, 5, 12);

function input(overrides: Partial<GoalCardInput> = {}): GoalCardInput {
	return {
		goal: {
			name: 'Berlin Marathon',
			start_date: '2026-07-06',
			end_date: '2026-12-28',
			distance: '42.2 km',
			distance_unit: 'km',
			distance_value: 42.195,
			time: '3:30:00',
			time_in_sec: 12_600,
			pace: '4:59 min/km'
		},
		userStats: { best_times: { time_for_goal: '3:35:00', pace_for_goal: '5:06 min/km' } },
		history: [],
		historyError: null,
		views: ['prediction', 'week', 'goal'],
		...overrides
	};
}

/** A reading predicting `predictedTime` over `km` — the distance its pace implies. */
function reading(date: string, predictedTime: number, km = 42.195): ChartDataPoint {
	return {
		date,
		predictedTime,
		predictedPace: predictedTime / km,
		formattedTime: '',
		formattedPace: ''
	};
}

describe('createGoalCardModel', () => {
	it('reads the plan’s span and how far into it today is', () => {
		const card = createGoalCardModel(() => input(), NOW);
		expect(card.isPast).toBe(false);
		expect(card.totalDays).toBe(175);
		expect(card.daysPassed).toBe(92);
		expect(card.progress).toBeCloseTo((92 / 175) * 100);
		expect(card.formattedEndDate).toBe('December 28, 2026');
	});

	it('claims no progress for a goal whose dates cannot be read', () => {
		const bad = input();
		bad.goal = { ...bad.goal, start_date: 'soon', end_date: '' };
		const card = createGoalCardModel(() => bad, NOW);
		expect(card.totalDays).toBeNull();
		expect(card.progress).toBeNull();
		expect(card.weeksLeft).toBeNull();
	});

	it('says how far the prediction sits from the goal, in time and pace', () => {
		const card = createGoalCardModel(() => input(), NOW);
		expect(card.gap).toEqual({ time: 300, pace: 7, ahead: false });
		expect(card.predictedPace).toBe('5:06 /km');
	});

	it('has no gap without a prediction', () => {
		const card = createGoalCardModel(() => input({ userStats: {} }), NOW);
		expect(card.gap).toBeNull();
		expect(card.noForecastReason).toBe('No prediction to forecast from yet.');
	});

	it('says why there is no forecast before the plan has weeks', () => {
		const card = createGoalCardModel(() => input(), NOW);
		expect(card.raceForecast).toBeNull();
		expect(card.noForecastReason).toBe('No plan weeks to forecast against yet.');
	});

	it('leaves out, and says so, readings recorded for another goal distance', () => {
		const history = [reading('2026-10-01', 12_900), reading('2026-10-02', 3_780, 15)];
		const card = createGoalCardModel(() => input({ history }), NOW);
		expect(card.splitHistory.forGoal.map((r) => r.date)).toEqual(['2026-10-01']);
		expect(card.otherGoalNote).toMatch(
			/^1 earlier reading for a .* goal in this window is not plotted/
		);
	});

	it('opens on the first view offered and steps round the ring', () => {
		const card = createGoalCardModel(() => input(), NOW);
		expect(card.graphView).toBe('prediction');
		expect(card.previousGraph.value).toBe('goal');
		card.stepGraph(card.nextGraph);
		expect(card.graphView).toBe('week');
	});

	it('refuses a view the caller did not offer', () => {
		const card = createGoalCardModel(() => input({ views: ['prediction'] }), NOW);
		card.graphView = 'week';
		expect(card.graphView).toBe('prediction');
		expect(card.availableViews.map((v) => v.value)).toEqual(['prediction']);
	});
});

/**
 * When the goal is over. Failed on the old rule, `now > endDate` with the bare
 * date read as UTC midnight: the card said "Goal Completed" from one in the
 * morning on race day in Berlin, before the start, while the archive said
 * "In progress" until midnight — and neither waited for the race itself.
 */
describe('createGoalCardModel — when the goal is over', () => {
	const raceDay = (hours: number) => new Date(2026, 11, 28, hours);
	const result = { time: '3:27:44', pace: '04:54 min/km', distance: '42.38km' };

	it('is not over on race morning, with the race still to run', () => {
		const card = createGoalCardModel(() => input(), raceDay(7));
		expect(card.isPast).toBe(false);
	});

	it('is over as soon as the race has a result', () => {
		const card = createGoalCardModel(() => input({ raceResult: result }), raceDay(14));
		expect(card.isPast).toBe(true);
		expect(card.raceResult).toEqual(result);
	});

	it('is still running that evening while the result has not synced', () => {
		const card = createGoalCardModel(() => input(), raceDay(23));
		expect(card.isPast).toBe(false);
	});

	it('is over once race day is, result or not', () => {
		const card = createGoalCardModel(() => input(), new Date(2026, 11, 29, 0, 1));
		expect(card.isPast).toBe(true);
		expect(card.raceResult).toBeNull();
	});
});
