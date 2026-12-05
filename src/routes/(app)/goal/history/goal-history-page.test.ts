import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/svelte';
import Page from './+page.svelte';

const row = (overrides: Record<string, unknown> = {}) => ({
	id: 1,
	user_id: 42,
	goal_name: 'Berlin Marathon',
	distance: '42.195 km',
	goal_time: '3:30:00',
	goal_pace: '4:58',
	final_predicted_time: '3:28:10',
	final_predicted_pace: '4:56',
	start_date: '2026-01-05',
	end_date: '2026-09-27',
	...overrides
});

function mount(records: ReturnType<typeof row>[]) {
	render(Page, { props: { data: { records } as never } });
}

afterEach(() => vi.useRealTimers());

describe('/goal/history', () => {
	it('says plainly when nothing is archived yet', () => {
		mount([]);
		expect(screen.getByText(/No archived goals yet/)).toBeInTheDocument();
		expect(screen.queryByRole('table')).toBeNull();
	});

	it('draws a row per goal, with its period and length', () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(2026, 5, 1));
		mount([row()]);

		const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
		expect(cells.map((c) => c.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
			'Berlin Marathon',
			'42.195 km',
			'3:30:00 4:58',
			'3:28:10 4:56',
			'Jan 5, 2026 Sep 27, 2026',
			'38 weeks',
			'In progress'
		]);
	});

	it('says N/A for a goal archived without a prediction', () => {
		mount([row({ final_predicted_time: null, final_predicted_pace: null })]);
		expect(screen.getByText('N/A')).toBeInTheDocument();
	});

	/**
	 * Failed on the old page, which read the bare end date with `new Date()` —
	 * UTC midnight, two in the morning in Berlin — so on race day itself, with
	 * the race still to run, the goal already read as Completed.
	 */
	it('keeps the goal in progress for the whole of race day', () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(2026, 8, 27, 10, 0));
		mount([row()]);
		expect(screen.getByText('In progress')).toBeInTheDocument();
	});

	it('calls it completed the day after', () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(2026, 8, 28, 0, 30));
		mount([row()]);
		expect(screen.getByText('Completed')).toBeInTheDocument();
	});
});
