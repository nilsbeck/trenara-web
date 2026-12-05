import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../../test-utils/endpoint.js';
import { PUT } from './+server';

const mockPutFeedback = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	trainingApi: { putFeedback: (...args: unknown[]) => mockPutFeedback(...args) }
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockPutFeedback.mockResolvedValue({ id: 102, rpe: 6, ask_feedback: false });
});

describe('PUT /api/v1/feedback', () => {
	it('rates the entry and answers with Trenara’s updated copy', async () => {
		const res = await PUT(apiEvent({ body: { entryId: 102, feedback: 6 } }));
		expect(mockPutFeedback).toHaveBeenCalledWith(cookies, 102, 6);
		expect(await res.json()).toEqual({ id: 102, rpe: 6, ask_feedback: false });
	});

	it.each([0, 11, 5.5])('refuses a rating of %s, off the 1–10 scale', async (feedback) => {
		const { status, message } = await refusal(PUT(apiEvent({ body: { entryId: 102, feedback } })));
		expect(status).toBe(400);
		expect(message).toContain('feedback');
		expect(mockPutFeedback).not.toHaveBeenCalled();
	});

	it('refuses a body that is not JSON with a 400', async () => {
		expect((await refusal(PUT(apiEvent({ rawBody: '{' })))).status).toBe(400);
	});

	it('passes an entry the account does not have through as a 404', async () => {
		mockPutFeedback.mockRejectedValue(
			new HttpError('No result found', 404, { message: 'No result found' })
		);
		const { status } = await refusal(PUT(apiEvent({ body: { entryId: 999, feedback: 6 } })));
		expect(status).toBe(404);
	});
});
