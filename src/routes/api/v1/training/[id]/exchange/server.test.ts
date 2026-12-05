import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../../../../test-utils/endpoint.js';
import { GET, PUT } from './+server';

const mockOptions = vi.fn();
const mockExchange = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	trainingApi: {
		getExchangeOptions: (...args: unknown[]) => mockOptions(...args),
		exchangeTraining: (...args: unknown[]) => mockExchange(...args)
	}
}));

const params = { id: '77' };

beforeEach(() => {
	vi.clearAllMocks();
	mockOptions.mockResolvedValue([{ id: 5, title: 'Fartlek' }]);
	mockExchange.mockResolvedValue({ id: 78, title: 'Fartlek' });
});

describe('GET /api/v1/training/[id]/exchange', () => {
	it('lists the candidates Trenara offers for that training', async () => {
		const res = await GET(apiEvent({ params }));
		expect(mockOptions).toHaveBeenCalledWith(cookies, 77);
		expect(await res.json()).toEqual([{ id: 5, title: 'Fartlek' }]);
	});

	it('refuses a training id that is not one', async () => {
		expect((await refusal(GET(apiEvent({ params: { id: 'x' } })))).status).toBe(400);
		expect(mockOptions).not.toHaveBeenCalled();
	});
});

describe('PUT /api/v1/training/[id]/exchange', () => {
	it('swaps in the chosen candidate, by the candidate’s own id', async () => {
		const res = await PUT(apiEvent({ params, body: { candidateId: 5 } }));
		expect(mockExchange).toHaveBeenCalledWith(cookies, 77, 5);
		expect(await res.json()).toEqual({ id: 78, title: 'Fartlek' });
	});

	it('refuses a candidate that is not an id, naming the field', async () => {
		const { status, message } = await refusal(PUT(apiEvent({ params, body: { candidateId: -1 } })));
		expect(status).toBe(400);
		expect(message).toContain('candidateId');
		expect(mockExchange).not.toHaveBeenCalled();
	});

	it('passes Trenara’s refusal through with its status', async () => {
		mockExchange.mockRejectedValue(
			new HttpError('The candidate is no longer available', 422, {
				message: 'The candidate is no longer available'
			})
		);
		const { status, message } = await refusal(PUT(apiEvent({ params, body: { candidateId: 5 } })));
		expect(status).toBe(422);
		expect(message).toContain('no longer available');
	});
});
