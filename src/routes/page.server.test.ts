import { describe, it, expect } from 'vitest';
import { isRedirect } from '@sveltejs/kit';
import { load } from './+page.server';

describe('/ load', () => {
	it('sends the root to the dashboard', async () => {
		try {
			await load({} as never);
			expect.unreachable('expected a redirect');
		} catch (e) {
			expect(isRedirect(e) && [e.status, e.location]).toEqual([302, '/dashboard']);
		}
	});
});
