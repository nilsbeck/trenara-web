import { describe, it, expect, vi } from 'vitest';

const logout = vi.fn().mockResolvedValue(undefined);
vi.mock('#lib/server/auth/token-manager.js', () => ({
	TokenManager: { getInstance: () => ({ logout }) }
}));

const { POST } = await import('./+server');

function event() {
	const cookies = { delete: vi.fn() };
	return { cookies, event: { cookies } as unknown as Parameters<typeof POST>[0] };
}

describe('POST /logout', () => {
	it('ends the session, forgets the race time and goes to the login page', async () => {
		const { cookies, event: e } = event();

		await expect(POST(e)).rejects.toMatchObject({ status: 303, location: '/login' });

		expect(logout).toHaveBeenCalledWith(cookies);
		// The race time chosen on this device is not for whoever signs in next.
		expect(cookies.delete).toHaveBeenCalledWith('race-target', { path: '/' });
	});
});
