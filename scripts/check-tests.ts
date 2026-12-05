/**
 * The test-beside-it rules from agents.md, checked rather than remembered.
 *
 * §9 said "a `+server.ts` has a `server.test.ts` beside it" and §6 "all utility
 * functions must have a `*.test.ts`", and eighteen endpoints had none: the
 * rules were sentences, nothing failed when one was broken, and the coverage
 * report could not show it either — v8 only counted files some test loaded,
 * so an endpoint nobody tested was absent, not 0%. Coverage counts every file
 * now (`vitest.config.ts`); this names the file that is missing its test.
 *
 * Run by `bun run check:tests`, in CI and in the pre-commit command.
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');

/**
 * Modules exempt from a test of their own, each with the reason. A new entry
 * needs one as good as these, not "too hard to test".
 */
const EXEMPT: Record<string, string> = {
	'src/lib/server/trenara/training.ts': 'every wrapper is pinned in api.test.ts',
	'src/lib/server/trenara/user.ts': 'every wrapper is pinned in api.test.ts',
	'src/lib/server/trenara/chat.ts': 'every wrapper is pinned in api.test.ts',
	'src/lib/server/trenara/news.ts': 'every wrapper is pinned in api.test.ts',
	'src/lib/server/trenara/index.ts': 're-exports only',
	'src/lib/server/trenara/types.ts': 'types only; shapes are pinned in payloads.test.ts',
	'src/lib/server/auth/types.ts': 'types only',
	'src/lib/server/db/client.ts': 'constructs the client; every DAO test mocks it',
	'src/lib/server/database/test-setup.ts': 'the test setup itself'
};

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? walk(path) : [path];
	});
}

const files = walk(join(root, 'src')).map((f) => relative(root, f));
const missing: string[] = [];

for (const file of files) {
	const dir = dirname(file);
	const name = basename(file);
	const testsHere = files.filter((f) => dirname(f) === dir && f.endsWith('.test.ts'));

	if (name === '+server.ts') {
		if (!existsSync(join(root, dir, 'server.test.ts'))) {
			missing.push(`${file} — needs server.test.ts beside it (agents.md §9)`);
		}
		continue;
	}

	if (/^\+(page|layout)(\.server)?\.ts$/.test(name)) {
		if (testsHere.length === 0) missing.push(`${file} — its load needs a test beside it (§6)`);
		continue;
	}

	const isModule =
		/^src\/lib\/(utils|schemas|stores|server\/[^/]+)\/[^/]+\.ts$/.test(file) &&
		!file.endsWith('.test.ts') &&
		!file.endsWith('.d.ts');
	if (isModule && !(file in EXEMPT)) {
		const test = file.replace(/(\.svelte)?\.ts$/, '.test.ts');
		if (!existsSync(join(root, test))) missing.push(`${file} — needs ${basename(test)} (§6)`);
	}
}

for (const exempt of Object.keys(EXEMPT)) {
	if (!files.includes(exempt))
		missing.push(`${exempt} — exempt in check-tests.ts but gone; drop it`);
}

if (missing.length > 0) {
	console.error(`✖ ${missing.length} file(s) without the test agents.md asks for:\n`);
	for (const line of missing) console.error(`  ${line}`);
	process.exit(1);
}
console.log('✔ every endpoint, load and module has its test');
