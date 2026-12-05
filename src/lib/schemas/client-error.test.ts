import { describe, it, expect } from 'vitest';
import { clientErrorSchema } from './client-error';

describe('clientErrorSchema', () => {
	it('accepts a report and fills what was left out', () => {
		expect(clientErrorSchema.parse({ source: 'error', message: 'x is undefined' })).toEqual({
			source: 'error',
			message: 'x is undefined',
			stack: null,
			route: null,
			version: null
		});
	});

	it.each([
		['an unknown source', { source: 'console', message: 'm' }],
		['a message past 500', { source: 'error', message: 'm'.repeat(501) }],
		['a stack past 4000', { source: 'error', message: 'm', stack: 's'.repeat(4001) }],
		['a route past 200', { source: 'error', message: 'm', route: '/'.repeat(201) }]
	])('refuses %s', (_, body) => {
		expect(clientErrorSchema.safeParse(body).success).toBe(false);
	});
});
