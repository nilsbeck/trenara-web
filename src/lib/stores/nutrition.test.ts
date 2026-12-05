import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NutritionStore, NUTRITION_TIMEOUT_MS } from './nutrition.svelte';

const mockFetch = vi.fn();
const ADVICE = { meals: [{ id: 1 }] };

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

beforeEach(() => {
	mockFetch.mockReset();
	vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('NutritionStore', () => {
	it('loads the day’s advice, pending until it lands', async () => {
		mockFetch.mockResolvedValue(json(ADVICE));
		const nutrition = new NutritionStore();

		const loading = nutrition.load('2026-08-28', 1);
		expect(nutrition.loading).toBe(true);
		await loading;

		expect(mockFetch.mock.calls[0][0]).toBe('/api/v1/nutrition?timestamp=2026-08-28');
		expect(nutrition.data).toEqual(ADVICE);
		expect(nutrition.loading).toBe(false);
	});

	it('asks once per day and plan, and again when the plan changed', async () => {
		mockFetch.mockImplementation(async () => json(ADVICE));
		const nutrition = new NutritionStore();
		await nutrition.load('2026-08-28', 1);
		await nutrition.load('2026-08-28', 1);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		await nutrition.load('2026-08-28', 2);
		expect(mockFetch).toHaveBeenCalledTimes(2);
	});

	it('asks again after forget, as for another day', async () => {
		mockFetch.mockImplementation(async () => json(ADVICE));
		const nutrition = new NutritionStore();
		await nutrition.load('2026-08-28', 1);
		nutrition.forget();
		expect(nutrition.data).toBeNull();
		await nutrition.load('2026-08-28', 1);
		expect(mockFetch).toHaveBeenCalledTimes(2);
	});

	it('says it failed, and lets the same day be asked for again', async () => {
		mockFetch.mockResolvedValueOnce(json({}, 502)).mockResolvedValueOnce(json(ADVICE));
		const nutrition = new NutritionStore();

		await nutrition.load('2026-08-28', 1);
		expect(nutrition.error).toBe('Could not load nutrition for this day.');
		expect(nutrition.loading).toBe(false);

		await nutrition.load('2026-08-28', 1);
		expect(nutrition.data).toEqual(ADVICE);
		expect(nutrition.error).toBeNull();
	});

	it('gives up on a request that never answers, and says so', async () => {
		vi.useFakeTimers();
		mockFetch.mockImplementation(
			(_url: string, init: RequestInit) =>
				new Promise((_, reject) =>
					init.signal?.addEventListener('abort', () =>
						reject(new DOMException('aborted', 'AbortError'))
					)
				)
		);
		const nutrition = new NutritionStore();
		const loading = nutrition.load('2026-08-28', 1);
		await vi.advanceTimersByTimeAsync(NUTRITION_TIMEOUT_MS);
		await loading;
		expect(nutrition.error).toBe('Nutrition took too long to load.');
		expect(nutrition.loading).toBe(false);
	});

	it('lets a newer day win over an older one still on its way', async () => {
		let answerOld!: (r: Response) => void;
		mockFetch
			.mockImplementationOnce(
				(_url: string, init: RequestInit) =>
					new Promise((resolve, reject) => {
						answerOld = resolve;
						init.signal?.addEventListener('abort', () =>
							reject(new DOMException('aborted', 'AbortError'))
						);
					})
			)
			.mockResolvedValueOnce(json(ADVICE));
		const nutrition = new NutritionStore();
		const old = nutrition.load('2026-08-27', 1);
		await nutrition.load('2026-08-28', 1);
		answerOld(json({ stale: true }));
		await old;
		expect(nutrition.data).toEqual(ADVICE);
		expect(nutrition.error).toBeNull();
	});
});
