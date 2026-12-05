import type { ClientErrorReport } from '#lib/schemas/client-error.js';

/**
 * Tell the server about an error raised in the browser.
 *
 * Before this, an error in the browser went to `console.error` and nowhere
 * else — on a phone, a console nobody opens. A root layout that failed to
 * hydrate (the `$app/stores` stub, agents.md §7) or a component that threw on
 * one runner's data was invisible until the maintainer happened to see it on
 * their own screen. Posted to `/api/v1/client-error`, it lands in the
 * function logs beside the server's own errors.
 *
 * Best-effort in every direction: a report that cannot be sent is dropped,
 * and nothing here may throw into the page it is reporting on.
 */

/** At most this many reports per page load: a render loop must not become a request loop. */
export const MAX_REPORTS_PER_PAGE = 5;

const ENDPOINT = '/api/v1/client-error';

/** The shape the schema bounds, cut to fit before it leaves rather than refused after. */
function fit(value: string | null | undefined, max: number): string | null {
	if (!value) return null;
	return value.length > max ? value.slice(0, max) : value;
}

export function describeThrown(thrown: unknown): { message: string; stack: string | null } {
	if (thrown instanceof Error) {
		return { message: thrown.message || thrown.name, stack: thrown.stack ?? null };
	}
	if (typeof thrown === 'string') return { message: thrown, stack: null };
	try {
		return { message: JSON.stringify(thrown) ?? String(thrown), stack: null };
	} catch {
		return { message: String(thrown), stack: null };
	}
}

export interface ReporterOptions {
	/** Sends one report; `navigator.sendBeacon` in the browser. */
	send: (url: string, body: Blob) => boolean;
	version: string | null;
}

export function createErrorReporter({ send, version }: ReporterOptions) {
	const seen = new Set<string>();
	let sent = 0;

	return function report(
		source: ClientErrorReport['source'],
		thrown: unknown,
		route: string | null
	): boolean {
		try {
			if (sent >= MAX_REPORTS_PER_PAGE) return false;
			const { message, stack } = describeThrown(thrown);
			// The same failure caught twice — by `handleError` and then again by
			// the window listener — is one report.
			const key = `${message}\n${stack?.split('\n', 2).join('\n') ?? ''}`;
			if (seen.has(key)) return false;
			seen.add(key);

			const body: ClientErrorReport = {
				source,
				message: fit(message, 500) ?? 'Unknown error',
				stack: fit(stack, 4000),
				route: fit(route, 200),
				version: fit(version, 64)
			};
			sent += 1;
			return send(ENDPOINT, new Blob([JSON.stringify(body)], { type: 'application/json' }));
		} catch {
			return false;
		}
	};
}
