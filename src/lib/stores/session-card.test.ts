import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScheduledTraining, ScheduledTrainingDetail } from '#lib/server/trenara/types.js';
import { activityEntry } from '../../test-utils/activity-week';
import { createSessionCardModel, type SessionCardInput } from './session-card.svelte';
import { SessionDetailStore } from './session-detail.svelte';
import { RaceTargetStore } from './race-target.svelte';

function session(overrides: Partial<ScheduledTrainingDetail> = {}): ScheduledTrainingDetail {
	return {
		id: 1,
		day: 0,
		day_long: '2026-08-22',
		title: 'Tempo run',
		description: '',
		show_description_from: 0,
		type: 'training',
		icon_url: '',
		hex_training: '#E69F00',
		hex_completed: null,
		last_garmin_sync: null,
		can_be_edited: true,
		training: {
			blocks: [],
			total_time_in_sec: 2700,
			core_time_in_sec: 1800,
			core_time: '00:30:00',
			core_time_value: 30,
			core_time_unit: 'min',
			total_time: '00:45:00',
			total_time_value: 45,
			total_time_unit: 'min',
			total_distance: '9 km',
			core_distance: '6 km'
		},
		...overrides
	};
}

const rated = () =>
	activityEntry({ id: 77, start_time: '2026-08-20T07:00:00+02:00', rpe: 6, distance: '9.1 km' });
const unrated = () => ({ ...rated(), rpe: null });

function model(input: Partial<SessionCardInput>, detail = new SessionDetailStore()) {
	return createSessionCardModel(
		() => ({
			selectedDate: '2026-08-22',
			training: session(),
			entry: null,
			raceForecast: null,
			...input
		}),
		detail,
		new RaceTargetStore()
	);
}

describe('createSessionCardModel', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 7, 21, 12, 0));
	});
	afterEach(() => vi.useRealTimers());

	it('offers move and delete on an editable session still ahead', () => {
		const card = model({});
		expect(card.isTodayOrFuture).toBe(true);
		expect(card.canMove).toBe(true);
		expect(card.canDelete).toBe(true);
		expect(card.needsRating).toBe(false);
	});

	it('moves a missed session in the past but does not delete it', () => {
		const card = model({ selectedDate: '2026-08-19' });
		expect(card.canMove).toBe(true);
		expect(card.canDelete).toBe(false);
	});

	it('offers neither on a session Trenara pins', () => {
		const card = model({ training: session({ can_be_edited: false }) });
		expect(card.canMove).toBe(false);
		expect(card.canDelete).toBe(false);
	});

	it('asks for a rating on a run without one, and settles a past rated one', () => {
		expect(model({ selectedDate: '2026-08-20', entry: unrated() }).needsRating).toBe(true);
		const past = model({ selectedDate: '2026-08-20', entry: rated() });
		expect(past.needsRating).toBe(false);
		expect(past.ratingSettled).toBe(true);
		expect(past.canMove).toBe(false);
		// Rated today: the star still opens the rating, not a read-only view.
		expect(model({ selectedDate: '2026-08-21', entry: rated() }).ratingSettled).toBe(false);
	});

	it('promises a setup rail only while the detail is out for an editable session', () => {
		const detail = new SessionDetailStore();
		detail.loading = true;
		expect(model({}, detail).setupLoading).toBe(true);
		expect(model({ training: session({ can_be_edited: false }) }, detail).setupLoading).toBe(false);
		expect(model({ entry: unrated() }, detail).setupLoading).toBe(false);
	});

	it('draws the detail once it lands, and the week copy before that', () => {
		const detail = new SessionDetailStore();
		const card = model({}, detail);
		expect(card.shownTraining?.title).toBe('Tempo run');
		expect(card.setupTraining).toBeNull();
		detail.detail = session({ title: 'Easy run', can_be_exchanged: true });
		expect(card.shownTraining?.title).toBe('Easy run');
		expect(card.setupTraining?.title).toBe('Easy run');
	});

	it('reads the cool-down flags off the setup copy', () => {
		const detail = new SessionDetailStore();
		detail.detail = session({ can_toggle_cooldown: true, has_cooldown: false });
		const dropped = model({}, detail);
		expect(dropped.canToggleCooldown).toBe(true);
		expect(dropped.cooldownRemoved).toBe(true);
		expect(dropped.cooldownNeedsOwnRow).toBe(false);

		// On, but no block can be pointed at: the control gets a row of its own.
		detail.detail = session({ can_toggle_cooldown: true, has_cooldown: true });
		expect(dropped.cooldownRemoved).toBe(false);
		expect(dropped.cooldownIndex).toBe(-1);
		expect(dropped.cooldownNeedsOwnRow).toBe(true);

		// Without `has_cooldown` the flag cannot say which way the control reads.
		detail.detail = session({ can_toggle_cooldown: true });
		expect(dropped.canToggleCooldown).toBe(false);
	});

	describe('metricRows', () => {
		it('fills the plan column only, before the run', () => {
			const rows = model({}).metricRows;
			expect(rows.map((r) => r.key)).toEqual([
				'distance',
				'core',
				'time',
				'heartrate',
				'elevation'
			]);
			expect(rows.find((r) => r.key === 'distance')).toMatchObject({
				plan: '9 km',
				actual: null
			});
			expect(rows.find((r) => r.key === 'time')).toMatchObject({ plan: '00:45:00', actual: null });
		});

		it('adds what was run, and the rating, once there is an entry', () => {
			const rows = model({ selectedDate: '2026-08-20', entry: rated() }).metricRows;
			expect(rows.find((r) => r.key === 'distance')).toMatchObject({
				plan: '9 km',
				actual: '9.1 km'
			});
			expect(rows.find((r) => r.key === 'heartrate')?.actual).toBe(151);
			expect(rows.find((r) => r.key === 'elevation')?.actual).toBe('-');
			expect(rows.find((r) => r.key === 'rpe')).toMatchObject({ plan: '-', actual: 6 });
		});

		it('leaves the plan column empty for an unplanned activity', () => {
			const rows = model({
				training: null as ScheduledTraining | null,
				entry: rated(),
				selectedDate: '2026-08-20'
			}).metricRows;
			expect(rows.every((r) => r.plan === null)).toBe(true);
			expect(rows.find((r) => r.key === 'distance')?.actual).toBe('9.1 km');
		});
	});
});
