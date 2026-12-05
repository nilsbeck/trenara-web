import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseError } from '#lib/server/db/errors.js';
import { HttpError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../../test-utils/endpoint.js';
import { GET, POST } from './+server';

const mockGet = vi.fn();
vi.mock('#lib/server/db/prediction-history.js', () => ({
	predictionHistoryDAO: { getUserPredictionHistory: (...args: unknown[]) => mockGet(...args) }
}));
const mockRecord = vi.fn();
vi.mock('#lib/server/history/record.js', () => ({
	recordCurrentPrediction: (...args: unknown[]) => mockRecord(...args)
}));
const mockCheck = vi.fn();
vi.mock('#lib/server/security/rate-limit.js', () => ({
	storageWrites: { check: (...args: unknown[]) => mockCheck(...args) }
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockGet.mockResolvedValue([{ id: 1 }]);
	mockRecord.mockResolvedValue({ recorded: true });
	mockCheck.mockReturnValue({ allowed: true, retryAfterSeconds: 0 });
});

describe('GET /api/v1/prediction-history', () => {
	it('reads the signed-in runner’s rows', async () => {
		const res = await GET(apiEvent());
		expect(mockGet.mock.calls[0][0]).toBe(42);
		expect(await res.json()).toEqual({ records: [{ id: 1 }] });
	});

	it('requires a session', async () => {
		await expect(GET(apiEvent({ user: null }))).rejects.toThrow();
		expect(mockGet).not.toHaveBeenCalled();
	});

	it('answers a failed read as storage, 503', async () => {
		mockGet.mockRejectedValue(new DatabaseError('read', 'boom'));
		const { status } = await refusal(GET(apiEvent()));
		expect(status).toBe(503);
	});
});

describe('POST /api/v1/prediction-history', () => {
	it('records from Trenara for the signed-in runner and ignores any body', async () => {
		const res = await POST(apiEvent({ method: 'POST', body: { userId: 1, value: 'forged' } }));
		expect(mockRecord).toHaveBeenCalledWith(cookies, 42);
		expect(await res.json()).toEqual({ recorded: true });
	});

	it('is limited per runner', async () => {
		mockCheck.mockReturnValue({ allowed: false, retryAfterSeconds: 30 });
		const { status } = await refusal(POST(apiEvent({ method: 'POST' })));
		expect(status).toBe(429);
		expect(mockCheck).toHaveBeenCalledWith('prediction:42');
		expect(mockRecord).not.toHaveBeenCalled();
	});

	it('passes Trenara’s refusal through with its status', async () => {
		mockRecord.mockRejectedValue(new HttpError('No result found', 404, {}));
		expect((await refusal(POST(apiEvent({ method: 'POST' })))).status).toBe(404);
	});

	it('answers a failed write as storage, 503', async () => {
		mockRecord.mockRejectedValue(new DatabaseError('write', 'boom'));
		expect((await refusal(POST(apiEvent({ method: 'POST' })))).status).toBe(503);
	});
});

describe('GET /api/v1/prediction-history, its query', () => {
	it('passes a well-formed start date and a limit capped at 200', async () => {
		await GET(apiEvent({ query: { startDate: '2026-01-06', limit: '5000' } }));
		expect(mockGet).toHaveBeenCalledWith(42, { startDate: '2026-01-06', limit: 200 });
	});

	it('drops a start date or limit that is not one, rather than forwarding it', async () => {
		await GET(apiEvent({ query: { startDate: "2026'; drop", limit: '-1' } }));
		expect(mockGet).toHaveBeenCalledWith(42, { startDate: undefined, limit: undefined });
	});
});
