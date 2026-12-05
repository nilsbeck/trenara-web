import { describe, it, expect } from 'vitest';
import { isHttpError } from '@sveltejs/kit';
import { requireUser } from './guard';

describe('requireUser', () => {
	it('hands back the runner the hook resolved', () => {
		const user = { id: 42 } as NonNullable<App.Locals['user']>;
		expect(requireUser({ user } as App.Locals)).toBe(user);
	});

	it('answers 401 when there is none, rather than letting a route assert one', () => {
		try {
			requireUser({ user: null } as App.Locals);
			expect.unreachable();
		} catch (e) {
			expect(isHttpError(e) && e.status).toBe(401);
		}
	});
});
