import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MoveTrainingStore, moveDay } from './move-training.svelte';

const mockFetch = vi.fn();

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

/** The `action` of each request sent, in order. */
function actions(): string[] {
	return mockFetch.mock.calls.map(([, init]) => JSON.parse(init.body).action);
}

const DAY = new Date(2026, 8, 3);
const MOVED = [{ id: 7, day_long: '2026-09-03' }];

beforeEach(() => {
	mockFetch.mockReset();
	vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('moveDay', () => {
	it('writes the local day at a UTC midnight, as Trenara takes it', () => {
		expect(moveDay(new Date(2026, 8, 3, 23, 30))).toBe('2026-09-03T00:00:00.000Z');
	});
});

describe('MoveTrainingStore', () => {
	it('saves straight after a test that needs nothing confirmed', async () => {
		mockFetch
			.mockResolvedValueOnce(json({ goal_possible: true }))
			.mockResolvedValueOnce(json({ trainings: MOVED }));
		const move = new MoveTrainingStore();

		expect(await move.check(7, DAY)).toEqual(MOVED);
		expect(actions()).toEqual(['test', 'save']);
		expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({
			entryId: 7,
			newDate: '2026-09-03T00:00:00.000Z',
			includeFuture: false,
			action: 'save'
		});
		expect(move.submitting).toBe(false);
	});

	it('stops to ask when the goal time would change, and saves once confirmed', async () => {
		mockFetch.mockResolvedValueOnce(json({ goal_possible: false, new_goal_time: 12_605 }));
		const move = new MoveTrainingStore();

		expect(await move.check(7, DAY)).toBeNull();
		expect(move.warning).toBe('Your goal time would change to 3:30:05. Do you want to continue?');
		expect(actions()).toEqual(['test']);

		mockFetch.mockResolvedValueOnce(json({ trainings: MOVED }));
		expect(await move.save(7, DAY)).toEqual(MOVED);
	});

	it('passes a goal refusal on as a warning the runner may override', async () => {
		mockFetch.mockResolvedValueOnce(json({ message: 'Too close to your race' }, 422));
		const move = new MoveTrainingStore();
		await move.check(7, DAY);
		expect(move.warning).toBe('Too close to your race');
		expect(move.error).toBeNull();
	});

	it('treats a failing test endpoint as a warning, since the save may still work', async () => {
		mockFetch.mockResolvedValueOnce(new Response('', { status: 500 }));
		const move = new MoveTrainingStore();
		await move.check(7, DAY);
		expect(move.warning).toBe('Could not verify this change. Do you want to continue?');
	});

	it('offers no override when Trenara is not answering', async () => {
		mockFetch.mockResolvedValueOnce(json({ message: 'Trenara did not answer' }, 504));
		const move = new MoveTrainingStore();
		await move.check(7, DAY);
		expect(move.warning).toBeNull();
		expect(move.error).toBeTruthy();
	});

	it('says why a refused save failed', async () => {
		mockFetch.mockResolvedValueOnce(json({ message: 'This training cannot be moved' }, 403));
		const move = new MoveTrainingStore();
		expect(await move.save(7, DAY)).toBeNull();
		expect(move.error).toMatch(/cannot be moved/);
	});

	it('counts a save whose body is not the week as moved, with nothing to seat', async () => {
		mockFetch.mockResolvedValueOnce(new Response('ok', { status: 200 }));
		const move = new MoveTrainingStore();
		expect(await move.save(7, DAY)).toEqual([]);
	});

	it('says so when the network fails, and forgets a warning on reset', async () => {
		mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		const move = new MoveTrainingStore();
		await move.check(7, DAY);
		expect(move.error).toBeTruthy();
		move.reset();
		expect(move.error).toBeNull();
		expect(move.warning).toBeNull();
	});
});
