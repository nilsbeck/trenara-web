// @ts-check

import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import svelteParser from 'svelte-eslint-parser';

// eslint.config.js
import { globalIgnores } from 'eslint/config';

/**
 * The invariants in agents.md §7 that grep can see, turned into errors.
 *
 * agents.md says of itself that a rule nobody runs is not a rule; these are the
 * ones cheap enough to enforce mechanically. Each message names the section to
 * read. Where a site breaks one on purpose, it carries an
 * `eslint-disable-next-line` with the reason beside it — that comment is what
 * tells a decision apart from a regression.
 */
const bannedSyntax = [
	{
		selector: "TSNonNullExpression > MemberExpression[object.name='locals'][property.name='user']",
		message: 'Use requireUser(locals), never locals.user! — see agents.md §7, Identity and access.'
	},
	{
		selector:
			"CallExpression[callee.property.name=/^(slice|split|substring)$/] > MemberExpression > CallExpression[callee.property.name='toISOString']",
		message:
			"toISOString() is the UTC day, not the runner's. Use #lib/utils/date — see agents.md §9, Dates."
	},
	{
		selector: "CallExpression[callee.name='setInterval']",
		message:
			'Polling must pause in a hidden tab. Use #lib/utils/revalidation — see agents.md §7, Requests and caching.'
	},
	{
		selector:
			"AssignmentExpression > MemberExpression[property.name=/^(innerHTML|outerHTML)$/], CallExpression[callee.property.name='insertAdjacentHTML']",
		message:
			'Markup reaches the DOM only through #lib/utils/sanitize — see agents.md §3, XSS & sanitization.'
	},
	{
		selector:
			"CallExpression[callee.name='parseBody'] > AwaitExpression > CallExpression[callee.property.name='json']",
		message:
			'request.json() throws on a body that is not JSON and answers 500. Use readBody(schema, request) — see agents.md §9, Where things go.'
	},
	{
		selector: "ImportExpression[source.value='dompurify']",
		message: 'Load DOMPurify through loadSanitizer() in #lib/utils/sanitize, which owns its config.'
	},
	{
		selector: 'MemberExpression[property.name=/^hex_(training|graph|completed|text)$/]',
		message:
			'An upstream colour reaches a style attribute only through trainingColor (#lib/utils/hex-color); a block is coloured by kind with blockColor — see agents.md §3, XSS & sanitization.'
	},
	{
		// The charts' scrub areas were silenced with these and stayed mouse-only.
		selector: 'SvelteHTMLComment[value=/svelte-ignore\\s+a11y/]',
		message:
			'Fix the accessibility warning rather than silencing it: a control needs a role, a name and keys — agents.md §4, Accessibility.'
	}
];

/** `text-primary` as a class, bare or behind variants; not `-text`, `-foreground` or an opacity. */
const BARE_PRIMARY_TEXT = '/(^|\\s|:)text-primary(\\s|$)/';
const PRIMARY_TEXT_MESSAGE =
	'Pink text is text-primary-text: the primary is a fill colour and only 4.1:1 as text on a card — agents.md §4, Accessibility.';

/** Everything above except the rules a given file is the sanctioned home of. */
function bannedSyntaxExcept(...allowed) {
	return [
		'error',
		...bannedSyntax.filter((rule) => !allowed.some((a) => rule.selector.includes(a)))
	];
}

export default tseslint.config(
	{
		files: ['**/*.{js,ts,jsx,tsx}'],
		ignores: ['**/node_modules/**', '**/$*/**', '**/.svelte-kit/**', '$*', '.svelte-kit']
	},
	eslint.configs.recommended,
	tseslint.configs.recommended,
	{
		rules: {
			'no-restricted-syntax': ['error', ...bannedSyntax],
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: 'dompurify',
							message:
								'A static import ships DOMPurify in whichever chunk imports it. Use loadSanitizer() from #lib/utils/sanitize.'
						},
						{ name: 'axios', message: 'Use fetch — agents.md §5.' },
						{
							name: 'lucide-svelte',
							message:
								'Deprecated upstream, and its icons are Svelte 4 components. Use @lucide/svelte — agents.md §4.'
						},
						{
							name: 'svelte/store',
							message: 'Client state is runes — agents.md §9, Client state.'
						},
						{
							name: '$app/stores',
							message: 'Removed in SvelteKit 3; its stub throws at hydration. Use $app/state.'
						},
						{
							name: '@vercel/speed-insights/sveltekit',
							message:
								'Imports the removed $app/stores and breaks hydration. See the root +layout.svelte.'
						}
					],
					patterns: [
						{ group: ['lodash', 'lodash/*', 'lodash-es'], message: 'Use native JS — agents.md §5.' }
					]
				}
			],
			// `const { omitted: _, ...rest } = obj` is the idiomatic way to drop a
			// key, and `_`-prefixed bindings are deliberate placeholders.
			'@typescript-eslint/no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_',
					caughtErrorsIgnorePattern: '^_',
					ignoreRestSiblings: true
				}
			]
		}
	},
	/**
	 * Components, which the linter could not see at all.
	 *
	 * The config matched only `.{js,ts,jsx,tsx}` and there was no Svelte parser,
	 * so roughly thirty-five components — the whole UI — went unlinted. That is
	 * how a `children: any` in the app layout survived a passing `bun run lint`
	 * although `agents.md` says "No `any`": the one file the rule was broken in
	 * was a file the rule was never applied to.
	 */
	...svelte.configs.recommended,
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		languageOptions: {
			parser: svelteParser,
			parserOptions: {
				parser: tseslint.parser,
				extraFileExtensions: ['.svelte']
			}
		},
		rules: {
			// Svelte 5 runes are compiler constructs; the base rule reads a `$state`
			// reassignment in a template as a mutation of an outer binding.
			'no-undef': 'off',

			/**
			 * Off, because this codebase reassigns rather than mutates.
			 *
			 * The rule wants `SvelteMap`/`SvelteSet`/`SvelteDate` wherever one of
			 * the built-ins appears in reactive code, on the assumption that it
			 * will be mutated in place and the mutation expected to be noticed.
			 * That is not the pattern here: the stores build a new `Map` and
			 * assign it (`seenMessageIds = withSeen(…)`), and the calendar's dates
			 * are constructed, read and thrown away. Swapping in the reactive
			 * wrappers would add a proxy to every date arithmetic helper on the
			 * calendar's hot path to buy reactivity that nothing asks for.
			 *
			 * Worth revisiting if a store ever does start mutating in place —
			 * that is the case the rule is genuinely for.
			 */
			'svelte/prefer-svelte-reactivity': 'off',

			/**
			 * Off: the app is served from the root and has no `base` path.
			 *
			 * The rule wants every `href` wrapped in `resolve()` so a base path
			 * can be prepended. There is none configured, none planned, and the
			 * service worker's one path-sensitive lookup already reads `files`
			 * rather than writing a literal. Turning it on would put a function
			 * call around every link in the app to defend against a setting that
			 * does not exist.
			 */
			'svelte/no-navigation-without-resolve': 'off',
			// Some Trenara payload fields are only ever rendered, and destructuring
			// them out of props is how a component says what it accepts.
			'@typescript-eslint/no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_',
					caughtErrorsIgnorePattern: '^_',
					ignoreRestSiblings: true
				}
			]
		}
	},
	// A view draws; its view-model fetches (agents.md §4, View and view-model).
	// Eight components and pages called `fetch` themselves, so their requests
	// and their loading and error states could only be tested by mounting them.
	{
		files: ['**/*.svelte'],
		rules: {
			'no-restricted-syntax': [
				'error',
				...bannedSyntax,
				{
					selector: "CallExpression[callee.name='fetch']",
					message:
						'A view does not fetch: put the request in a #lib/stores view-model and test it there — agents.md §4, View and view-model.'
				},
				// The primary is a fill colour, 4.1:1 as text on a card. Pink text
				// is the lifted `primary-text` (src/app.css).
				...['SvelteLiteral', 'Literal'].map((node) => ({
					selector: `${node}[value=${BARE_PRIMARY_TEXT}]`,
					message: PRIMARY_TEXT_MESSAGE
				})),
				{
					selector: "SvelteDirective[kind='Class'][key.name.name=/^text-primary$/]",
					message: PRIMARY_TEXT_MESSAGE
				}
			]
		}
	},
	/**
	 * A ceiling on a view's length, as a ratchet.
	 *
	 * Four components grew to between seven hundred and eleven hundred lines,
	 * most of it logic, one change at a time — each change reasonable, none of
	 * them the one to stop at (agents.md §4). They were pinned at that length
	 * until their logic moved into view-models; every view is under the
	 * ceiling now, and there are no exceptions. A view that reaches it moves
	 * logic into a view-model, or a part of itself into a view of its own; the
	 * ceiling is not raised and a file is not exempted.
	 */
	{
		files: ['**/*.svelte'],
		rules: { 'max-lines': ['error', { max: 450 }] }
	},
	// The sanctioned homes of the banned patterns: the one timer that is gated
	// on visibility, the one module allowed to load DOMPurify, and the two that
	// check an upstream colour before anything draws it.
	{
		files: ['src/lib/utils/revalidation.ts'],
		rules: { 'no-restricted-syntax': bannedSyntaxExcept('setInterval') }
	},
	{
		files: ['src/lib/utils/sanitize.ts'],
		rules: { 'no-restricted-syntax': bannedSyntaxExcept('dompurify') }
	},
	// The one module that reads an upstream colour, and checks it as one.
	{
		files: ['src/lib/utils/hex-color.ts'],
		rules: { 'no-restricted-syntax': bannedSyntaxExcept('hex_') }
	},
	// Tests build fixtures with fixed UTC timestamps and fake timers on purpose,
	// and read a fixture's colour back to compare it, which draws nothing.
	{
		files: ['**/*.test.ts'],
		rules: { 'no-restricted-syntax': bannedSyntaxExcept('toISOString', 'setInterval', 'hex_') }
	},
	// Generated output — build artifacts and coverage reports, never edited.
	// Mirrors the "Output" section of .gitignore; eslint does not read .gitignore
	// itself, so a plain `npm run build && npm run lint` would otherwise lint the
	// minified bundles.
	globalIgnores(['.svelte-kit', '.output', '.vercel', '.netlify', '.wrangler', 'build', 'coverage'])
);
