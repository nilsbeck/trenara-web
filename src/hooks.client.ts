import type { ClientInit, HandleClientError } from '@sveltejs/kit/hooks';
import { version } from '$app/env';
import { page } from '$app/state';
import { createErrorReporter } from '#lib/utils/client-error.js';

/**
 * Errors raised in this browser, sent to the server's log
 * (`#lib/utils/client-error`). `sendBeacon` because it survives the page
 * going away — the error that matters most is often the one that ends it —
 * and falls back to a `keepalive` fetch where there is no beacon.
 */
const report = createErrorReporter({
	version,
	send: (url, body) => {
		if (typeof navigator.sendBeacon === 'function') return navigator.sendBeacon(url, body);
		void fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {});
		return true;
	}
});

/** The route id, never the path: `/s/[token]`'s path is the share's whole secret. */
function currentRoute(): string | null {
	try {
		return page.route.id ?? null;
	} catch {
		return null;
	}
}

/**
 * What SvelteKit does not see: a throw in an event handler, a timer, or a
 * promise nobody awaited. `handleError` below covers loads and rendering.
 */
export const init: ClientInit = () => {
	window.addEventListener('error', (event) => {
		report('error', event.error ?? event.message, currentRoute());
	});
	window.addEventListener('unhandledrejection', (event) => {
		report('unhandledrejection', event.reason, currentRoute());
	});
};

/**
 * Report an unexpected error thrown in the browser by what it actually said.
 *
 * Since SvelteKit 3 a component that throws after hydration does not reach a
 * `<svelte:boundary>` as itself: the root is mounted with a `transformError`
 * that runs it through this hook first, and the boundary's `failed` snippet is
 * handed whatever comes back. Without a hook of our own that was SvelteKit's
 * default, `{ message: 'Internal Error' }` — so the line `RenderFailure`
 * prints for whoever is trying a preview deployment named nothing at all,
 * and the throw itself was only in a console nobody opens on a phone. It is
 * sent to the server's log now as well.
 *
 * The message is safe to show here in a way it is not on the server: it was
 * raised in this runner's own browser, from data this page already holds, and
 * goes nowhere but back onto the same screen. `kind: 'app'` and
 * `kind: 'framework'` already carry the status and wording meant for the
 * runner, so they are left alone, as `hooks.server.ts` does.
 */
export const handleError: HandleClientError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;

	console.error(`[${event.route.id ?? event.url.pathname}] unexpected error:`, error);
	report('handleError', error, event.route.id ?? null);

	const message = error instanceof Error ? error.message : String(error);
	return message ? { message } : undefined;
};
