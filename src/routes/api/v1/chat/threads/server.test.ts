import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TimeoutError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../../../test-utils/endpoint.js';
import { GET } from './+server';

const mockGetThreads = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	chatApi: { getThreads: (...args: unknown[]) => mockGetThreads(...args) }
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockGetThreads.mockResolvedValue([{ id: 1, title: 'Coach' }]);
});

describe('GET /api/v1/chat/threads', () => {
	it('answers with the runner’s threads', async () => {
		const res = await GET(apiEvent());
		expect(mockGetThreads).toHaveBeenCalledWith(cookies);
		expect(await res.json()).toEqual([{ id: 1, title: 'Coach' }]);
	});

	it('answers 504 when Trenara takes too long', async () => {
		mockGetThreads.mockRejectedValue(new TimeoutError());
		expect((await refusal(GET(apiEvent()))).status).toBe(504);
	});
});
