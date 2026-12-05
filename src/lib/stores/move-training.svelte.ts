import type { ScheduledTraining } from '#lib/server/trenara/types.js';
import {
	describeError,
	describeResponse,
	isUnreachableStatus,
	responseMessage
} from '#lib/utils/network.js';

const FAILED = 'Could not move this session.';

/**
 * The day as Trenara's move endpoint takes it: the runner's local calendar
 * day, written with a UTC midnight. It is a day, not an instant — the `Z` is
 * the format the upstream asks for, not a time zone conversion.
 */
export function moveDay(day: Date): string {
	const y = day.getFullYear();
	const m = String(day.getMonth() + 1).padStart(2, '0');
	const d = String(day.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}T00:00:00.000Z`;
}

/** `h:mm:ss` for a goal time in seconds. */
function clock(seconds: number): string {
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = seconds % 60;
	return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Moving a session to another day: Trenara's `test` first, then `save`.
 *
 * The test can answer with a warning the runner may override (the goal time
 * would change, or Trenara declined in a way that is about the goal), which
 * is held in `warning` until they confirm with `save`. A Trenara that is not
 * answering is an error instead — offering "continue" there would only send
 * the save against the same dead connection.
 */
export class MoveTrainingStore {
	submitting = $state(false);
	error = $state<string | null>(null);
	warning = $state<string | null>(null);

	reset() {
		this.submitting = false;
		this.error = null;
		this.warning = null;
	}

	/**
	 * Tests the move and, if nothing needs confirming, saves it. Resolves with
	 * the week Trenara answered the save with, or `null` when the move did not
	 * happen — a warning to confirm, or an error.
	 */
	async check(trainingId: number, day: Date): Promise<ScheduledTraining[] | null> {
		this.submitting = true;
		this.error = null;
		this.warning = null;

		try {
			const res = await this.send(trainingId, day, 'test');

			if (res.ok) {
				const data = await res.json();
				if (data.goal_possible === false) {
					this.warning = `Your goal time would change to ${clock(data.new_goal_time)}. Do you want to continue?`;
					return null;
				}
			} else if (isUnreachableStatus(res.status)) {
				this.error = await describeResponse(res, 'Could not check this change.');
				return null;
			} else if (res.status >= 400 && res.status < 500) {
				// Goal-related rejection from the backend — a warning the runner can override.
				this.warning =
					(await responseMessage(res)) ??
					'This change may affect your goal. Do you want to continue?';
				return null;
			} else {
				// The test endpoint failing does not mean the save will.
				this.warning =
					(await responseMessage(res)) ?? 'Could not verify this change. Do you want to continue?';
				return null;
			}

			return await this.save(trainingId, day);
		} catch (e) {
			this.error = describeError(e, FAILED);
			return null;
		} finally {
			this.submitting = false;
		}
	}

	/**
	 * Saves the move. Resolves with the week Trenara handed back — the moved
	 * session's new day and any session it swapped places with, seated at once
	 * rather than waiting on a re-read that may not reflect the write yet — or
	 * `null` on failure.
	 */
	async save(trainingId: number, day: Date): Promise<ScheduledTraining[] | null> {
		this.submitting = true;
		this.error = null;

		try {
			const res = await this.send(trainingId, day, 'save');
			if (!res.ok) throw new Error(await describeResponse(res, FAILED));

			const saved = (await res.json().catch(() => null)) as { trainings?: unknown } | null;
			return (Array.isArray(saved?.trainings) ? saved.trainings : []) as ScheduledTraining[];
		} catch (e) {
			this.error = describeError(e, FAILED);
			return null;
		} finally {
			this.submitting = false;
		}
	}

	private send(trainingId: number, day: Date, action: 'test' | 'save') {
		return fetch('/api/v1/training/move', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				entryId: trainingId,
				newDate: moveDay(day),
				includeFuture: false,
				action
			})
		});
	}
}
