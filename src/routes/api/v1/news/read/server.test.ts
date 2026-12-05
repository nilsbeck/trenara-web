import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseError } from '#lib/server/db/errors.js';
import { apiEvent, refusal } from '../../../../../test-utils/endpoint.js';
import { POST } from './+server';

const mockAdvance = vi.fn();
vi.mock('#lib/server/db/news-read-state.js', () => ({
	newsReadStateDAO: { advanceMark: (...args: unknown[]) => mockAdvance(...args) }
}));
const mockClearBadge = vi.fn();
vi.mock('#lib/server/news/badge.js', () => ({
	clearBadgeCache: (...args: unknown[]) => mockClearBadge(...args)
}));

const mark = { lastSeenId: 12, lastSeenCreatedAt: 1_780_000_000 };

beforeEach(() => {
	vi.clearAllMocks();
	mockAdvance.mockResolvedValue({ advanced: true });
});

describe('POST /api/v1/news/read', () => {
	it('advances the signed-in runner’s mark, never one named in the body', async () => {
		const res = await POST(apiEvent({ method: 'POST', body: { ...mark, userId: 1 } }));
		expect(mockAdvance).toHaveBeenCalledWith(42, { id: 12, createdAt: 1_780_000_000 });
		expect(mockClearBadge).toHaveBeenCalledWith(42);
		expect(await res.json()).toEqual({ advanced: true });
	});

	it('requires a session', async () => {
		await expect(POST(apiEvent({ method: 'POST', body: mark, user: null }))).rejects.toThrow();
		expect(mockAdvance).not.toHaveBeenCalled();
	});

	it('refuses milliseconds sent for seconds, which would mark every future item read', async () => {
		const { status, message } = await refusal(
			POST(apiEvent({ method: 'POST', body: { ...mark, lastSeenCreatedAt: 1_780_000_000_000 } }))
		);
		expect(status).toBe(400);
		expect(message).toContain('lastSeenCreatedAt');
		expect(mockAdvance).not.toHaveBeenCalled();
	});

	it('answers a failed write as storage, 503, and leaves the badge alone', async () => {
		mockAdvance.mockRejectedValue(new DatabaseError('write failed'));
		const { status } = await refusal(POST(apiEvent({ method: 'POST', body: mark })));
		expect(status).toBe(503);
		expect(mockClearBadge).not.toHaveBeenCalled();
	});
});
