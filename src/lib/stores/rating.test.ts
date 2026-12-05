import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RatingStore } from './rating.svelte';
import { reconcileRatedEntries, resetRatedLocally } from '#lib/utils/rated-locally.js';
import type { Entry } from '#lib/server/trenara/types.js';

/** What this browser would patch onto an unrated entry 101 read back now. */
function remembered(): number | null {
	return reconcileRatedEntries([{ id: 101, rpe: null } as Entry])[0].rpe;
}

const mockFetch = vi.fn();

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

beforeEach(() => {
	resetRatedLocally();
	mockFetch.mockReset();
	vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('RatingStore', () => {
	it('starts in the middle, or on the rating already given', () => {
		const rating = new RatingStore();
		expect(rating.value).toBe(5);
		rating.reset(8);
		expect(rating.value).toBe(8);
		rating.reset(null);
		expect(rating.value).toBe(5);
	});

	it('sends the rating and settles on the entry the server stored', async () => {
		mockFetch.mockResolvedValue(json({ id: 101, rpe: 7, ask_feedback: false }));
		const rating = new RatingStore();
		rating.value = 6;

		const rated = await rating.submit(101);

		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe('/api/v1/feedback');
		expect(init.method).toBe('PUT');
		expect(JSON.parse(init.body)).toEqual({ entryId: 101, feedback: 6 });
		expect(rated).toEqual({ rpe: 7, updated: expect.objectContaining({ id: 101, rpe: 7 }) });
		expect(rating.submitting).toBe(false);
		expect(rating.error).toBeNull();
	});

	it('remembers a rating that reached Trenara, so a stale read cannot undo it', async () => {
		mockFetch.mockResolvedValue(json({ id: 101, rpe: 6 }));
		const rating = new RatingStore();
		rating.value = 6;
		await rating.submit(101);
		expect(remembered()).toBe(6);
	});

	it('keeps the value sent when the body is not the entry, and is still a success', async () => {
		mockFetch.mockResolvedValue(new Response('not json', { status: 200 }));
		const rating = new RatingStore();
		rating.value = 4;
		expect(await rating.submit(101)).toEqual({ rpe: 4, updated: null });
		expect(rating.error).toBeNull();
	});

	it('says why a refused rating failed, and remembers nothing', async () => {
		mockFetch.mockResolvedValue(json({ message: 'This entry cannot be rated' }, 403));
		const rating = new RatingStore();
		expect(await rating.submit(101)).toBeNull();
		expect(rating.error).toMatch(/cannot be rated/);
		expect(rating.submitting).toBe(false);
		expect(remembered()).toBeNull();
	});

	it('says so when the network fails', async () => {
		mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));
		const rating = new RatingStore();
		expect(await rating.submit(101)).toBeNull();
		expect(rating.error).toBeTruthy();
	});
});
