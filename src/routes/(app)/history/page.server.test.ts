import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseError } from '#lib/server/db/errors.js';
import { apiEvent, refusal } from '../../../test-utils/endpoint.js';
import { load } from './+page.server';

const mockBackfill = vi.fn();
const mockGet = vi.fn();
vi.mock('#lib/server/db/prediction-history.js', () => ({
	predictionHistoryDAO: {
		backfillRiegelCurve: (...a: unknown[]) => mockBackfill(...a),
		getUserPredictionHistory: (...a: unknown[]) => mockGet(...a)
	}
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockBackfill.mockResolvedValue(0);
	mockGet.mockResolvedValue([{ id: 1 }]);
});

describe('/history load', () => {
	it('back-fills, then reads the runner’s rows', async () => {
		expect(await load(apiEvent())).toEqual({ records: [{ id: 1 }] });
		expect(mockBackfill).toHaveBeenCalledWith(42);
		expect(mockGet).toHaveBeenCalledWith(42);
		expect(mockBackfill.mock.invocationCallOrder[0]).toBeLessThan(
			mockGet.mock.invocationCallOrder[0]
		);
	});

	it('still renders when the back-fill fails — it is best-effort', async () => {
		mockBackfill.mockRejectedValue(new Error('timeout'));
		expect(await load(apiEvent())).toEqual({ records: [{ id: 1 }] });
	});

	it('fails the page with a storage 503 rather than draw an empty history', async () => {
		mockGet.mockRejectedValue(new DatabaseError('read', 'boom'));
		expect((await refusal(load(apiEvent()))).status).toBe(503);
	});
});
