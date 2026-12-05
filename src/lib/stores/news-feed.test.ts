import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { NewsItem, Pagination } from '#lib/server/trenara/types.js';

const mockInvalidate = vi.fn();
vi.mock('$app/navigation', () => ({ invalidate: (key: string) => mockInvalidate(key) }));

const { NewsFeedStore } = await import('./news-feed.svelte');

const NOW = 1_780_000_000;
const mockFetch = vi.fn();

function item(id: number, created_at: number): NewsItem {
	return { id, title: `Item ${id}`, content: '', video_url: null, created_at, attachment: null };
}

function page(current_page: number, total_pages: number): Pagination {
	return { total: 0, count: 0, per_page: 10, current_page, total_pages, links: {} };
}

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

const FIRST = { data: [item(3, NOW - 100), item(2, NOW - 200)], pagination: page(1, 2) };

beforeEach(() => {
	mockFetch.mockReset();
	mockInvalidate.mockReset().mockResolvedValue(undefined);
	vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('NewsFeedStore', () => {
	it('counts what is newer than the mark the reader arrived with', () => {
		const feed = new NewsFeedStore(FIRST, { id: 2, createdAt: NOW - 200 }, NOW);
		expect(feed.newCount).toBe(1);
		expect(feed.isUnread(FIRST.data[0])).toBe(true);
		expect(feed.isUnread(FIRST.data[1])).toBe(false);
		expect(feed.hasMore).toBe(true);
	});

	it('marks the newest item read and clears the badge', async () => {
		mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
		const feed = new NewsFeedStore(FIRST, { id: 2, createdAt: NOW - 200 }, NOW);
		await feed.markRead();

		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe('/api/v1/news/read');
		expect(JSON.parse(init.body)).toEqual({ lastSeenId: 3, lastSeenCreatedAt: NOW - 100 });
		expect(mockInvalidate).toHaveBeenCalledWith('app:news');
		// The flags stay as they were on arrival.
		expect(feed.newCount).toBe(1);
	});

	it('sends no mark that would not move it forward', async () => {
		const feed = new NewsFeedStore(FIRST, { id: 3, createdAt: NOW - 100 }, NOW);
		await feed.markRead();
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it('stays quiet when the mark cannot be saved', async () => {
		mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
		const feed = new NewsFeedStore(FIRST, null, NOW);
		await expect(feed.markRead()).resolves.toBeUndefined();
		expect(mockInvalidate).not.toHaveBeenCalled();
	});

	it('appends the next page, and stops when there is none', async () => {
		mockFetch.mockResolvedValue(json({ data: [item(1, NOW - 300)], pagination: page(2, 2) }));
		const feed = new NewsFeedStore(FIRST, null, NOW);

		await feed.loadMore();

		expect(mockFetch.mock.calls[0][0]).toBe('/api/v1/news?page=2');
		expect(feed.items.map((i) => i.id)).toEqual([3, 2, 1]);
		expect(feed.hasMore).toBe(false);
		await feed.loadMore();
		expect(mockFetch).toHaveBeenCalledOnce();
	});

	it('says why older news could not load, and keeps what it has', async () => {
		mockFetch.mockResolvedValue(json({ message: 'Trenara did not answer' }, 504));
		const feed = new NewsFeedStore(FIRST, null, NOW);
		await feed.loadMore();
		expect(feed.loadMoreError).toBeTruthy();
		expect(feed.loadingMore).toBe(false);
		expect(feed.items).toHaveLength(2);
	});

	it('draws an empty feed from a page with no items', () => {
		const feed = new NewsFeedStore({ data: null, pagination: page(1, 1) }, null, NOW);
		expect(feed.items).toEqual([]);
		expect(feed.hasMore).toBe(false);
	});
});
