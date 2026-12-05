import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';

const page = vi.hoisted(() => ({
	route: { id: '/(app)/dashboard' as string | null },
	error: null
}));
vi.mock('$app/state', () => ({ page }));
vi.mock('$app/env', () => ({ browser: true }));
const setRoute = vi.fn();
const mockInject = vi.fn((..._args: unknown[]) => ({ setRoute }));
vi.mock('@vercel/speed-insights', () => ({
	injectSpeedInsights: (...args: unknown[]) => mockInject(...args)
}));

const { default: Layout } = await import('./+layout.svelte');

const children = createRawSnippet(() => ({ render: () => '<p>page</p>' }));

beforeEach(() => {
	vi.clearAllMocks();
	document.head.replaceChildren();
	page.route.id = '/(app)/dashboard';
});

describe('the root layout', () => {
	/**
	 * The one module every page hydrates through. The `$app/stores` stub in the
	 * old speed-insights wrapper stopped it hydrating everywhere; agents.md §7
	 * records why that only showed on a preview. This at least proves it mounts.
	 */
	it('renders the page and reports vitals against the route', () => {
		const { getByText } = render(Layout, { props: { children } });
		expect(getByText('page')).toBeInTheDocument();
		expect(mockInject).toHaveBeenCalledWith(
			expect.objectContaining({ route: '/(app)/dashboard', framework: 'sveltekit' }),
			undefined
		);
		expect(setRoute).toHaveBeenCalledWith('/(app)/dashboard');
	});

	it('sets the default title on a page without its own', () => {
		render(Layout, { props: { children } });
		expect(document.title).toMatch(/^Trainara/);
	});

	it.each(['/(app)/news', '/s/[token]', '/offline'])(
		'leaves the title to %s, which sets its own',
		(route) => {
			page.route.id = route;
			document.title = 'own';
			render(Layout, { props: { children } });
			expect(document.title).toBe('own');
		}
	);
});
