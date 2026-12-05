import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { NavigationEvent } from '@sveltejs/kit';
import { handleError } from './hooks.client';

const event = {
	url: new URL('https://example.test/dashboard'),
	params: {},
	route: { id: '/(app)/dashboard' }
} as NavigationEvent;

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('the client error hook', () => {
	// The failure this exists for: a page that threw after hydration showed
	// "[object Object]", and once that was read properly, SvelteKit's default
	// "Internal Error" — neither of which says what broke.
	it('passes on what an unexpected throw actually said', async () => {
		const result = await handleError({
			kind: 'unknown',
			error: new TypeError("Cannot read properties of undefined (reading 'split')"),
			event
		});

		expect(result).toEqual({ message: "Cannot read properties of undefined (reading 'split')" });
	});

	it('describes a thrown value that is not an Error', async () => {
		expect(await handleError({ kind: 'unknown', error: 'odd', event })).toEqual({
			message: 'odd'
		});
	});

	it('logs the throw with the route it came from', async () => {
		const error = new Error('boom');
		await handleError({ kind: 'unknown', error, event });

		expect(console.error).toHaveBeenCalledWith('[/(app)/dashboard] unexpected error:', error);
	});

	// An `error(404, …)` or a framework 404 already says what the runner
	// should read; overriding it would turn "Not Found" into a stack fragment.
	it('leaves an error that was raised on purpose alone', async () => {
		expect(
			await handleError({ kind: 'app', error: { message: 'Nothing here', status: 404 }, event })
		).toBeUndefined();
		expect(console.error).not.toHaveBeenCalled();
	});
});

describe('reporting to the server', () => {
	it('sends an unexpected throw to /api/v1/client-error, by route id', async () => {
		const beacon = vi.fn((..._args: unknown[]) => true);
		vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon });

		await handleError({ kind: 'unknown', error: new Error('reported once'), event });

		expect(beacon).toHaveBeenCalledTimes(1);
		const [url, blob] = beacon.mock.calls[0] as [string, Blob];
		expect(url).toBe('/api/v1/client-error');
		expect(JSON.parse(await blob.text())).toMatchObject({
			source: 'handleError',
			message: 'reported once',
			route: '/(app)/dashboard'
		});
		vi.unstubAllGlobals();
	});

	it('does not report a refusal a route threw on purpose', async () => {
		const beacon = vi.fn(() => true);
		vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon });
		await handleError({ kind: 'app', error: { message: 'Nope', status: 400 }, event } as never);
		expect(beacon).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	it('listens for what SvelteKit does not see, once init has run', async () => {
		const beacon = vi.fn((..._args: unknown[]) => true);
		vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon });
		// A fresh module: the reporter caps reports per page, and the cases
		// above have spent part of that cap on the shared instance.
		vi.resetModules();
		const { init } = await import('./hooks.client');
		await init();

		window.dispatchEvent(
			new ErrorEvent('error', { error: new Error('from a click handler'), message: 'x' })
		);
		const rejection = new Event('unhandledrejection') as Event & { reason: unknown };
		rejection.reason = new Error('from a promise nobody awaited');
		window.dispatchEvent(rejection);

		const sent = await Promise.all(
			beacon.mock.calls.map(async (c) => JSON.parse(await (c[1] as Blob).text()).source)
		);
		expect(sent).toEqual(['error', 'unhandledrejection']);
		vi.unstubAllGlobals();
	});
});
