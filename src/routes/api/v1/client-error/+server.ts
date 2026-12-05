import type { RequestHandler } from './$types';
import { requireUser } from '#lib/server/auth/guard.js';
import { readBody } from '#lib/server/trenara/request.js';
import { clientErrorSchema } from '#lib/schemas/client-error.js';
import { clientErrors } from '#lib/server/security/rate-limit.js';

/**
 * An error raised in a runner's browser, written to the function log
 * (`#lib/utils/client-error` says why this exists).
 *
 * Signed-in only, like everything under `/api`: an error on the login page or
 * the public shared page is not reported, which keeps this from being an
 * anonymous write into the log. Identified by Trenara id, never email (§3,
 * Logging), and by route id rather than path.
 *
 * Answers 204 either way once the body parses: a report past the limit is
 * dropped, not refused, since the browser does nothing with the answer.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	const user = requireUser(locals);
	const report = await readBody(clientErrorSchema, request);

	if (clientErrors.check(`client-error:${user.id}`).allowed) {
		console.error(
			`[client-error] user ${user.id} ${report.route ?? '?'} (${report.source}, build ${
				report.version ?? '?'
			}): ${report.message}${report.stack ? `\n${report.stack}` : ''}`
		);
	}

	return new Response(null, { status: 204 });
};
