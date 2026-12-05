import { defineConfig } from 'vitest/config';

/**
 * The end-to-end suite (`e2e/*.e2e.ts`): the app built with `--mode e2e`,
 * served by `vite preview`, driven in Chromium against the fake Trenara in
 * `e2e/fake-trenara.ts`. Run with `bun run test:e2e`, which builds first.
 *
 * Node, not jsdom: the page lives in the browser Playwright drives, and the
 * test only talks to it. One file at a time and no retries — the servers are
 * shared, and a test that only passes on its second go is a finding.
 */
process.env.TZ = 'Europe/Berlin';

export default defineConfig({
	test: {
		include: ['e2e/**/*.e2e.ts'],
		environment: 'node',
		globalSetup: ['e2e/global-setup.ts'],
		fileParallelism: false,
		testTimeout: 30_000,
		hookTimeout: 90_000
	}
});
