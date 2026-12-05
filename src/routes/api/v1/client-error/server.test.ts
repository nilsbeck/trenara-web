import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiEvent, refusal } from '../../../../test-utils/endpoint.js';
import { POST } from './+server';

const mockCheck = vi.fn();
vi.mock('#lib/server/security/rate-limit.js', () => ({
	clientErrors: { check: (...a: unknown[]) => mockCheck(...a) }
}));

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	vi.clearAllMocks();
	mockCheck.mockReturnValue({ allowed: true, retryAfterSeconds: 0 });
	logged = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

const report = {
	source: 'error',
	message: "Cannot read properties of undefined (reading 'split')",
	stack: 'TypeError: …\n    at goal-card.js:1:2',
	route: '/(app)/dashboard',
	version: 'build-1'
};

describe('POST /api/v1/client-error', () => {
	it('logs the report under the runner’s id, and answers 204', async () => {
		const res = await POST(apiEvent({ method: 'POST', body: report }));
		expect(res.status).toBe(204);
		expect(mockCheck).toHaveBeenCalledWith('client-error:42');
		const [line] = logged.mock.calls[0] as [string];
		expect(line).toContain('[client-error] user 42 /(app)/dashboard (error, build build-1)');
		expect(line).toContain("reading 'split'");
		expect(line).toContain('at goal-card.js:1:2');
		expect(line).not.toContain('runner@example.test');
	});

	it('drops a report past the limit, still answering 204', async () => {
		mockCheck.mockReturnValue({ allowed: false, retryAfterSeconds: 30 });
		const res = await POST(apiEvent({ method: 'POST', body: report }));
		expect(res.status).toBe(204);
		expect(logged).not.toHaveBeenCalled();
	});

	it('refuses a body that does not fit, and logs nothing', async () => {
		const { status } = await refusal(
			POST(apiEvent({ method: 'POST', body: { ...report, message: 'm'.repeat(501) } }))
		);
		expect(status).toBe(400);
		expect(logged).not.toHaveBeenCalled();
	});

	it('requires a session, so it is never an anonymous write into the log', async () => {
		await expect(POST(apiEvent({ method: 'POST', body: report, user: null }))).rejects.toThrow();
		expect(logged).not.toHaveBeenCalled();
	});
});
