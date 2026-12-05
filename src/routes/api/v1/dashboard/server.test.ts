import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies } from '../../../../test-utils/endpoint.js';
import { GET } from './+server';

const mockGetGoal = vi.fn();
const mockGetUserStats = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	trainingApi: { getGoal: (...args: unknown[]) => mockGetGoal(...args) },
	userApi: { getUserStats: (...args: unknown[]) => mockGetUserStats(...args) }
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockGetGoal.mockResolvedValue({ id: 7 });
	mockGetUserStats.mockResolvedValue({ best_times: {} });
});

describe('GET /api/v1/dashboard', () => {
	it('answers with the goal and the stats together', async () => {
		const res = await GET(apiEvent());
		expect(mockGetGoal).toHaveBeenCalledWith(cookies);
		expect(await res.json()).toEqual({ goal: { id: 7 }, userStats: { best_times: {} } });
	});

	/** Mirrors the page load: a card that cannot be drawn is absent, not a failed refresh. */
	it('fails soft: a refused goal is null and the stats still arrive', async () => {
		mockGetGoal.mockRejectedValue(new HttpError('No result found', 404));
		const res = await GET(apiEvent());
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ goal: null, userStats: { best_times: {} } });
	});

	it('fails soft on the stats too', async () => {
		mockGetUserStats.mockRejectedValue(new Error('down'));
		expect(await (await GET(apiEvent())).json()).toEqual({ goal: { id: 7 }, userStats: null });
	});
});
