// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import TrainingDetails from './training-details.svelte';
import type { ScheduledTraining } from '#lib/server/trenara/types.js';

/**
 * The race card as the server renders it. On race morning the app opens on
 * the race, and a card that showed Trenara's splits and swapped to the
 * runner's once the page hydrated would be the first thing they saw — which
 * is why the time is kept in a cookie the load can read rather than in
 * `localStorage`. A jsdom mount reads the cookie itself and cannot see that
 * gap; this renders under Node, where there is no document.
 */
const race = {
	id: 9001,
	day_long: '2026-12-06',
	title: 'Valencia 42k',
	description: '',
	hex_training: '#44A6D3',
	can_be_edited: false,
	can_change_pacing_plan: true,
	training: {
		blocks: [
			{
				order: 1,
				type: 'run',
				time: '02:50:39',
				time_in_sec: 10239,
				distance_value: 42,
				distance_unit: 'km',
				pace: '04:04 min/km',
				pace_value: 244,
				pace_unit: 'min/km',
				text: 'Run 42km in 02:50:39 (04:04 min/km)'
			}
		],
		total_time_in_sec: 10239,
		core_time_in_sec: 10239,
		total_time: '02:50:39',
		total_distance: '42km',
		total_distance_value: 42
	}
} as unknown as ScheduledTraining;

function html(raceTarget: { trainingId: number; seconds: number } | null) {
	return render(TrainingDetails, {
		props: {
			selectedDate: '2026-12-06',
			training: race,
			entry: null,
			isLoading: false,
			raceTarget
		}
	}).body;
}

describe('training-details on the server', () => {
	it('draws the race for the time the load read from the cookie', () => {
		const body = html({ trainingId: 9001, seconds: 10680 });
		expect(body).toContain('42km · 02:58:00');
		expect(body).toContain('Run 42km in 02:58:00 (04:14 min/km)');
		expect(body).toContain('Trenara planned 02:50:39');
		expect(body).not.toContain('Run 42km in 02:50:39');
	});

	it("draws Trenara's plan without one", () => {
		const body = html(null);
		expect(body).toContain('42km · 02:50:39');
		expect(body).not.toContain('Trenara planned');
	});
});
