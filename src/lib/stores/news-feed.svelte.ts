import { invalidate } from '$app/navigation';
import type { NewsItem, Pagination } from '#lib/server/trenara/types.js';
import { isNewer, isUnread, newestOf, type NewsMark } from '#lib/utils/news-unread.js';
import { describeError, describeResponse } from '#lib/utils/network.js';

const OLDER_FAILED = 'Could not load older news.';

/**
 * The news page's feed: the first page from the load, older pages appended
 * on request, and the read mark sent once the feed is on screen.
 *
 * Seeded once, from the load, and owned from there — the page appends to the
 * list, so it does not track the load's copy.
 */
export class NewsFeedStore {
	items = $state<NewsItem[]>([]);
	pagination = $state<Pagination | null>(null);
	loadingMore = $state(false);
	loadMoreError = $state<string | null>(null);

	/**
	 * Where the reader stood when the page opened — captured once, on purpose.
	 *
	 * Opening the feed marks it read, but the "New" flags have to survive that:
	 * a reader who came here because of a badge should be able to see which
	 * items raised it, not watch them turn ordinary as the page settles.
	 */
	readonly markOnArrival: NewsMark | null;
	readonly #now: number;

	constructor(
		first: { data?: NewsItem[] | null; pagination: Pagination },
		mark: NewsMark | null,
		now = Math.floor(Date.now() / 1000)
	) {
		this.items = first.data ?? [];
		this.pagination = first.pagination;
		this.markOnArrival = mark;
		this.#now = now;
	}

	hasMore = $derived(
		this.pagination !== null && this.pagination.current_page < this.pagination.total_pages
	);
	newCount = $derived(this.items.filter((item) => this.isUnread(item)).length);

	isUnread(item: NewsItem): boolean {
		return isUnread(item, this.markOnArrival, this.#now);
	}

	/**
	 * Tell the server the feed has been seen, now that it is on screen.
	 *
	 * Only ever moves forward — the server ignores an older mark anyway, but
	 * there is no reason to spend the request. The badge is invalidated rather
	 * than the whole page, so the dot clears without disturbing what is being
	 * read.
	 */
	async markRead(): Promise<void> {
		const newest = newestOf(this.items);
		if (!newest) return;
		if (this.markOnArrival && !isNewer(newest, this.markOnArrival)) return;

		try {
			const res = await fetch('/api/v1/news/read', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ lastSeenId: newest.id, lastSeenCreatedAt: newest.createdAt })
			});
			if (res.ok) await invalidate('app:news');
		} catch {
			// A badge that outlives its items for one more load is a small thing;
			// an error on a page the reader came here to read is not.
		}
	}

	async loadMore(): Promise<void> {
		if (this.loadingMore || !this.hasMore || !this.pagination) return;
		this.loadingMore = true;
		this.loadMoreError = null;

		try {
			const res = await fetch(`/api/v1/news?page=${this.pagination.current_page + 1}`);
			if (!res.ok) throw new Error(await describeResponse(res, OLDER_FAILED));
			const page = await res.json();
			this.items = [...this.items, ...(page.data ?? [])];
			this.pagination = page.pagination;
		} catch (e) {
			this.loadMoreError = describeError(e, OLDER_FAILED);
		} finally {
			this.loadingMore = false;
		}
	}
}
