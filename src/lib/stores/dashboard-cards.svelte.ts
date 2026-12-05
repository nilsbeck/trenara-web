import { invalidate } from '$app/navigation';
import type { Goal, UserStats } from '#lib/server/trenara/types.js';

export interface DashboardCards {
	goal: Goal | null;
	userStats: UserStats | null;
}

/**
 * What a background refresh of the dashboard's cards brought back, if one
 * has. The page reads through it to the load's own data, so the cards show
 * something from the first paint and move on quietly afterwards.
 */
export class DashboardCardsStore {
	refreshed = $state<DashboardCards | null>(null);

	/**
	 * Everything on the dashboard except the calendar, which refreshes itself.
	 *
	 * Deliberately not `refreshAll`: that would re-run the page load and fetch
	 * the whole month again, which is the work the calendar's trimmed refresh
	 * exists to avoid. A failed read keeps what is on screen.
	 */
	async refresh(): Promise<void> {
		const [cards] = await Promise.allSettled([
			fetch('/api/v1/dashboard').then((res) => {
				if (!res.ok) throw new Error(`${res.status}`);
				return res.json() as Promise<DashboardCards>;
			}),
			// The navbar's news and chat badges hang off the layout load, which
			// knows nothing about the schedule — so this is cheap to re-run.
			invalidate('app:news')
		]);

		if (cards.status === 'fulfilled') this.refreshed = cards.value;
	}
}
