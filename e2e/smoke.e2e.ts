import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { open, closeBrowser, signIn, type Session } from './browser';

/**
 * The app as a runner gets it: the production build, in Chromium, against a
 * Trenara that answers with the captures in `docs/backend-api.md`.
 *
 * Everything below has been broken once in a way no unit test could see —
 * the root layout that stopped hydrating on every page (`$app/stores`), the
 * logout form unmounted before it could submit, the service worker hand-over
 * that hung in Safari — and was found on a preview deployment by hand. The
 * suite runs the same build CI ships, so the next one is found here.
 */

/** This week's days in Berlin, as the calendar labels them. */
function thisWeek() {
	const now = new Date();
	const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
	const day = (offset: number) => {
		const d = new Date(monday);
		d.setDate(d.getDate() + offset);
		return d.getDate();
	};
	return { monday: day(0), thursday: day(3) };
}

let session: Session;

afterEach(async () => {
	expect(session.failures, 'the page reported failures').toEqual([]);
	await session.close();
});
afterAll(closeBrowser);

describe('signing in', () => {
	it('turns a wrong password away on the login page, saying why', async () => {
		session = await open();
		const { page } = session;
		await signIn(page, 'wrong');
		await page.getByText('Invalid email or password').waitFor();
		expect(new URL(page.url()).pathname).toBe('/login');
	});

	it('lands on the dashboard, server-rendered and then live', async () => {
		session = await open();
		const { page } = session;
		await signIn(page);
		await page.waitForURL('**/dashboard');

		// Rendered: the calendar's week is in the HTML.
		const { thursday } = thisWeek();
		const day = page.getByRole('button', { name: new RegExp(`^Select day ${thursday}\\b`) });
		await day.waitFor();

		// Live: a tap changes what the panel shows, which only hydrated code does.
		await day.click();
		await page.getByText('Commute ride').waitFor();
		await page.getByText('Pool swim').waitFor();
	});
});

describe('the session panel', () => {
	it('rates a done session, and the rating holds across a reload', async () => {
		session = await open();
		const { page } = session;
		await signIn(page);
		await page.waitForURL('**/dashboard');

		const { monday } = thisWeek();
		await page.getByRole('button', { name: new RegExp(`^Select day ${monday}\\b`) }).click();
		await page.getByText('How did this training feel?').waitFor();

		const saved = page.waitForResponse(
			(r) => r.url().endsWith('/api/v1/feedback') && r.request().method() === 'PUT'
		);
		await page.getByRole('button', { name: 'Rate training' }).click();
		expect((await saved).status()).toBe(200);
		await page.getByText('How did this training feel?').waitFor({ state: 'detached' });

		await page.reload();
		await page.getByRole('button', { name: new RegExp(`^Select day ${monday}\\b`) }).click();
		await page.getByRole('heading', { name: 'Easy run' }).waitFor();
		expect(await page.getByText('How did this training feel?').count()).toBe(0);
	});
});

describe('signing out', () => {
	it('logs out from the menu, and the dashboard is closed again', async () => {
		session = await open();
		const { page } = session;
		await signIn(page);
		await page.waitForURL('**/dashboard');

		await page.getByRole('button', { name: /^Menu/ }).click();
		await page.getByRole('menuitem', { name: 'Logout' }).click();
		await page.waitForURL('**/login**');

		await page.goto('/dashboard');
		await page.waitForURL('**/login**');
		expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
	});
});

describe('offline', () => {
	it('draws the kept plan when the network is gone', async () => {
		session = await open();
		const { page, context } = session;
		await signIn(page);
		await page.waitForURL('**/dashboard');
		await page
			.getByRole('button', { name: /^Select day/ })
			.first()
			.waitFor();
		// The worker has to be in charge of the page before it can answer for it.
		await page.evaluate(() => navigator.serviceWorker.ready);
		await page.reload();
		await page.evaluate(() => navigator.serviceWorker.ready);

		await context.setOffline(true);
		await page.goto('/dashboard');
		await page.waitForURL('**/offline**');

		const { thursday } = thisWeek();
		await page.getByRole('button', { name: new RegExp(`^Select day ${thursday}\\b`) }).click();
		await page.getByText('Commute ride').waitFor();
		await context.setOffline(false);
	});
});
