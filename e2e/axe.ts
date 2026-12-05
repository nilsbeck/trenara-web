import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from 'playwright';
import type { AxeResults } from 'axe-core';

const axeSource = readFileSync(
	createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
	'utf8'
);

/**
 * The WCAG A and AA violations axe finds on the page as it stands, one line
 * each: rule, impact and the first offending element.
 *
 * Run against the built app rather than a jsdom mount, because half of what
 * axe checks — contrast, what is visible, what a label resolves to — needs a
 * real layout and the real stylesheet. axe-core is a dev dependency only; it
 * is evaluated into the page here and never bundled — through the debugger
 * rather than a `<script>` tag, which the app's CSP rightly refuses.
 */
export async function axeViolations(page: Page): Promise<string[]> {
	await page.evaluate(axeSource);
	const results = await page.evaluate(() =>
		(window as unknown as { axe: { run(o: object): Promise<AxeResults> } }).axe.run({
			runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
		})
	);
	return results.violations.map(
		(v) =>
			`${v.id} (${v.impact}): ${v.help} — ${v.nodes[0]?.target.join(' ')} (${v.nodes.length}) ${v.nodes[0]?.failureSummary ?? ''}`
	);
}
