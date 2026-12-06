import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, cleanup, screen } from '@testing-library/svelte';
import GoalCard from './goal-card.svelte';
import type { Goal, UserStats } from '#lib/server/trenara/types.js';

/**
 * The card on race day. It used to say "Goal Completed" from the first hour
 * of race day, before the start; it now waits for the result, or for the day
 * to be over, and says the time once it has one.
 */

beforeAll(() => {
	globalThis.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

const goal = {
	id: 1,
	name: 'Valencia Marathon',
	start_date: '2026-07-06',
	end_date: '2026-12-06',
	distance: '42.2 km',
	distance_value: 42.195,
	pace: '4:59 min/km',
	time: '3:30:00',
	time_in_sec: 12600
} as unknown as Goal;

const userStats = {
	best_times: { time_for_goal: '3:28:00', pace_for_goal: '4:56 min/km' }
} as unknown as UserStats;

const result = { time: '3:27:44', pace: '04:54 min/km', distance: '42.38km' };

function mountAt(now: Date, raceResult: typeof result | null) {
	vi.useFakeTimers({ toFake: ['Date'], now });
	render(GoalCard, { props: { goal, userStats, history: [], raceResult } });
}

describe('GoalCard on race day', () => {
	it('is still the goal being trained for on race morning', () => {
		mountAt(new Date(2026, 11, 6, 7), null);
		expect(screen.queryByRole('heading', { name: /goal completed/i })).toBeNull();
		expect(screen.getByRole('heading', { name: 'Valencia Marathon' })).toBeTruthy();
	});

	it('says completed, and in what time, once the result is back', () => {
		mountAt(new Date(2026, 11, 6, 14), result);
		expect(screen.getByRole('heading', { name: /goal completed/i })).toBeTruthy();
		expect(
			screen
				.getByText(/You completed/)
				.textContent?.replace(/\s+/g, ' ')
				.trim()
		).toBe('You completed Valencia Marathon (42.2 km) in 3:27:44 on December 6, 2026.');
	});

	it('says completed without a time once race day is over and nothing synced', () => {
		mountAt(new Date(2026, 11, 7, 9), null);
		expect(screen.getByRole('heading', { name: /goal completed/i })).toBeTruthy();
		expect(screen.getByText(/You completed/).textContent).not.toMatch(/ in /);
	});
});
