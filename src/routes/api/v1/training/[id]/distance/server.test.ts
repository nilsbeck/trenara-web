import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../../../../test-utils/endpoint.js';
import { PUT } from './+server';

const mockCall = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	trainingApi: { setDistance: (...args: unknown[]) => mockCall(...args) }
}));

const params = { id: '77' };

beforeEach(() => {
	vi.clearAllMocks();
	mockCall.mockResolvedValue({ id: 77, updated: true });
});

describe('PUT /api/v1/training/[id]/distance — Scale the distance', () => {
	it('forwards the parsed body for that training and answers with Trenara’s copy', async () => {
		const res = await PUT(apiEvent({ params, body: { distanceValue: 10 }, method: 'PUT' }));
		expect(mockCall).toHaveBeenCalledWith(cookies, 77, 10);
		expect(await res.json()).toEqual({ id: 77, updated: true });
	});

	it('refuses a body that does not fit, naming the field, and sends nothing upstream', async () => {
		const { status, message } = await refusal(
			PUT(apiEvent({ params, body: { distanceValue: 1000 }, method: 'PUT' }))
		);
		expect(status).toBe(400);
		expect(message).toContain('distanceValue');
		expect(mockCall).not.toHaveBeenCalled();
	});

	it('refuses a body that is not JSON with a 400, not a crash', async () => {
		const { status } = await refusal(PUT(apiEvent({ params, rawBody: '{"x":', method: 'PUT' })));
		expect(status).toBe(400);
		expect(mockCall).not.toHaveBeenCalled();
	});

	it('refuses a training id that is not one', async () => {
		const { status } = await refusal(
			PUT(apiEvent({ params: { id: 'abc' }, body: { distanceValue: 10 }, method: 'PUT' }))
		);
		expect(status).toBe(400);
		expect(mockCall).not.toHaveBeenCalled();
	});

	it('passes Trenara’s refusal through with its status', async () => {
		mockCall.mockRejectedValue(
			new HttpError('This training cannot be changed', 403, {
				message: 'This training cannot be changed'
			})
		);
		const { status, message } = await refusal(
			PUT(apiEvent({ params, body: { distanceValue: 10 }, method: 'PUT' }))
		);
		expect(status).toBe(403);
		expect(message).toContain('cannot be changed');
	});
});
