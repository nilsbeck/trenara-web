import { refreshAll } from '$app/navigation';
import { describeError, describeResponse } from '#lib/utils/network.js';

export type ShareAction = 'create' | 'rotate' | 'revoke';

const METHOD: Record<ShareAction, 'POST' | 'PUT' | 'DELETE'> = {
	create: 'POST',
	rotate: 'PUT',
	revoke: 'DELETE'
};

const FAILED = 'That could not be saved.';

/**
 * The share dialog's requests: create a link, replace it with a new one, or
 * take it down.
 *
 * Holds no copy of the share itself. The row the dialog reads comes from
 * `/goal`'s load, so each change ends with `refreshAll()` and the new state
 * arrives through that same path rather than through a second one that could
 * disagree with it.
 */
export class GoalShareStore {
	/** The title the link is shared under, as the runner is editing it. */
	title = $state('');
	pending = $state<ShareAction | null>(null);
	error = $state<string | null>(null);

	/** Opens the dialog on the existing title, or the goal's own name for a first link. */
	start(existingTitle: string | null, goalName: string) {
		this.title = existingTitle ?? goalName;
		this.error = null;
	}

	async run(action: ShareAction): Promise<boolean> {
		const method = METHOD[action];
		this.pending = action;
		this.error = null;
		try {
			const res = await fetch('/api/v1/goal-share', {
				method,
				...(method === 'DELETE'
					? {}
					: {
							headers: { 'Content-Type': 'application/json' },
							body: JSON.stringify({ title: this.title })
						})
			});
			if (!res.ok) throw new Error(await describeResponse(res, FAILED));
			await refreshAll();
			return true;
		} catch (e) {
			this.error = describeError(e, FAILED);
			return false;
		} finally {
			this.pending = null;
		}
	}
}
