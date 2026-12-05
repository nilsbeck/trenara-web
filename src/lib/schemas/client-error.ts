import { z } from 'zod';

/**
 * An error the browser reports to `POST /api/v1/client-error`.
 *
 * Every field is bounded (agents.md §3): this is a body anyone signed in can
 * post, and what it carries goes into the server log. Long enough for a real
 * message and the top of a stack; nothing past that is worth keeping.
 */
export const clientErrorSchema = z.object({
	/** Where it was raised: SvelteKit's `handleError`, or a listener on `window`. */
	source: z.enum(['handleError', 'error', 'unhandledrejection']),
	message: z.string().max(500),
	stack: z.string().max(4000).nullable().default(null),
	/** The route id (`/(app)/dashboard`), never the path, which can hold a share token. */
	route: z.string().max(200).nullable().default(null),
	/** The build the browser is running, to tell an old tab from a new bug. */
	version: z.string().max(64).nullable().default(null)
});

export type ClientErrorReport = z.infer<typeof clientErrorSchema>;
