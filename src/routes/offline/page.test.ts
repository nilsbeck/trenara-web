import { describe, it, expect } from 'vitest';
import * as page from './+page';

describe('/offline', () => {
	/** The service worker can only precache what the build wrote to a file. */
	it('is prerendered, so the worker has it before the network goes', () => {
		expect(page.prerender).toBe(true);
	});
});
