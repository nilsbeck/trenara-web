import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../../test-utils/endpoint.js';
import { GET } from './+server';

const mockGetNews = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	newsApi: { getNews: (...args: unknown[]) => mockGetNews(...args) }
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockGetNews.mockResolvedValue({ data: [], current_page: 1 });
});

describe('GET /api/v1/news', () => {
	it('reads the first page when none is asked for', async () => {
		await GET(apiEvent());
		expect(mockGetNews).toHaveBeenCalledWith(cookies, 1);
	});

	it('reads the page asked for', async () => {
		const res = await GET(apiEvent({ query: { page: '3' } }));
		expect(mockGetNews).toHaveBeenCalledWith(cookies, 3);
		expect(await res.json()).toEqual({ data: [], current_page: 1 });
	});

	it.each(['0', 'two', '1001'])('refuses page %s', async (page) => {
		expect((await refusal(GET(apiEvent({ query: { page } })))).status).toBe(400);
		expect(mockGetNews).not.toHaveBeenCalled();
	});

	it('passes Trenara’s refusal through with its status', async () => {
		mockGetNews.mockRejectedValue(new HttpError('Unavailable', 503, { message: 'Unavailable' }));
		expect((await refusal(GET(apiEvent()))).status).toBe(503);
	});
});
