import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import Calendar from './calendar.svelte';
import OfflineCalendar from './offline-calendar.svelte';
import type { TrainingStatus } from '#lib/stores/calendar.svelte.js';
import type { OfflinePlan } from '#lib/utils/offline-plan.js';
import { ACTIVITY_WEEK_TODAY, activityWeek } from '../../../test-utils/activity-week.js';

/**
 * Matched sessions, unplanned activities and the dots that report them,
 * through the whole calendar rather than the store alone — on the mock week
 * in `test-utils/activity-week.ts`, which holds one day of every case.
 */

type Dot = Exclude<TrainingStatus, 'none'> | null;

function cell(day: number): HTMLElement {
	return screen.getByRole('button', { name: `Select day ${day}` });
}

/** Which status a day's run or strength dot is drawn in, or `null` with no dot. */
function dot(day: number, kind: 'run' | 'strength'): Dot {
	const el = cell(day).querySelector(`[data-dot="${kind}"]`);
	if (!el) return null;
	const status = [...el.classList].find((c) => c.startsWith('bg-dot-'));
	return (status?.slice('bg-dot-'.length) ?? null) as Dot;
}

/** The day panel's tab labels, in order; empty when it draws no tab bar. */
function tabs(): string[] {
	const panel = document.querySelector('.rounded-xl.bg-card .flex.border-b');
	if (!panel) return [];
	return [...panel.querySelectorAll('button')].map((b) => b.textContent?.trim() ?? '');
}

async function openDay(day: number) {
	await fireEvent.click(cell(day));
}

function stubBrowser() {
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
				? new Response(JSON.stringify(activityWeek()), {
						status: 200,
						headers: { 'content-type': 'application/json' }
					})
				: new Response('{}', { status: 200 })
		)
	);
}

describe('the calendar on a week of mixed activities', () => {
	beforeEach(stubBrowser);
	afterEach(() => vi.unstubAllGlobals());

	async function mount() {
		render(Calendar, { props: { today: ACTIVITY_WEEK_TODAY, schedule: activityWeek() } });
		await waitFor(() => expect(dot(24, 'run')).toBe('completed'));
	}

	it.each([
		[24, 'completed', 'completed'],
		[25, 'completed', null],
		[26, 'missed', 'missed'],
		[27, 'unplanned', null],
		[28, 'completed', null],
		[29, null, 'unplanned'],
		[30, 'scheduled', 'scheduled']
	] as const)('draws 2026-08-%i with run %s and strength %s', async (day, run, strength) => {
		await mount();
		expect(dot(day, 'run')).toBe(run);
		expect(dot(day, 'strength')).toBe(strength);
	});

	it('splits every strength dot with white, and no run dot', async () => {
		await mount();
		for (const day of [24, 26, 29, 30]) {
			expect(cell(day).querySelector('[data-dot="strength"]')!.classList).toContain('dot-split');
		}
		for (const day of [24, 25, 26, 27, 28, 30]) {
			expect(cell(day).querySelector('[data-dot="run"]')!.classList).not.toContain('dot-split');
		}
	});

	it('shows the ride as the swapped session done, with its numbers beside the plan', async () => {
		await mount();
		await openDay(25);

		expect(tabs()).toEqual(['Training', 'Nutrition']);
		expect(screen.getByRole('heading', { name: 'Endurance ride' })).toBeInTheDocument();
		expect(screen.getByRole('columnheader', { name: 'Actual' })).toBeInTheDocument();
		expect(screen.getByText('31.2km')).toBeInTheDocument();
		expect(
			screen.getByText('Solid aerobic work — exactly what the swap was for.')
		).toBeInTheDocument();
	});

	it('opens a rest day with activities on the Activities tab, folded', async () => {
		await mount();
		await openDay(27);

		expect(tabs()).toEqual(['Activities']);
		const list = screen.getByTestId('activity-list');
		const cards = [...list.querySelectorAll('details')];
		expect(cards.map((c) => c.querySelector('summary')?.textContent)).toEqual([
			expect.stringContaining('Commute ride'),
			expect.stringContaining('Pool swim')
		]);
		expect(cards.every((c) => !c.open)).toBe(true);
		expect(within(list).getByText('08:15 · 12.4km · 28:40')).toBeInTheDocument();
	});

	it('keeps a day with a session on Training, with the extra run one tab over', async () => {
		await mount();
		await openDay(28);

		expect(tabs()).toEqual(['Training', 'Activities', 'Nutrition']);
		expect(screen.getByRole('heading', { name: 'Easy run' })).toBeInTheDocument();
		expect(screen.queryByTestId('activity-list')).toBeNull();

		await fireEvent.click(screen.getByRole('button', { name: 'Activities' }));
		const cards = screen.getByTestId('activity-list').querySelectorAll('details');
		expect(cards).toHaveLength(1);
		expect(cards[0].open).toBe(true);
		expect(screen.getByText('Shakeout with the club')).toBeInTheDocument();
	});

	it('lists strength with no strength session as an activity', async () => {
		await mount();
		await openDay(29);

		expect(tabs()).toEqual(['Activities']);
		expect(screen.getByText('Gym')).toBeInTheDocument();
	});

	it.each([24, 26, 30])(
		'draws no Activities tab on 2026-08-%i, where nothing is left over',
		async (day) => {
			await mount();
			await openDay(day);
			expect(tabs()).not.toContain('Activities');
		}
	);
});

describe('the offline calendar on the same week', () => {
	beforeEach(stubBrowser);
	afterEach(() => vi.unstubAllGlobals());

	const plan = (): OfflinePlan => ({
		version: 2,
		savedAt: ACTIVITY_WEEK_TODAY.getTime(),
		months: [{ month: '2026-08', schedule: activityWeek() }]
	});

	it('lists a rest day’s activities read-only', async () => {
		render(OfflineCalendar, { props: { plan: plan(), today: ACTIVITY_WEEK_TODAY } });
		await openDay(27);

		const list = screen.getByTestId('activity-list');
		expect(within(list).getByText('Commute ride')).toBeInTheDocument();
		expect(within(list).getByText('Pool swim')).toBeInTheDocument();
		expect(within(list).queryByRole('button')).toBeNull();
	});

	it('offers the extra run beside the session, on a tab of its own', async () => {
		render(OfflineCalendar, { props: { plan: plan(), today: ACTIVITY_WEEK_TODAY } });
		await openDay(28);

		expect(screen.getByRole('button', { name: 'Training' })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Activities' }));
		expect(screen.getByText('Shakeout with the club')).toBeInTheDocument();
	});

	it('shows the ride as the swapped session’s actual numbers', async () => {
		render(OfflineCalendar, { props: { plan: plan(), today: ACTIVITY_WEEK_TODAY } });
		await openDay(25);

		expect(screen.queryByRole('button', { name: 'Activities' })).toBeNull();
		expect(screen.getByText('31.2km')).toBeInTheDocument();
	});
});
