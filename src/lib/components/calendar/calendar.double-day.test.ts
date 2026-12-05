import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import Calendar from './calendar.svelte';
import type { Schedule } from '#lib/server/trenara/types.js';
import { ACTIVITY_WEEK_TODAY, activityWeek } from '../../../test-utils/activity-week.js';

/**
 * A day with two sessions, through the whole calendar.
 *
 * Friday of the mock week has one session and two runs; the second run is an
 * activity of its own. Planned as a double day, the second run belongs to a
 * second session — and before the switcher existed that session, and the run
 * recorded against it, were drawn nowhere at all.
 */

function doubleFriday(): Schedule {
	const week = activityWeek();
	const friday = week.trainings.find((t) => t.day_long === '2026-08-28');
	if (!friday) throw new Error('the mock week has no Friday session');
	week.trainings.push({ ...friday, id: 999, title: 'Evening strides' });
	return week;
}

function stubBrowser(schedule: Schedule) {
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
				? new Response(JSON.stringify(schedule), {
						status: 200,
						headers: { 'content-type': 'application/json' }
					})
				: new Response('{}', { status: 404 })
		)
	);
}

function choices(): HTMLElement[] {
	return screen.queryAllByTestId('session-choice');
}

describe('a day with two sessions', () => {
	afterEach(() => vi.unstubAllGlobals());

	describe('planned as a double day', () => {
		beforeEach(() => stubBrowser(doubleFriday()));

		it('offers both sessions, the first chosen', async () => {
			render(Calendar, { props: { today: ACTIVITY_WEEK_TODAY, schedule: doubleFriday() } });
			await fireEvent.click(screen.getByRole('button', { name: 'Select day 28' }));

			await waitFor(() => expect(choices()).toHaveLength(2));
			expect(choices().map((c) => c.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
			// The second run is the second session's now, not a stray activity.
			expect(screen.queryByRole('button', { name: 'Activities' })).toBeNull();
		});

		it('draws the second session when it is chosen', async () => {
			render(Calendar, { props: { today: ACTIVITY_WEEK_TODAY, schedule: doubleFriday() } });
			await fireEvent.click(screen.getByRole('button', { name: 'Select day 28' }));
			await waitFor(() => expect(choices()).toHaveLength(2));

			await fireEvent.click(choices()[1]);
			expect(choices()[1].getAttribute('aria-pressed')).toBe('true');
			await waitFor(() =>
				expect(screen.getByRole('heading', { name: /Evening strides/ })).toBeInTheDocument()
			);
		});
	});

	it('offers no choice on a day with one session', async () => {
		stubBrowser(activityWeek());
		render(Calendar, { props: { today: ACTIVITY_WEEK_TODAY, schedule: activityWeek() } });
		await fireEvent.click(screen.getByRole('button', { name: 'Select day 28' }));
		await screen.findByRole('button', { name: 'Activities' });
		expect(choices()).toHaveLength(0);
	});
});
