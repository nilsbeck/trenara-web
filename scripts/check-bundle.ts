/**
 * A budget for what every page downloads, checked against a real build.
 *
 * agents.md said "check the build output, not the intent" about heavy
 * libraries, and nothing did — so whether DOMPurify stayed out of the layout
 * chunk depended on somebody remembering to look. This reads Vite's manifest
 * after `bun run build` and fails when:
 *
 * - the shell every signed-in page loads (the client entry, the root layout
 *   and the `(app)` layout, with everything they import statically) grows
 *   past its gzipped budget; or
 * - a library that must only ever be reached through `import(…)` turns up in
 *   the static graph of any route.
 *
 * The budget sits a little above where the build stands. Raise it on purpose,
 * in the commit that needs the room, with the reason in the message — the same
 * rule as the coverage thresholds.
 *
 * Run: `bun run build && bun run check:bundle`.
 */
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

/**
 * Gzipped bytes the signed-in shell may cost, JS and CSS together.
 *
 * Lowered from 64 KB with SvelteKit 3, whose client runtime took the shell
 * from 59.8 KB to 47.1 KB. Left at 64 the budget would have handed the next
 * twelve kilobytes to whoever asked first, without anyone deciding to.
 *
 * Lowered again from 52 KB when the chat window left the shell for a lazy
 * chunk, taking it from 47.1 KB to 45.4 KB — the same headroom as before, so
 * the saving is kept rather than banked for whoever asks next.
 *
 * Raised to 66 KB when the weighing started counting SvelteKit's own client
 * runtime (`KIT_RUNTIME` below), which SvelteKit 3 loads through `import()`
 * and the static walk had therefore never met: the shell measured 45.8 KB and
 * weighs 61.7 KB, with nothing in the build having changed. The browser was
 * always downloading those sixteen kilobytes; only the number was missing
 * them. It also means most of the drop credited to SvelteKit 3 above was the
 * runtime leaving the static graph rather than leaving the wire. The headroom
 * is the same as before.
 */
const SHELL_BUDGET_BYTES = 66 * 1024;

/**
 * Packages that must only be loaded on the branch that uses them, each with a
 * string that survives minification.
 *
 * Matched against the built files' contents rather than the manifest's source
 * paths: imported lazily, a package gets a chunk and a manifest key of its own,
 * but imported statically it is folded into a shared chunk and its name leaves
 * the manifest altogether — which is exactly the case this has to catch.
 */
const LAZY_ONLY = [
	{ name: 'dompurify', marker: 'data-tt-policy-suffix' },
	// The session card's dialogs: each button is drawn with the card, and the
	// dialog behind it is fetched once the page is idle or on the first tap.
	// Markers are copy from each dialog's own markup.
	{ name: 'session setup sheet', marker: 'Where you are running today' },
	{
		name: 'change-date dialog',
		marker: 'If a training is already scheduled, they will be swapped'
	},
	{ name: 'rating dialog', marker: 'Rate Perceived Exertion' },
	{ name: 'treadmill mode', marker: 'No instructions available for this training' },
	{ name: 'race time dialog', marker: 'your goal in Trenara does not change' },
	// The chat window behind the bubble. The bubble and its badge are in the
	// shell; the window is warmed once idle and mounted on the first tap.
	{ name: 'chat window', marker: 'This conversation is read-only.' },
	// The goal card's distance graphs, which it loads once the page has
	// hydrated. The goal card is their only user.
	{ name: 'distance chart', marker: 'Distance done against distance planned' }
];

/**
 * Modules that must stay out of one route's static graph while another route
 * may still import them statically.
 *
 * The prediction chart is the case: on the prediction-history page it is the
 * page, and imported as such, but on the dashboard it sits behind the goal
 * card's fold and is loaded once the page has hydrated. `LAZY_ONLY` would
 * fail on the history page; this checks the dashboard alone, together with
 * the shell every page carries.
 */
const LAZY_ON_ROUTE = [
	{
		route: 'src/routes/(app)/dashboard/+page.svelte',
		name: 'prediction chart',
		marker: 'Complete training sessions to start tracking your prediction trends'
	}
];

const OUT = '.svelte-kit/output/client';
const MANIFEST = join(OUT, '.vite/manifest.json');
// SvelteKit 3 moved the generated nodes under `build/`. A stale copy at the
// old path survives in a local `.svelte-kit` from a Kit 2 build, so the old
// path is not kept as a fallback: it would weigh last year's shell.
const GENERATED_NODES = '.svelte-kit/generated/build/client-optimized/nodes';

/** The route files whose nodes make up the shell. */
const SHELL_SOURCES = ['src/routes/+layout.svelte', 'src/routes/(app)/+layout.svelte'];

/**
 * SvelteKit's own client runtime — the router, hydration, `devalue`.
 *
 * Since SvelteKit 3 the start script reaches it through `import()` rather than
 * a static import, so a walk of the entries' static graph never met it, and
 * the shell was weighed without it. It is not optional: `init` imports it
 * unconditionally and `start` awaits it, so every page downloads it before it
 * can hydrate. Counted as a root of the shell for that reason.
 */
const KIT_RUNTIME = 'node_modules/@sveltejs/kit/src/runtime/client/client-entry.js';

interface Chunk {
	file: string;
	src?: string;
	isEntry?: boolean;
	imports?: string[];
	dynamicImports?: string[];
	css?: string[];
}

type Manifest = Record<string, Chunk>;

function fail(message: string): never {
	console.error(`✖ ${message}`);
	process.exit(1);
}

/** Every manifest key reached from `roots` through static imports only. */
function staticClosure(manifest: Manifest, roots: string[]): Set<string> {
	const seen = new Set<string>();
	const stack = [...roots];
	while (stack.length) {
		const key = stack.pop()!;
		if (seen.has(key)) continue;
		seen.add(key);
		for (const next of manifest[key]?.imports ?? []) stack.push(next);
	}
	return seen;
}

function gzippedSize(file: string): number {
	return gzipSync(readFileSync(join(OUT, file))).length;
}

/** Bytes for a set of chunks, counting each JS and CSS file once. */
function weigh(manifest: Manifest, keys: Set<string>): number {
	const files = new Set<string>();
	for (const key of keys) {
		const chunk = manifest[key];
		files.add(chunk.file);
		for (const css of chunk.css ?? []) files.add(css);
	}
	let total = 0;
	for (const file of files) total += gzippedSize(file);
	return total;
}

/** The manifest key of the node whose generated module re-exports `source`. */
function nodeKeyFor(manifest: Manifest, source: string): string {
	for (const key of Object.keys(manifest)) {
		if (!key.startsWith(GENERATED_NODES)) continue;
		const generated = readFileSync(key, 'utf8');
		if (generated.includes(`/${source}"`)) return key;
	}
	return fail(`No client node found for ${source} — has the route moved?`);
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

if (!existsSync(MANIFEST)) fail(`${MANIFEST} is missing. Run \`bun run build\` first.`);

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as Manifest;

const entries = Object.keys(manifest).filter((key) => manifest[key].isEntry);
const nodes = Object.keys(manifest).filter((key) => key.startsWith(GENERATED_NODES));
if (!manifest[KIT_RUNTIME]) {
	fail(
		`${KIT_RUNTIME} is not in the build — has SvelteKit moved its runtime? Find it before trusting the shell's weight.`
	);
}
const shellRoots = [
	...entries.filter((key) => !key.startsWith(GENERATED_NODES)),
	KIT_RUNTIME,
	...SHELL_SOURCES.map((source) => nodeKeyFor(manifest, source))
];

let failed = false;

// 1. Lazy-only libraries are unreachable from any route's static graph.
for (const { name, marker } of LAZY_ONLY) {
	const lazyChunk = Object.values(manifest).find((chunk) =>
		readFileSync(join(OUT, chunk.file), 'utf8').includes(marker)
	);
	// Absent altogether would mean the marker has changed, and the check has
	// silently stopped checking anything.
	if (!lazyChunk) fail(`No built file carries ${name}'s marker "${marker}" — update it.`);

	for (const root of new Set([...shellRoots, ...nodes])) {
		for (const key of staticClosure(manifest, [root])) {
			if (readFileSync(join(OUT, manifest[key].file), 'utf8').includes(marker)) {
				console.error(`✖ ${name} is statically reachable from ${root}; it must be import()ed.`);
				failed = true;
			}
		}
	}
}
if (!failed) console.log(`✔ ${LAZY_ONLY.map((l) => l.name).join(', ')} only reached by import()`);

// 1b. Route-scoped lazy modules stay out of that route's static graph.
for (const { route, name, marker } of LAZY_ON_ROUTE) {
	if (
		!Object.values(manifest).some((c) => readFileSync(join(OUT, c.file), 'utf8').includes(marker))
	) {
		fail(`No built file carries ${name}'s marker "${marker}" — update it.`);
	}
	const reachable = staticClosure(manifest, [...shellRoots, nodeKeyFor(manifest, route)]);
	const hit = [...reachable].find((key) =>
		readFileSync(join(OUT, manifest[key].file), 'utf8').includes(marker)
	);
	if (hit) {
		console.error(`✖ ${name} is statically reachable from ${route}; it must be import()ed there.`);
		failed = true;
	} else {
		console.log(`✔ ${name} only reached by import() from ${route}`);
	}
}

// 2. Nothing in the client build reaches `$app/stores`.
//
// SvelteKit 3 removed it, but kept the module as a stub whose every export
// throws — so an import still builds, and type-checks if it comes from a
// dependency, and then fails at hydration. That is what happened with
// `@vercel/speed-insights/sveltekit` in the root layout: every page rendered
// on the server and none of it ever came alive. No test mounts the root
// layout, so the build output is the one place this can be seen.
const STORES_STUB = 'kit/app_stores_removed';
const stubbed = Object.values(manifest)
	.map((chunk) => chunk.file)
	.filter((file) => readFileSync(join(OUT, file), 'utf8').includes(STORES_STUB));
if (stubbed.length > 0) {
	console.error(
		`✖ $app/stores is in the client build (${stubbed.join(', ')}). SvelteKit 3 removed it and ` +
			'its stub throws on use — find the import (often a dependency) and move it to $app/state.'
	);
	failed = true;
} else {
	console.log('✔ nothing in the client build imports the removed $app/stores');
}

// 3. The shell stays within budget.
const shell = weigh(manifest, staticClosure(manifest, shellRoots));
const verdict = shell <= SHELL_BUDGET_BYTES ? '✔' : '✖';
console.log(`${verdict} signed-in shell: ${kb(shell)} gzipped (budget ${kb(SHELL_BUDGET_BYTES)})`);
if (shell > SHELL_BUDGET_BYTES) failed = true;

process.exit(failed ? 1 : 0);
