import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NetworkError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../../test-utils/endpoint.js';
import { GET } from './+server';

const mockGetShoes = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	userApi: { getShoes: (...args: unknown[]) => mockGetShoes(...args) }
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockGetShoes.mockResolvedValue([{ id: 3, name: 'Daily trainer' }]);
});

describe('GET /api/v1/shoes', () => {
	it('answers with the runner’s shoes', async () => {
		const res = await GET(apiEvent());
		expect(mockGetShoes).toHaveBeenCalledWith(cookies);
		expect(await res.json()).toEqual([{ id: 3, name: 'Daily trainer' }]);
	});

	it('answers 502 when Trenara cannot be reached', async () => {
		mockGetShoes.mockRejectedValue(new NetworkError('offline'));
		expect((await refusal(GET(apiEvent()))).status).toBe(502);
	});
});
