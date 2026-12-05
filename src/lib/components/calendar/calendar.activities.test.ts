import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/svelte';
import Calendar from './calendar.svelte';
import type { Entry, Schedule, ScheduledTraining } from '#lib/server/trenara/types.js';

// Wednesday 2026-08-26.
const TODAY = new Date(2026, 7, 26, 8, 0);

function entry(id: number, startTime: string, type: string): Entry {
	return {
		id,
		name: `Activity ${id}`,
		start_time: startTime,
		type,
		cross_type: null,
		distance: '20km',
		distance_value: 20,
		time: '45:00',
		pace: '',
		pace_value: 0,
		avg_heartbeat: null,
		total_altitude: null,
		rpe: 5,
		ask_feedback: false,
		notification: null
	} as unknown as Entry;
}

function schedule(): Schedule {
	return {
		id: 1,
		start_day: 0,
		start_day_long: '2026-08-24',
		training_week: 10,
		type: 'ultimate',
		trainings: [
			{
				id: 900001,
				day_long: '2026-08-24',
				title: 'Easy run',
				cross_type: null,
				blocks: []
			} as unknown as ScheduledTraining
		],
		// Thursday: a strength session still to come.
		strength_trainings: [{ id: 5, day: '2026-08-27', title: 'Core' }],
		entries: [
			// Monday: the planned run, done.
			entry(1, '2026-08-24T07:00:00+02:00', 'run'),
			// Tuesday: a rest day, ridden anyway.
			entry(2, '2026-08-25T18:00:00+02:00', 'cycling')
		]
	} as unknown as Schedule;
}

function dot(day: number, colour: string): boolean {
	return (
		screen.getByRole('button', { name: `Select day ${day}` }).querySelector(`.bg-dot-${colour}`) !==
		null
	);
}

describe('activities in the calendar', () => {
	beforeEach(() => {
		vi.stubGlobal('matchMedia', () => ({
			media: '',
			matches: false,
			addEventListener: () => {},
			removeEventListener: () => {}
		}));
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) =>
				String(url).includes('/api/v1/schedule')
					? new Response(JSON.stringify(schedule()), {
							status: 200,
							headers: { 'content-type': 'application/json' }
						})
					: new Response('{}', { status: 200 })
			)
		);
	});
	afterEach(() => vi.unstubAllGlobals());

	it('draws a planned session done in green and a rest-day activity in its own colour', async () => {
		render(Calendar, { props: { today: TODAY, schedule: schedule() } });

		await waitFor(() => expect(dot(24, 'completed')).toBe(true));
		expect(dot(25, 'unplanned')).toBe(true);
		expect(dot(25, 'completed')).toBe(false);
	});

	it('splits a strength dot with white so it reads apart from a run', async () => {
		render(Calendar, { props: { today: TODAY, schedule: schedule() } });

		const cell = (day: number) => screen.getByRole('button', { name: `Select day ${day}` });
		await waitFor(() => expect(cell(27).querySelector('[data-dot="strength"]')).not.toBeNull());

		const strength = cell(27).querySelector('[data-dot="strength"]')!;
		expect(strength.classList).toContain('dot-split');
		expect(strength.classList).toContain('bg-dot-scheduled');

		const run = cell(24).querySelector('[data-dot="run"]')!;
		expect(run.classList).not.toContain('dot-split');
		expect(run.classList).toContain('bg-dot-completed');
	});
});
