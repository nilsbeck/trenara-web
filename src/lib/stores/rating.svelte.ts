import type { Entry } from '#lib/server/trenara/types.js';
import { describeError, describeResponse } from '#lib/utils/network.js';
import { ratedEntry } from '#lib/utils/rated-entry.js';
import { rememberRating } from '#lib/utils/rated-locally.js';

/** What a rating that reached Trenara settled on. */
export interface Rated {
	/** The RPE now stored: the server's copy when it sent one, else the value sent. */
	rpe: number;
	/** The whole entry as the server answered, or `null` when the body was not it. */
	updated: Entry | null;
}

const FAILED = 'Could not save your rating.';

/**
 * Rating a done session, for both places that offer it — the inline card
 * under a session that asks for feedback and the dialog that changes a
 * rating already given. The two used to carry the same forty lines each.
 */
export class RatingStore {
	value = $state(5);
	submitting = $state(false);
	error = $state<string | null>(null);

	/** Back to a rating's starting point: the one already given, or the middle. */
	reset(current: number | null) {
		this.value = current ?? 5;
		this.error = null;
	}

	/**
	 * Sends the rating. Resolves with what was stored, or `null` when it failed
	 * — the reason is in `error`.
	 */
	async submit(entryId: number): Promise<Rated | null> {
		this.submitting = true;
		this.error = null;
		const rpe = this.value;

		try {
			const res = await fetch('/api/v1/feedback', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ entryId, feedback: rpe })
			});
			if (!res.ok) throw new Error(await describeResponse(res, FAILED));

			// The write to Trenara has happened, whatever the body below turns out
			// to hold — remembered so a read that has not caught up with it yet
			// (a reload landing on a stale instance, an upstream still propagating
			// the write) does not put the prompt back up. See `rated-locally.ts`.
			rememberRating(entryId, rpe);

			// The response is the whole updated entry. Prefer it over the value
			// just sent — it is what was actually stored, and it carries
			// `ask_feedback` already retired.
			//
			// A body that is not that entry is not a failed rating: the write
			// already succeeded, so the rating stays on screen either way and
			// only the week's copy is left for the next refresh to correct.
			// That includes a body that is not JSON at all, which is why the
			// parse cannot be allowed to reach the catch below.
			const updated = ratedEntry(await res.json().catch(() => null), entryId);
			return { rpe: updated?.rpe ?? rpe, updated };
		} catch (e) {
			this.error = describeError(e, FAILED);
			return null;
		} finally {
			this.submitting = false;
		}
	}
}
