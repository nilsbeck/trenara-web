import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import ActivityList from './activity-list.svelte';
import type { Entry } from '#lib/server/trenara/types.js';

function activity(id: number, overrides: Partial<Entry> = {}): Entry {
	return {
		id,
		name: `Activity ${id}`,
		start_time: '2026-08-31T18:42:30+02:00',
		type: 'cycling',
		cross_type: null,
		distance: '32.4km',
		distance_value: 32.4,
		time: '01:05:12',
		pace: '29.8 km/h',
		pace_value: 120,
		avg_heartbeat: 138,
		total_altitude: 210,
		rpe: null,
		notification: null,
		...overrides
	} as unknown as Entry;
}

describe('ActivityList', () => {
	it('shows a loading state while the month is loading', () => {
		render(ActivityList, { activities: [activity(1)], isLoading: true });
		expect(screen.getByText('Loading...')).toBeInTheDocument();
		expect(screen.queryByTestId('activity-list')).not.toBeInTheDocument();
	});

	it('says so when there is nothing to list', () => {
		render(ActivityList, { activities: [], isLoading: false });
		expect(screen.getByText('No other activities on this day.')).toBeInTheDocument();
	});

	it('opens a lone activity', () => {
		const { container } = render(ActivityList, { activities: [activity(1)], isLoading: false });
		const cards = container.querySelectorAll('details');
		expect(cards).toHaveLength(1);
		expect(cards[0].open).toBe(true);
		expect(screen.getByText('18:42 · 32.4km · 01:05:12')).toBeInTheDocument();
		expect(screen.getByText('138')).toBeInTheDocument();
	});

	it('folds several activities into one row each', () => {
		const { container } = render(ActivityList, {
			activities: [activity(1), activity(2, { name: 'Pool', type: 'swimming' })],
			isLoading: false
		});
		const cards = [...container.querySelectorAll('details')];
		expect(cards).toHaveLength(2);
		expect(cards.every((c) => !c.open)).toBe(true);
		expect(screen.getByText('Activity 1')).toBeInTheDocument();
		expect(screen.getByText('Pool')).toBeInTheDocument();
	});

	it('leaves out a distance and pace that measure nothing', () => {
		render(ActivityList, {
			activities: [activity(1, { distance: '0km', distance_value: 0, pace: '', pace_value: 0 })],
			isLoading: false
		});
		expect(screen.getByText('18:42 · 01:05:12')).toBeInTheDocument();
		expect(screen.queryByText('0km')).not.toBeInTheDocument();
	});

	it("shows the coach's message when there is one", () => {
		render(ActivityList, {
			activities: [
				activity(1, {
					notification: { content: 'Nice spin.' } as Entry['notification']
				})
			],
			isLoading: false
		});
		expect(screen.getByText('Nice spin.')).toBeInTheDocument();
	});
});
