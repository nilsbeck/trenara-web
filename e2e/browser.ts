import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { APP_URL, FAKE_PORT } from './ports';

/**
 * A fresh browser context per test, on a phone-sized screen in Berlin time,
 * collecting everything that says the page broke: an uncaught error, an error
 * in the console, and a report sent to `/api/v1/client-error`.
 */
export interface Session {
	context: BrowserContext;
	page: Page;
	/** What went wrong in the page, minus what only a Vercel deployment has. */
	failures: string[];
	close(): Promise<void>;
}

let browser: Browser | null = null;

/**
 * Console lines that are not the app failing. "Failed to load resource" is
 * the browser narrating a status — a 401 for a wrong password, a refusal
 * while offline — which the tests assert on directly, and a 5xx is caught
 * below from the response itself. Speed Insights' script is served by
 * Vercel's edge, not the app, so `vite preview` cannot serve it and the
 * browser refuses what comes back instead.
 */
const NOT_A_FAILURE = /Failed to load resource|_vercel\/speed-insights/;

export async function open(): Promise<Session> {
	browser ??= await chromium.launch();
	await fetch(`http://127.0.0.1:${FAKE_PORT}/__reset`);
	const context = await browser.newContext({
		baseURL: APP_URL,
		timezoneId: 'Europe/Berlin',
		locale: 'en-GB',
		viewport: { width: 420, height: 900 }
	});
	// Everything here answers in well under a second; ten is a broken page, not a slow one.
	context.setDefaultTimeout(10_000);
	const page = await context.newPage();
	const failures: string[] = [];
	page.on('pageerror', (e) => failures.push(`uncaught: ${e.message}`));
	page.on('console', (m) => {
		if (m.type() === 'error' && !NOT_A_FAILURE.test(m.text()))
			failures.push(`console: ${m.text()}`);
	});
	page.on('response', (r) => {
		if (r.status() >= 500) failures.push(`${r.status()} from ${new URL(r.url()).pathname}`);
	});
	page.on('request', (r) => {
		if (r.url().endsWith('/api/v1/client-error')) failures.push(`reported: ${r.postData()}`);
	});
	return { context, page, failures, close: () => context.close() };
}

export async function closeBrowser() {
	await browser?.close();
	browser = null;
}

export async function signIn(page: Page, password = 'correct horse') {
	await page.goto('/dashboard');
	await page.waitForURL('**/login**');
	await page.fill('#username', 'runner@example.test');
	await page.fill('#password', password);
	await page.click('button[type=submit]');
}
