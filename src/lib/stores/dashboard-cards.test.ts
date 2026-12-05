import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockInvalidate = vi.fn();
vi.mock('$app/navigation', () => ({ invalidate: (key: string) => mockInvalidate(key) }));

const { DashboardCardsStore } = await import('./dashboard-cards.svelte');

const mockFetch = vi.fn();
const CARDS = { goal: { id: 7, name: 'Berlin' }, userStats: { best_times: {} } };

beforeEach(() => {
	mockFetch.mockReset();
	mockInvalidate.mockReset().mockResolvedValue(undefined);
	vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('DashboardCardsStore', () => {
	it('holds nothing until a refresh, so the load’s copy is drawn', () => {
		expect(new DashboardCardsStore().refreshed).toBeNull();
	});

	it('takes the goal and stats a refresh brought, and refreshes the badges beside them', async () => {
		mockFetch.mockResolvedValue(new Response(JSON.stringify(CARDS), { status: 200 }));
		const cards = new DashboardCardsStore();
		await cards.refresh();
		expect(mockFetch.mock.calls[0][0]).toBe('/api/v1/dashboard');
		expect(cards.refreshed).toEqual(CARDS);
		expect(mockInvalidate).toHaveBeenCalledWith('app:news');
	});

	it('keeps what is on screen when the read fails', async () => {
		mockFetch
			.mockResolvedValueOnce(new Response(JSON.stringify(CARDS), { status: 200 }))
			.mockResolvedValueOnce(new Response('{}', { status: 502 }));
		const cards = new DashboardCardsStore();
		await cards.refresh();
		await cards.refresh();
		expect(cards.refreshed).toEqual(CARDS);
	});

	it('never rejects, even with the network gone', async () => {
		mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
		const cards = new DashboardCardsStore();
		await expect(cards.refresh()).resolves.toBeUndefined();
		expect(cards.refreshed).toBeNull();
	});
});
