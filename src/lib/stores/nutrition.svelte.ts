import type { NutritionAdvice } from '#lib/server/trenara/types.js';

/*
	How long the tab waits before it gives up and says so.

	Nothing else between here and the Trenara API sets a deadline, so a request
	that never comes back left the tab on its "Loading..." for ever — the one
	state a user cannot do anything about, and cannot tell apart from a slow
	day. Past this the request is abandoned and the failure is shown, with a
	way to ask again.
*/
export const NUTRITION_TIMEOUT_MS = 15_000;

/**
 * The selected day's nutrition advice, fetched when its tab is opened.
 *
 * The advice is derived from the session, so it is keyed by the day *and*
 * the version of the plan it was for: a session that moved underneath —
 * overnight, or on a background refresh — invalidates it just as surely as
 * picking a different day does.
 */
export class NutritionStore {
	data = $state<NutritionAdvice | null>(null);
	loading = $state(false);
	error = $state<string | null>(null);

	#loadedKey: string | null = null;
	#request: AbortController | null = null;

	/** Another day was chosen: drop what is held, so the tab asks again. */
	forget() {
		this.#loadedKey = null;
		this.data = null;
		this.error = null;
	}

	async load(day: string, revision: number): Promise<void> {
		const key = `${revision}:${day}`;
		if (key === this.#loadedKey) return; // already loaded for this date and plan
		this.#loadedKey = key;

		// A newer request owns the state from here.
		this.#request?.abort();
		const controller = new AbortController();
		this.#request = controller;

		this.loading = true;
		this.error = null;

		let timedOut = false;
		const deadline = setTimeout(() => {
			timedOut = true;
			controller.abort();
		}, NUTRITION_TIMEOUT_MS);

		try {
			const res = await fetch(`/api/v1/nutrition?timestamp=${encodeURIComponent(day)}`, {
				signal: controller.signal
			});
			if (!res.ok) throw new Error(`${res.status}`);
			this.data = await res.json();
		} catch (e) {
			const aborted = e instanceof DOMException && e.name === 'AbortError';
			if (aborted && !timedOut) return;

			this.data = null;
			this.error = timedOut
				? 'Nutrition took too long to load.'
				: 'Could not load nutrition for this day.';
			// A failed date is not a loaded date. Without this the guard above
			// treats the failure as the answer, and every later visit to the tab
			// returns the same blank — with no way to ask again.
			this.#loadedKey = null;
		} finally {
			clearTimeout(deadline);
			if (this.#request === controller) this.loading = false;
		}
	}
}
