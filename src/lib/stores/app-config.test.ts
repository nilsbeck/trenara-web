import { describe, it, expect } from 'vitest';
import { appConfig } from './app-config.svelte';
import type { AppConfig } from '#lib/server/trenara/types.js';

describe('appConfig', () => {
	it('is empty until the layout seats one, and can be emptied again', () => {
		expect(appConfig.current).toBeNull();
		const config = { cross_types: [] } as unknown as AppConfig;
		appConfig.set(config);
		// `$state` hands back a deep proxy of what it was given, so equal, not identical.
		expect(appConfig.current).toEqual(config);
		appConfig.set(null);
		expect(appConfig.current).toBeNull();
	});
});
