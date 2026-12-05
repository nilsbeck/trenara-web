import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseError } from '#lib/server/db/errors.js';
import { apiEvent, refusal } from '../../../../test-utils/endpoint.js';
import { load } from './+page.server';

const mockGet = vi.fn();
vi.mock('#lib/server/db/goal-history.js', () => ({
	goalHistoryDAO: { getGoalHistory: (...a: unknown[]) => mockGet(...a) }
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockGet.mockResolvedValue([{ id: 1 }]);
});

describe('/goal/history load', () => {
	it('reads the signed-in runner’s archive', async () => {
		expect(await load(apiEvent())).toEqual({ records: [{ id: 1 }] });
		expect(mockGet).toHaveBeenCalledWith(42);
	});

	it('fails the page on an unreadable table rather than claim no goals were archived', async () => {
		mockGet.mockRejectedValue(new DatabaseError('read', 'boom'));
		expect((await refusal(load(apiEvent()))).status).toBe(503);
	});
});
