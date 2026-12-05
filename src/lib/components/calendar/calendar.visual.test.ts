import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import VisualCalendar from '../../../test-utils/visual-calendar.svelte';
import { ACTIVITY_WEEK_TODAY, activityWeek } from '../../../test-utils/activity-week.js';

/**
 * The calendar as it is actually drawn, in Chromium, on the mock week in
 * `test-utils/activity-week.ts` (one day of every case: a run done, a session
 * swapped to a ride and ridden, a missed day, a rest day with a ride and a
 * swim, an extra run, strength with no session, and today still to come).
 *
 * Two kinds of check. Computed styles first — what colour a dot really is,
 * whether a strength dot is split, how big it is — which no jsdom test can
 * see, since jsdom applies no stylesheet. Then screenshots of each state,
 * compared against the references in `__screenshots__/`, to catch what nobody
 * thought to assert. Run with `bun run test:visual`; after a change that is
 * meant to look different, `bun run test:visual:update` and look at the new
 * images before committing them.
 */

/** The two cards the calendar draws: the grid, and the selected day below it. */
function cards(): { grid: HTMLElement; day: HTMLElement } {
	const [grid, day] = document.querySelectorAll<HTMLElement>(
		'[data-testid="visual-frame"] .rounded-xl.bg-card'
	);
	return { grid, day };
}

function dotOf(day: number, kind: 'run' | 'strength'): HTMLElement | null {
	return document
		.querySelector(`button[aria-label="Select day ${day}"]`)!
		.querySelector<HTMLElement>(`[data-dot="${kind}"]`);
}

/** A colour token as the browser resolves it, to compare with a computed style. */
function token(name: string): string {
	const probe = document.createElement('span');
	probe.style.color = `var(${name})`;
	document.body.appendChild(probe);
	const value = getComputedStyle(probe).color;
	probe.remove();
	return value;
}

async function settle() {
	await document.fonts.ready;
	// Two frames: one for Svelte's update to land, one for layout and paint.
	await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

async function mount(options: { width?: number; offline?: boolean } = {}) {
	render(VisualCalendar, { schedule: activityWeek(), today: ACTIVITY_WEEK_TODAY, ...options });
	await expect.element(page.getByRole('button', { name: 'Select day 24' })).toBeVisible();
	await settle();
}

async function openDay(day: number) {
	await page.getByRole('button', { name: `Select day ${day}` }).click();
	await settle();
}

describe('the calendar, drawn', () => {
	beforeEach(() => {
		// Only `Date`: the calendar's own timers must still run for the page to settle.
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(ACTIVITY_WEEK_TODAY);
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
	});
	afterEach(async () => {
		await page.viewport(420, 900);
		vi.useRealTimers();
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	describe('dots', () => {
		it('paints each status in its own token', async () => {
			await mount();
			const colour = (el: HTMLElement | null) => getComputedStyle(el!).backgroundColor;

			expect(colour(dotOf(24, 'run'))).toBe(token('--color-dot-completed'));
			expect(colour(dotOf(25, 'run'))).toBe(token('--color-dot-completed'));
			expect(colour(dotOf(26, 'run'))).toBe(token('--color-dot-missed'));
			expect(colour(dotOf(27, 'run'))).toBe(token('--color-dot-unplanned'));
			expect(colour(dotOf(30, 'run'))).toBe(token('--color-dot-scheduled'));
			expect(colour(dotOf(29, 'strength'))).toBe(token('--color-dot-unplanned'));
		});

		it('tells the unplanned colour apart from done and planned', async () => {
			await mount();
			const unplanned = token('--color-dot-unplanned');
			expect(unplanned).not.toBe(token('--color-dot-completed'));
			expect(unplanned).not.toBe(token('--color-dot-scheduled'));
			expect(unplanned).not.toBe(token('--color-dot-missed'));
		});

		it('splits a strength dot with white on its right half, and leaves a run dot whole', async () => {
			await mount();
			const strength = getComputedStyle(dotOf(24, 'strength')!).backgroundImage;
			expect(strength).toContain('linear-gradient');
			expect(strength).toContain(token('--color-dot-split'));
			expect(getComputedStyle(dotOf(24, 'run')!).backgroundImage).toBe('none');
		});

		it('draws the dots at six pixels, big enough for the halves to read', async () => {
			await mount();
			const { width, height } = dotOf(24, 'strength')!.getBoundingClientRect();
			expect([width, height]).toEqual([6, 6]);
		});

		it('matches the reference week', async () => {
			await mount();
			// An absolute budget rather than the config's ratio: a dot is six
			// pixels, so recolouring every unplanned one changes well under 0.5%
			// of this card and would pass. Forty pixels is room for anti-aliasing
			// on the labels and less than one dot (144 pixels at 2x).
			await expect.element(page.elementLocator(cards().grid)).toMatchScreenshot('week-dots', {
				comparatorName: 'pixelmatch',
				comparatorOptions: { threshold: 0.1, allowedMismatchedPixels: 40 }
			});
		});
	});

	describe('the day panel', () => {
		it('folds a rest day’s activities to one row each', async () => {
			await mount();
			await openDay(27);

			const day = cards().day;
			const rows = [...day.querySelectorAll('details')];
			expect(rows).toHaveLength(2);
			// Folded means only the summary takes room.
			for (const row of rows) {
				const summary = row.querySelector('summary')!;
				expect(row.getBoundingClientRect().height).toBeLessThanOrEqual(
					summary.getBoundingClientRect().height + 2
				);
			}
			await expect.element(page.elementLocator(day)).toMatchScreenshot('rest-day-folded');
		});

		it('opens an activity in place when its row is tapped', async () => {
			await mount();
			await openDay(27);

			const first = cards().day.querySelector('details')!;
			const folded = first.getBoundingClientRect().height;
			await page.elementLocator(first.querySelector('summary')!).click();
			await settle();

			expect(first.open).toBe(true);
			expect(first.getBoundingClientRect().height).toBeGreaterThan(folded * 2);
			await expect.element(page.elementLocator(cards().day)).toMatchScreenshot('rest-day-opened');
		});

		it('shows a session swapped to a ride as done, with the ride’s numbers', async () => {
			await mount();
			await openDay(25);

			await expect.element(page.getByRole('heading', { name: 'Endurance ride' })).toBeVisible();
			await expect.element(page.getByText('31.2km')).toBeVisible();
			await expect.element(page.elementLocator(cards().day)).toMatchScreenshot('swapped-ride-done');
		});

		it('puts an extra run on the Activities tab beside the session', async () => {
			await mount();
			await openDay(28);
			await page.getByRole('button', { name: 'Activities' }).click();
			await settle();

			await expect.element(page.getByText('Shakeout with the club')).toBeVisible();
			await expect.element(page.elementLocator(cards().day)).toMatchScreenshot('extra-run-tab');
		});
	});

	describe('on a desktop', () => {
		it('draws the whole month, with the week’s dots in place', async () => {
			// Past the phone breakpoint, the calendar opens on the month.
			await page.viewport(1024, 900);
			await mount({ width: 480 });

			expect(document.querySelectorAll('button[aria-label^="Select day"]').length).toBe(31);
			expect(getComputedStyle(dotOf(27, 'run')!).backgroundColor).toBe(
				token('--color-dot-unplanned')
			);
			await expect.element(page.elementLocator(cards().grid)).toMatchScreenshot('month-dots', {
				comparatorName: 'pixelmatch',
				comparatorOptions: { threshold: 0.1, allowedMismatchedPixels: 40 }
			});
		});
	});

	describe('offline', () => {
		it('lists a rest day’s activities from the kept plan, with no controls', async () => {
			await mount({ offline: true });
			await openDay(27);

			const day = cards().day;
			expect(day.querySelectorAll('details')).toHaveLength(2);
			// Read-only: the only buttons in the panel are its tabs, and a rest
			// day with only activities has one tab, so none are drawn.
			expect(day.querySelectorAll('button')).toHaveLength(0);
			await expect.element(page.elementLocator(day)).toMatchScreenshot('offline-rest-day');
		});

		it('shows the swapped ride as the session’s actual numbers', async () => {
			await mount({ offline: true });
			await openDay(25);

			await expect.element(page.getByText('31.2km')).toBeVisible();
			await expect
				.element(page.elementLocator(cards().day))
				.toMatchScreenshot('offline-swapped-ride');
		});
	});
});
