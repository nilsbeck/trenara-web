import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import Page from './+page.svelte';

const record = (day: string, overrides: Record<string, unknown> = {}) => ({
	id: Number(day.replaceAll('-', '')),
	user_id: 42,
	predicted_time: '3:28:10',
	predicted_pace: '4:56',
	predicted_time_10k: '44:30',
	predicted_pace_10k: '4:27',
	derived_time_10k: null,
	derived_pace_10k: null,
	riegel_exponent: 1.07,
	riegel_source: 'fitted',
	recorded_at: day,
	created_at: `${day}T08:00:00Z`,
	...overrides
});

function mount(records: ReturnType<typeof record>[]) {
	render(Page, { props: { data: { records } as never } });
}

// jsdom has no ResizeObserver; the charts size themselves with one.
beforeAll(() => {
	globalThis.ResizeObserver ??= class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
});

describe('/history', () => {
	it('says so when there is no history yet', () => {
		mount([]);
		expect(screen.getByText('No prediction history available yet.')).toBeInTheDocument();
		expect(screen.getByText('0 records')).toBeInTheDocument();
	});

	it('counts the plotted rows and says how many were converted', () => {
		mount([
			record('2026-08-01'),
			record('2026-08-02', {
				predicted_time_10k: null,
				predicted_pace_10k: null,
				derived_time_10k: '44:10',
				derived_pace_10k: '4:25'
			})
		]);
		expect(screen.getByText('2 records')).toBeInTheDocument();
		expect(screen.getByText(/1 of these was converted/)).toBeInTheDocument();
	});

	it('says how many rows it could not draw, rather than dropping them silently', () => {
		mount([
			record('2026-08-01'),
			record('2026-08-02', { predicted_time_10k: null, predicted_pace_10k: null })
		]);
		expect(screen.getByText('1 record')).toBeInTheDocument();
		expect(screen.getByText(/1 record is not shown/)).toBeInTheDocument();
	});

	it('draws both charts once mounted, the loading placeholders gone', () => {
		mount([record('2026-08-01'), record('2026-08-02')]);
		expect(screen.queryByText('Loading chart...')).toBeNull();
		expect(screen.getByText('All-Time 10K Prediction Progress')).toBeInTheDocument();
		expect(screen.getByText('Endurance Shape')).toBeInTheDocument();
	});
});
