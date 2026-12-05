import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../../test-utils/endpoint.js';
import { GET } from './+server';

const mockGetNutrition = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	trainingApi: { getNutrition: (...args: unknown[]) => mockGetNutrition(...args) }
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockGetNutrition.mockResolvedValue({ advice: [] });
});

describe('GET /api/v1/nutrition', () => {
	it('asks Trenara for the day’s advice', async () => {
		const res = await GET(apiEvent({ query: { timestamp: '2026-08-30' } }));
		expect(mockGetNutrition).toHaveBeenCalledWith(cookies, '2026-08-30');
		expect(await res.json()).toEqual({ advice: [] });
	});

	it('refuses a request with no day', async () => {
		expect((await refusal(GET(apiEvent()))).status).toBe(400);
		expect(mockGetNutrition).not.toHaveBeenCalled();
	});

	/** Failed on the old handler, which forwarded any string, of any length, upstream. */
	it.each(['tomorrow', '2026-08-30&admin=1', 'x'.repeat(5000)])(
		'refuses %s, which is not a day, before asking Trenara',
		async (timestamp) => {
			expect((await refusal(GET(apiEvent({ query: { timestamp } })))).status).toBe(400);
			expect(mockGetNutrition).not.toHaveBeenCalled();
		}
	);

	it('passes Trenara’s refusal through with its status', async () => {
		mockGetNutrition.mockRejectedValue(new HttpError('No coach', 403, { message: 'No coach' }));
		expect((await refusal(GET(apiEvent({ query: { timestamp: '2026-08-30' } })))).status).toBe(403);
	});
});
