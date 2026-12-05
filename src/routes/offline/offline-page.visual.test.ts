import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { flushSync } from 'svelte';
import OfflinePage from './+page.svelte';

/**
 * The offline page's banner as it is actually drawn, in Chromium.
 *
 * The banner is the one thing on this page that says none of it is live, and
 * it used to be a thin tinted line in muted grey text that was easy to read
 * past. jsdom applies no stylesheet, so whether it is a solid bar, how tall it
 * is and whether its text is legible can only be checked here.
 */

/** A colour token as the browser resolves it, to compare with a computed style. */
function token(name: string): string {
	const probe = document.createElement('span');
	probe.style.color = `var(${name})`;
	document.body.appendChild(probe);
	const value = getComputedStyle(probe).color;
	probe.remove();
	return value;
}

/** WCAG relative luminance of an `rgb(…)` string. */
function luminance(rgb: string): number {
	const [r, g, b] = rgb
		.match(/[\d.]+/g)!
		.slice(0, 3)
		.map((v) => {
			const c = Number(v) / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

function setOnline(value: boolean) {
	Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}

async function settle() {
	await document.fonts.ready;
	await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

async function mount() {
	render(OfflinePage);
	await expect.element(page.getByTestId('offline-banner')).toBeVisible();
	await settle();
}

function banner(): HTMLElement {
	return document.querySelector<HTMLElement>('[data-testid="offline-banner"]')!;
}

describe('the offline banner, drawn', () => {
	beforeEach(() => {
		localStorage.clear();
		setOnline(false);
	});
	afterEach(() => {
		// Back to the browser's own answer.
		delete (navigator as { onLine?: boolean }).onLine;
		localStorage.clear();
	});

	it('is a solid bar in the warning colour, with white text on it', async () => {
		await mount();
		const style = getComputedStyle(banner());

		expect(style.backgroundColor).toBe(token('--color-warning'));
		expect(style.color).toBe(token('--color-warning-foreground'));
		expect(style.color).toBe('rgb(255, 255, 255)');
	});

	it('keeps its text readable: at least 4.5:1 against the bar', async () => {
		await mount();
		const style = getComputedStyle(banner());

		expect(contrast(style.color, style.backgroundColor)).toBeGreaterThanOrEqual(4.5);
	});

	it('is tall enough to notice — about twice the old thirty-pixel line', async () => {
		await mount();

		expect(banner().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
	});

	it('matches the reference while offline', async () => {
		await mount();
		await expect.element(page.elementLocator(banner())).toMatchScreenshot('banner-offline');
	});

	it('matches the reference once the connection is back', async () => {
		await mount();
		setOnline(true);
		window.dispatchEvent(new Event('online'));
		flushSync();
		await settle();

		await expect.element(page.getByRole('link', { name: 'Reload' })).toBeVisible();
		await expect.element(page.elementLocator(banner())).toMatchScreenshot('banner-back-online');
	});
});
