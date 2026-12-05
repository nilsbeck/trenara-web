import { isHttpError, type Cookies } from '@sveltejs/kit';

/**
 * The pieces of a SvelteKit `RequestEvent` the `/api/v1` handlers read, so a
 * `server.test.ts` can call a handler directly (agents.md §9, "A `+server.ts`
 * has a `server.test.ts` beside it").
 */
export const cookies = {} as Cookies;

export const runner = { id: 42, email: 'runner@example.test' };

export function apiEvent(
	options: {
		body?: unknown;
		/** A raw body, sent as is — for a body that is not JSON at all. */
		rawBody?: string;
		params?: Record<string, string>;
		query?: Record<string, string>;
		user?: typeof runner | null;
		method?: string;
	} = {}
) {
	const url = new URL('https://app.test/api/v1/endpoint');
	for (const [k, v] of Object.entries(options.query ?? {})) url.searchParams.set(k, v);
	const hasBody = options.body !== undefined || options.rawBody !== undefined;
	const request = new Request(url, {
		method: options.method ?? (hasBody ? 'PUT' : 'GET'),
		...(hasBody
			? {
					body: options.rawBody ?? JSON.stringify(options.body),
					headers: { 'content-type': 'application/json' }
				}
			: {})
	});
	return {
		request,
		url,
		cookies,
		params: options.params ?? {},
		locals: { user: options.user === undefined ? runner : options.user },
		getClientAddress: () => '203.0.113.1'
	} as never;
}

/** The status and message a handler refused with, through SvelteKit's `error()`. */
export async function refusal(run: unknown): Promise<{ status: number; message: string }> {
	try {
		await run;
	} catch (e) {
		if (isHttpError(e)) return { status: e.status, message: e.body.message };
		throw e;
	}
	throw new Error('expected the handler to refuse');
}
