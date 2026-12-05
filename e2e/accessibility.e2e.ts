import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { open, closeBrowser, signIn, type Session } from './browser';
import { axeViolations } from './axe';

/**
 * WCAG A/AA, as axe reads the pages a runner spends their time on. The
 * calendar's dots and the charts were mouse-only and colour-only for a long
 * time and nothing said so; a violation here is a page someone cannot use.
 */

let session: Session;

afterEach(async () => {
	expect(session.failures, 'the page reported failures').toEqual([]);
	await session.close();
});
afterAll(closeBrowser);

describe('accessibility', () => {
	it('the login page has no WCAG A/AA violations', async () => {
		session = await open();
		const { page } = session;
		await page.goto('/login');
		await page.locator('#username').waitFor();
		expect(await axeViolations(page)).toEqual([]);
	});

	it('the dashboard has no WCAG A/AA violations', async () => {
		session = await open();
		const { page } = session;
		await signIn(page);
		await page.waitForURL('**/dashboard');
		await page
			.getByRole('button', { name: /^Select day/ })
			.first()
			.waitFor();
		// The goal card's charts arrive as their own chunks; check them drawn.
		await page.waitForLoadState('networkidle');
		expect(await axeViolations(page)).toEqual([]);
	});
});
