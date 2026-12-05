import { defineConfig } from 'vitest/config';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { playwright } from '@vitest/browser-playwright';

/**
 * Visual render tests: components mounted in a real Chromium with the app's
 * own stylesheet, compared against reference screenshots in `__screenshots__`
 * beside each test. `bun run test:visual`; `bun run test:visual:update`
 * rewrites the references after an intended change — look at the new images
 * before committing them.
 *
 * Kept apart from `vitest.config.ts` because jsdom cannot draw: it has no
 * layout and no CSS cascade, so a dot the wrong colour or a card that does not
 * fold passes every jsdom test there is. Only `*.visual.test.ts` runs here,
 * and the main suite leaves those files out.
 *
 * Screenshots only compare if every machine draws the same pixels, so four
 * things are pinned: the browser (the `playwright` version in package.json
 * decides the Chromium build, here and in CI), the viewport and pixel ratio
 * below, and the font — `src/test-utils/visual-setup.ts` draws everything in
 * Inter from `@fontsource/inter` rather than `system-ui`, which is a different
 * font on every machine — and the way glyphs are rasterised (see the launch
 * flags). The comparison still allows a sliver of mismatch for anti-aliasing
 * at the edges of glyphs.
 */
process.env.TZ = 'Europe/Berlin';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	test: {
		include: ['src/**/*.visual.test.ts'],
		setupFiles: ['src/test-utils/visual-setup.ts'],
		browser: {
			enabled: true,
			headless: true,
			provider: playwright({
				contextOptions: { deviceScaleFactor: 2 },
				// Chromium on Linux takes antialiasing, hinting and subpixel text
				// from the machine's fontconfig. This session's container had
				// slight hinting and RGB subpixel text; the GitHub runner draws
				// differently, and the first CI run failed every screenshot that
				// held text by about 1% of its pixels. These two flags override
				// fontconfig, so every machine rasterises glyphs the same way:
				// unhinted outlines, greyscale edges.
				launchOptions: { args: ['--font-render-hinting=none', '--disable-lcd-text'] }
			}),
			// A phone: the calendar folds to one week below 768px, which is how
			// most runners see it.
			viewport: { width: 420, height: 900 },
			instances: [{ browser: 'chromium' }],
			expect: {
				toMatchScreenshot: {
					comparatorName: 'pixelmatch',
					comparatorOptions: { threshold: 0.2, allowedMismatchedPixelRatio: 0.005 }
				}
			}
		}
	}
});
