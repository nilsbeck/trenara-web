import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { trainingApi } from '#lib/server/trenara/index.js';
import { passthrough } from '#lib/server/trenara/request.js';
import { nutritionDaySchema } from '#lib/schemas/training.js';

/** Trenara's nutrition advice for one day, `?timestamp=YYYY-MM-DD`. */
export const GET: RequestHandler = async ({ url, cookies }) => {
	const timestamp = url.searchParams.get('timestamp');
	if (!timestamp) {
		error(400, 'Missing timestamp parameter');
	}
	const day = nutritionDaySchema.safeParse(timestamp);
	if (!day.success) error(400, 'Expected a day as YYYY-MM-DD');

	return Response.json(await passthrough(() => trainingApi.getNutrition(cookies, day.data)));
};
