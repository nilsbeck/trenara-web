import { defineConfig } from 'vitest/config';
import { sveltekit } from '@sveltejs/kit/vite';

/**
 * The runner's time zone, not the CI runner's.
 *
 * CI runs in UTC, which has no daylight-saving change, so arithmetic that steps
 * through a week in 24-hour units passed there and took the dashboard down in
 * Europe/Berlin on 25 October 2026 (the 169-hour week; see `forecast.ts`). Set
 * here, before Vitest starts its workers, so every test file inherits it.
 */
process.env.TZ = 'Europe/Berlin';

export default defineConfig({
	plugins: [sveltekit()],
	// Component tests mount into jsdom, so Svelte has to resolve to its client
	// build rather than the SSR one it picks by default under Node.
	resolve: { conditions: ['browser'] },
	test: {
		include: ['src/**/*.{test,spec}.{js,ts}'],
		// Drawn in a real browser by `vitest.visual.config.ts`; jsdom cannot.
		exclude: ['src/**/*.visual.test.ts', 'node_modules/**'],
		environment: 'jsdom',
		globals: true,
		setupFiles: ['src/lib/server/database/test-setup.ts'],
		coverage: {
			provider: 'v8',
			reporter: ['text', 'json', 'html', 'json-summary'],
			/**
			 * Every source file, loaded by a test or not. Without `include`, v8
			 * reports only the files some test happened to import, so a module
			 * nothing tests is not 0% — it is absent, and the totals were figures
			 * for the tested part of the app. Thirty-six files, eighteen of them
			 * API endpoints, sat outside them that way.
			 */
			include: ['src/**/*.{ts,svelte}'],
			exclude: [
				'node_modules/',
				'src/test-utils/',
				'**/*.d.ts',
				'**/*.config.*',
				'**/coverage/**',
				'**/*.test.ts',
				'**/*.fixture.svelte'
			],
			/**
			 * Floors, and this time they are actually floors.
			 *
			 * These were inert twice over. Nothing ever ran `test:coverage` — not
			 * the `test` script, not CI — so they gated nothing; and they were
			 * nested under a `global` key, which is the old c8 shape that Vitest
			 * does not read, so even when run the suite passed with branches at
			 * 75.9% against a stated 80. CI runs coverage now, and these are flat.
			 *
			 * Set just under where the suite actually stands rather than at the
			 * aspirational 80 across the board: a threshold that fails on the day
			 * it is introduced teaches everyone to ignore it. They are a ratchet
			 * against regression — raised here after the goal-sharing feature
			 * (see `.kiro/specs/goal-sharing/`) moved the suite from
			 * 81.2 / 75.9 / 81.5 / 84.0 to 82.91 / 77.23 / 82.61 / 85.77 — raise
			 * them again the same way next time coverage rises, starting with
			 * branches, which is still the weakest.
			 *
			 * Those figures counted only the files a test loaded (see `include`
			 * above). Counting every file, the suite stood at 84.9 / 78.8 / 85.6 /
			 * 88.2; the eighteen endpoint tests, the history writer and the pages
			 * nobody tested brought it to 87.9 / 80.0 / 88.0 / 90.8. Moving the
			 * views' requests into tested view-models brought it to 90.7 / 81.7 /
			 * 90.6 / 93.3, and the floors sit just under that.
			 */
			thresholds: {
				statements: 90,
				branches: 81,
				functions: 90,
				lines: 93
			}
		}
	}
});
