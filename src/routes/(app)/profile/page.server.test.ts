import { describe, it, expect } from 'vitest';
import { load } from './+page.server';

describe('/profile load', () => {
	it('hands on the account the layout already read, and nothing else', async () => {
		const userData = { id: 1, email: 'runner@example.test' };
		const result = await load({
			parent: async () => ({ userData, newsBadge: 3, chatBadge: 1 })
		} as never);
		expect(result).toEqual({ userData });
	});
});
