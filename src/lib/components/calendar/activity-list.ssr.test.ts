// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import ActivityList from './activity-list.svelte';
import { activityWeekEntries, ENTRY_IDS } from '../../../test-utils/activity-week.js';

/**
 * The list as the server draws it, under Node with no time zone of the
 * runner's: the clock time comes from the entry's own `start_time` text, so it
 * must read the same here as in the browser, or hydration would keep the
 * server's wrong hour.
 */
describe('ActivityList on the server', () => {
	const entries = activityWeekEntries();
	const restDay = entries.filter((e) => e.id === ENTRY_IDS.restRide || e.id === ENTRY_IDS.restSwim);

	it('writes the wall-clock start time, not the server’s', () => {
		const { body } = render(ActivityList, { props: { activities: restDay, isLoading: false } });
		expect(body).toContain('08:15 · 12.4km · 28:40');
		expect(body).toContain('19:00 · 1.8km · 42:05');
	});

	it('folds several activities and opens a lone one', () => {
		const several = render(ActivityList, { props: { activities: restDay, isLoading: false } });
		expect(several.body).not.toMatch(/<details[^>]*\bopen\b/);

		const one = render(ActivityList, {
			props: { activities: restDay.slice(0, 1), isLoading: false }
		});
		expect(one.body).toMatch(/<details[^>]*\bopen\b/);
	});
});
