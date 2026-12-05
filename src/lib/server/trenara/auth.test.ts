import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRequest = vi.fn();
vi.mock('./client', () => ({
	fetchClient: { request: (...args: unknown[]) => mockRequest(...args) }
}));

const { authApi } = await import('./auth');

/** The form fields of the body the last call sent. */
function sentForm(): Record<string, string> {
	const [, options] = mockRequest.mock.calls.at(-1)!;
	return Object.fromEntries(new URLSearchParams(options.body as string));
}

beforeEach(() => {
	vi.clearAllMocks();
	mockRequest.mockResolvedValue({ access_token: 'a', refresh_token: 'r', expires_in: 3600 });
});

describe('authApi.login', () => {
	it('asks for a password grant, form-encoded, with the client’s Basic credential', async () => {
		await authApi.login({ username: 'runner@example.test', password: 'p&ss=word' });

		const [path, options] = mockRequest.mock.calls[0];
		expect(path).toBe('/oauth/token');
		expect(options.method).toBe('POST');
		expect(options.headers).toEqual({
			'Content-Type': 'application/x-www-form-urlencoded',
			Authorization: 'Basic test-basic-bearer-token'
		});
		// Encoded, not concatenated: a password with & or = must arrive intact.
		expect(sentForm()).toEqual({
			grant_type: 'password',
			username: 'runner@example.test',
			password: 'p&ss=word'
		});
	});

	it('is not retried: a refused password must not be tried again on the runner’s behalf', async () => {
		await authApi.login({ username: 'u', password: 'p' });
		expect(mockRequest.mock.calls[0][1].retries).toBeUndefined();
	});

	it('hands back the tokens Trenara answered with', async () => {
		expect(await authApi.login({ username: 'u', password: 'p' })).toEqual({
			access_token: 'a',
			refresh_token: 'r',
			expires_in: 3600
		});
	});

	it('lets Trenara’s refusal through to the caller', async () => {
		mockRequest.mockRejectedValue(new Error('invalid_grant'));
		await expect(authApi.login({ username: 'u', password: 'p' })).rejects.toThrow('invalid_grant');
	});
});

describe('authApi.refreshToken', () => {
	it('asks for a refresh grant with the client’s Basic credential, retried', async () => {
		await authApi.refreshToken({ refresh_token: 'r1' });

		const [path, options] = mockRequest.mock.calls[0];
		expect(path).toBe('/oauth/token');
		expect(options.headers.Authorization).toBe('Basic test-basic-bearer-token');
		expect(options.retries).toBe(2);
		expect(sentForm()).toEqual({ grant_type: 'refresh_token', refresh_token: 'r1' });
	});
});
