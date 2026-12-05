import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/svelte';
import TrainingDetails from '#lib/components/calendar/training-details.svelte';
import type { Entry, ScheduledTraining, TrainingBlock } from '#lib/server/trenara/types.js';

/**
 * The race card with a finish time chosen on this device — the "Set race time
 * goal" button, its dialog, and the plan redrawn for what was chosen.
 */

function step(km: number, time: string, seconds: number, pace: string, paceSec: number) {
	return {
		order: 1,
		type: 'run',
		prior: 'distance',
		time,
		time_in_sec: seconds,
		distance: `${km}km`,
		distance_value: km,
		distance_unit: 'km',
		calc_distance_in_km: km,
		pace: `${pace} min/km`,
		pace_value: paceSec,
		pace_unit: 'min/km',
		text: `Run ${km}km in ${time} (${pace} min/km)`
	} satisfies TrainingBlock;
}

// The race from the screenshot this was asked from: 42 km in 02:50:39.
const race: ScheduledTraining = {
	id: 9001,
	day: 6,
	day_long: '2026-12-06',
	title: 'Valencia 42k',
	description: 'Good luck with your Valencia 42k!',
	show_description_from: 0,
	type: 'training',
	icon_url: '',
	hex_training: '#44A6D3',
	hex_completed: null,
	last_garmin_sync: null,
	// The goal race is pinned: no rail promised, no move, no delete.
	can_be_edited: false,
	can_change_pacing_plan: true,
	training: {
		blocks: [
			{
				order: 1,
				type: 'core',
				repeat: 1,
				blocks: [
					step(5, '20:45', 1245, '04:09', 249),
					step(16.1, '01:05:28', 3928, '04:04', 244),
					step(10.71, '42:59', 2579, '04:01', 241),
					step(10.2, '41:27', 2487, '04:04', 244)
				]
			}
		],
		total_time_in_sec: 10239,
		core_time_in_sec: 10239,
		core_time: '02:50:39',
		core_time_value: 10239,
		core_time_unit: 'sec',
		total_distance: '42km',
		total_distance_value: 42,
		total_distance_unit: 'km',
		total_distance_in_km: 42,
		total_time: '02:50:39',
		total_time_value: 10239,
		total_time_unit: 'sec'
	}
};

const forecast = { seconds: 10692, distance: 42 };

beforeAll(() => {
	const proto = window.HTMLDialogElement.prototype;
	if (!proto.showModal) {
		proto.showModal = function (this: HTMLDialogElement) {
			this.open = true;
		};
	}
	if (!proto.close) {
		proto.close = function (this: HTMLDialogElement) {
			this.open = false;
			this.dispatchEvent(new Event('close'));
		};
	}
});

beforeEach(() => {
	// The detail fetch answers with the same race; nothing here depends on it.
	vi.stubGlobal(
		'fetch',
		vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => race })
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	document.cookie = 'race-target=; Path=/; Max-Age=0';
});

function renderRace(props: Partial<{ training: ScheduledTraining; entry: Entry | null }> = {}) {
	return render(TrainingDetails, {
		props: {
			selectedDate: '2026-12-06',
			training: race,
			entry: null,
			isLoading: false,
			raceForecast: forecast,
			...props
		}
	});
}

async function openDialog() {
	await fireEvent.click(screen.getByRole('button', { name: 'Set race time goal' }));
	await waitFor(() => expect(screen.getByRole('heading', { name: 'Race time goal' })).toBeTruthy());
}

describe('race time goal on the race card', () => {
	it('offers the button on the goal race', () => {
		renderRace();
		expect(screen.getByRole('button', { name: 'Set race time goal' })).toBeTruthy();
		// Nothing chosen yet: Trenara's own plan, and no note.
		expect(screen.getByText('42km · 02:50:39')).toBeTruthy();
		expect(screen.queryByTestId('race-target-note')).toBeNull();
	});

	it('does not offer it on any other session', () => {
		renderRace({ training: { ...race, id: 1, can_change_pacing_plan: false } });
		expect(screen.queryByRole('button', { name: 'Set race time goal' })).toBeNull();
	});

	it('does not offer it once the race has been run', () => {
		const entry = { id: 5, type: 'run', name: 'Valencia', rpe: 8 } as unknown as Entry;
		renderRace({ entry });
		expect(screen.queryByRole('button', { name: 'Set race time goal' })).toBeNull();
	});

	it('draws the race for the time kept on this device', () => {
		document.cookie = 'race-target=9001:10680; Path=/';
		renderRace();

		expect(screen.getByText('42km · 02:58:00')).toBeTruthy();
		expect(screen.getByTestId('race-target-note').textContent).toContain(
			'Trenara planned 02:50:39'
		);
		// Every step redrawn, distances unchanged.
		expect(screen.getByText('Run 5km in 21:39 (04:20 min/km)')).toBeTruthy();
		expect(screen.getByText('Run 16.1km in 01:08:17 (04:14 min/km)')).toBeTruthy();
		expect(screen.queryByText('Run 5km in 20:45 (04:09 min/km)')).toBeNull();
		// The metrics table's plan time too.
		const timeRow = screen.getByText('Time').closest('tr')!;
		expect(timeRow.textContent).toContain('02:58:00');
	});

	it('ignores a time kept for a different session', () => {
		document.cookie = 'race-target=1234:10680; Path=/';
		renderRace();
		expect(screen.getByText('42km · 02:50:39')).toBeTruthy();
		expect(screen.queryByTestId('race-target-note')).toBeNull();
	});

	it('opens on the forecast, and redraws the race on save', async () => {
		renderRace();
		await openDialog();

		const h = screen.getByTestId('race-target-h') as HTMLInputElement;
		const m = screen.getByTestId('race-target-m') as HTMLInputElement;
		const s = screen.getByTestId('race-target-s') as HTMLInputElement;
		expect([h.value, m.value, s.value]).toEqual(['2', '58', '12']);
		expect(screen.getByTestId('race-target-pace').textContent).toContain('04:15 /km');
		expect(
			screen.getByRole('button', { name: /Current forecast/ }).getAttribute('aria-pressed')
		).toBe('true');

		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

		await waitFor(() => expect(screen.getByText('42km · 02:58:12')).toBeTruthy());
		expect(screen.getByTestId('race-target-note')).toBeTruthy();
		expect(document.cookie).toContain('race-target=9001:10692');
	});

	it('takes a time typed by hand', async () => {
		renderRace();
		await openDialog();

		await fireEvent.input(screen.getByTestId('race-target-h'), { target: { value: '3' } });
		await fireEvent.input(screen.getByTestId('race-target-m'), { target: { value: '0' } });
		await fireEvent.input(screen.getByTestId('race-target-s'), { target: { value: '0' } });
		expect(screen.getByTestId('race-target-pace').textContent).toContain('04:17 /km');

		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		await waitFor(() => expect(screen.getByText('42km · 03:00:00')).toBeTruthy());
	});

	it('nudges the pace a second a kilometre', async () => {
		renderRace();
		await openDialog();

		// 2:58:12 is 254.6 s/km; rounded 255, one faster is 254, × 42.
		await fireEvent.click(screen.getByRole('button', { name: '1 second per km faster' }));
		expect(screen.getByTestId('race-target-pace').textContent).toContain('04:14 /km');
		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		await waitFor(() => expect(screen.getByText('42km · 02:57:48')).toBeTruthy());
	});

	it("goes back to Trenara's time from the preset", async () => {
		renderRace();
		await openDialog();
		await fireEvent.click(screen.getByRole('button', { name: /Trenara plan/ }));
		expect((screen.getByTestId('race-target-m') as HTMLInputElement).value).toBe('50');
		expect(screen.getByText("same as Trenara's plan")).toBeTruthy();
	});

	it('refuses a time that is a slip, rather than drawing it', async () => {
		renderRace();
		await openDialog();

		await fireEvent.input(screen.getByTestId('race-target-h'), { target: { value: '0' } });
		expect(screen.getByTestId('race-target-invalid').textContent).toContain('half and double');
		expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);

		await fireEvent.input(screen.getByTestId('race-target-h'), { target: { value: '' } });
		expect(screen.getByTestId('race-target-invalid').textContent).toContain('Enter hours');
	});

	it('resets to the plan and forgets the time', async () => {
		document.cookie = 'race-target=9001:10680; Path=/';
		renderRace();
		await openDialog();

		// Opens on the time already chosen, not on the forecast.
		expect((screen.getByTestId('race-target-m') as HTMLInputElement).value).toBe('58');
		expect((screen.getByTestId('race-target-s') as HTMLInputElement).value).toBe('0');

		await fireEvent.click(screen.getByRole('button', { name: 'Reset to plan' }));
		await waitFor(() => expect(screen.getByText('42km · 02:50:39')).toBeTruthy());
		expect(screen.queryByTestId('race-target-note')).toBeNull();
		expect(document.cookie).not.toContain('race-target=9001');
	});

	it('offers no reset when nothing has been chosen', async () => {
		renderRace();
		await openDialog();
		expect(screen.queryByRole('button', { name: 'Reset to plan' })).toBeNull();
	});

	it("opens on Trenara's time when there is no forecast", async () => {
		render(TrainingDetails, {
			props: {
				selectedDate: '2026-12-06',
				training: race,
				entry: null,
				isLoading: false
			}
		});
		await openDialog();
		expect(screen.queryByRole('button', { name: /Current forecast/ })).toBeNull();
		expect((screen.getByTestId('race-target-m') as HTMLInputElement).value).toBe('50');
	});
});
