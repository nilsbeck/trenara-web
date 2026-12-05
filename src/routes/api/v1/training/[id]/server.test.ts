import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../../../test-utils/endpoint.js';
import { GET } from './+server';

const mockGetTraining = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	trainingApi: { getTraining: (...args: unknown[]) => mockGetTraining(...args) }
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockGetTraining.mockResolvedValue({ id: 77, can_change_distance: true });
});

describe('GET /api/v1/training/[id]', () => {
	it('answers with the full training, capability flags and all', async () => {
		const res = await GET(apiEvent({ params: { id: '77' } }));
		expect(mockGetTraining).toHaveBeenCalledWith(cookies, 77);
		expect(await res.json()).toEqual({ id: 77, can_change_distance: true });
	});

	it.each(['abc', '0', '-3', '1.5'])('refuses the id %s before asking Trenara', async (id) => {
		const { status } = await refusal(GET(apiEvent({ params: { id } })));
		expect(status).toBe(400);
		expect(mockGetTraining).not.toHaveBeenCalled();
	});

	it('passes a training the account does not have through as Trenara’s 404', async () => {
		mockGetTraining.mockRejectedValue(
			new HttpError('No result found', 404, { message: 'No result found' })
		);
		const { status, message } = await refusal(GET(apiEvent({ params: { id: '77' } })));
		expect(status).toBe(404);
		expect(message).toBe('No result found');
	});
});
