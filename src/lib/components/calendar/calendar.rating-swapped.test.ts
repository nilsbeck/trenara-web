import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import CalendarPage from '../../../test-utils/calendar-page.svelte';
import { resetRatedLocally } from '#lib/utils/rated-locally.js';
import type { Schedule } from '#lib/server/trenara/types.js';
import { activityEntry, activityWeek } from '../../../test-utils/activity-week.js';

/**
 * Rating, now that a session can be paired with something other than a run.
 *
 * The prompt follows the entry matched to the day's session
 * (`training-details.svelte`, `needsRating`). Until activities were matched by
 * kind, that could only be a run; a session swapped to a ride is the first
 * time it is a ride. The feedback goes to the ride's entry id, the local
 * memory of the rating has to cover it like any other, and an activity with
 * no session behind it is never asked about.
 */

// Tuesday 25 August, evening: the swapped session has just been ridden.
const TODAY = new Date(2026, 7, 25, 21, 0);
const PROMPT = 'How did this training feel?';
const RIDE_ID = 102;

/** The mock week, with Tuesday's ride synced but not yet rated. */
function week(): Schedule {
	const schedule = activityWeek();
	schedule.entries = schedule.entries.map((e) =>
		e.id === RIDE_ID ? { ...e, rpe: null, ask_feedback: true } : e
	);
	return schedule;
}

const rated = () =>
	activityEntry({
		id: RIDE_ID,
		start_time: '2026-08-25T17:40:00+02:00',
		type: 'cycling',
		cross_type: 'road_bike',
		rpe: 6,
		ask_feedback: false
	});

describe('rating a session done as a ride', () => {
	let fetchMock: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		resetRatedLocally();
		vi.stubGlobal('matchMedia', () => ({
			media: '',
			matches: false,
			addEventListener: () => {},
			removeEventListener: () => {}
		}));
		fetchMock = vi.fn(async (url: string) =>
			String(url).includes('/api/v1/feedback')
				? new Response(JSON.stringify(rated()), {
						status: 200,
						headers: { 'content-type': 'application/json' }
					})
				: new Response('{}', { status: 200 })
		);
		vi.stubGlobal('fetch', fetchMock);
	});
	afterEach(() => {
		resetRatedLocally();
		vi.unstubAllGlobals();
	});

	async function rate() {
		await waitFor(() => expect(screen.queryByText(PROMPT)).not.toBeNull());
		await fireEvent.click(screen.getByRole('button', { name: /rate training/i }));
		await waitFor(() => expect(screen.queryByText(PROMPT)).toBeNull());
	}

	it('asks about the ride and sends the rating to its entry', async () => {
		render(CalendarPage, { props: { data: { schedule: week() }, today: TODAY } });
		await rate();

		const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/v1/feedback'));
		expect(call).toBeDefined();
		expect(JSON.parse(String((call![1] as RequestInit).body))).toMatchObject({
			entryId: RIDE_ID
		});
	});

	it('does not ask again when a reload still shows the ride unrated', async () => {
		const { rerender } = render(CalendarPage, {
			props: { data: { schedule: week() }, today: TODAY }
		});
		await rate();

		// A new page load from an instance that has not seen the write yet:
		// a fresh schedule object, the ride still unrated in it.
		await rerender({ data: { schedule: week() }, today: TODAY });

		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByText(PROMPT)).toBeNull();
	});

	it('never asks about an activity with no session behind it', async () => {
		// Thursday's ride and swim on a rest day, both unrated.
		const thursday = new Date(2026, 7, 27, 21, 0);
		render(CalendarPage, { props: { data: { schedule: activityWeek() }, today: thursday } });

		await waitFor(() => expect(screen.getByTestId('activity-list')).toBeInTheDocument());
		expect(screen.queryByText(PROMPT)).toBeNull();
	});
});
