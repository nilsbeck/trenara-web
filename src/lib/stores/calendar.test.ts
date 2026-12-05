import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createCalendarStore, MonthNotSavedError } from './calendar.svelte';
import type { Schedule, ScheduledTraining } from '#lib/server/trenara/types.js';

// ── Mock fetch (used by loadMonthData) ────────────────────────
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

// ── Helpers ───────────────────────────────────────────────────
function makeSchedule(overrides: Partial<Schedule> = {}): Schedule {
	return {
		id: 1,
		start_day: 0,
		start_day_long: '2025-03-03',
		training_week: 10,
		type: 'ultimate',
		trainings: [],
		strength_trainings: [],
		entries: [],
		...overrides
	};
}

// ─────────────────────────────────────────────────────────────
// selectedDateString
// ─────────────────────────────────────────────────────────────
describe('selectedDateString', () => {
	it('is null when no date is selected', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		expect(store.selectedDateString).toBeNull();
	});

	it('formats selected date as YYYY-MM-DD', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSelectedDate({ year: 2025, month: 2, day: 5 }); // month is 0-based
		expect(store.selectedDateString).toBe('2025-03-05');
	});

	it('pads single-digit month and day', () => {
		const store = createCalendarStore(new Date('2025-01-01'));
		store.setSelectedDate({ year: 2025, month: 0, day: 7 });
		expect(store.selectedDateString).toBe('2025-01-07');
	});

	it('resets to null when setSelectedDate(null) is called', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		store.setSelectedDate(null);
		expect(store.selectedDateString).toBeNull();
	});
});

// ─────────────────────────────────────────────────────────────
// filteredTrainings
// ─────────────────────────────────────────────────────────────
describe('filteredTrainings', () => {
	it('is empty when no schedule is set', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.filteredTrainings).toHaveLength(0);
	});

	it('returns matching training for selected date', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(
			makeSchedule({
				trainings: [
					{
						id: 1,
						day_long: '2025-03-05',
						day: 20250305,
						title: 'Easy run',
						type: 'run',
						training: {
							blocks: [],
							total_time: '45:00',
							total_time_in_sec: 2700,
							core_time: '30:00',
							core_time_in_sec: 1800,
							core_time_value: 30,
							core_time_unit: 'min',
							total_time_value: 45,
							total_time_unit: 'min',
							total_distance: '8km',
							total_distance_value: 8,
							total_distance_unit: 'km',
							total_distance_unit_text: 'km',
							core_distance: '6km',
							core_distance_value: 6,
							core_distance_unit: 'km',
							core_distance_unit_text: 'km'
						},
						can_be_edited: true,
						description: '',
						show_description_from: 0,
						nutritional_advice: '',
						icon_url: '',
						hex_training: '#60a5fa',
						hex_completed: null,
						last_garmin_sync: '',
						training_condition: {
							id: 1,
							height_difference: '0',
							surface: 'road',
							updated_at: 0,
							height: null,
							height_value: null,
							height_unit: null,
							height_unit_text: null
						}
					}
				]
			})
		);
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.filteredTrainings).toHaveLength(1);
		expect(store.filteredTrainings[0].title).toBe('Easy run');
	});

	it('does not return trainings for a different date', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(
			makeSchedule({
				trainings: [
					{
						id: 1,
						day_long: '2025-03-06',
						day: 20250306,
						title: 'Tomorrow run',
						type: 'run',
						training: {
							blocks: [],
							total_time: '45:00',
							total_time_in_sec: 2700,
							core_time: '30:00',
							core_time_in_sec: 1800,
							core_time_value: 30,
							core_time_unit: 'min',
							total_time_value: 45,
							total_time_unit: 'min',
							total_distance: '8km',
							total_distance_value: 8,
							total_distance_unit: 'km',
							total_distance_unit_text: 'km',
							core_distance: '6km',
							core_distance_value: 6,
							core_distance_unit: 'km',
							core_distance_unit_text: 'km'
						},
						can_be_edited: true,
						description: '',
						show_description_from: 0,
						nutritional_advice: '',
						icon_url: '',
						hex_training: '#60a5fa',
						hex_completed: null,
						last_garmin_sync: '',
						training_condition: {
							id: 1,
							height_difference: '0',
							surface: 'road',
							updated_at: 0,
							height: null,
							height_value: null,
							height_unit: null,
							height_unit_text: null
						}
					}
				]
			})
		);
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.filteredTrainings).toHaveLength(0);
	});
});

// ─────────────────────────────────────────────────────────────
// getTrainingStatusForDate
// ─────────────────────────────────────────────────────────────
describe('getTrainingStatusForDate', () => {
	it('returns "none" when no schedule is set (statusIndex is null)', () => {
		// No setSchedule call — schedule remains null → statusIndex is null
		const store = createCalendarStore(new Date('2025-03-05'));
		expect(store.getTrainingStatusForDate({ type: 'run', day: 5 })).toBe('none');
	});

	it('returns "none" when schedule is empty', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(makeSchedule());
		expect(store.getTrainingStatusForDate({ type: 'run', day: 5 })).toBe('none');
	});

	it('returns "scheduled" for a future run training', () => {
		// Use a date far in the future so it is definitely "future"
		const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // +7 days
		const yyyy = futureDate.getFullYear();
		const mm = String(futureDate.getMonth() + 1).padStart(2, '0');
		const dd = String(futureDate.getDate()).padStart(2, '0');
		const dateStr = `${yyyy}-${mm}-${dd}`;

		const store = createCalendarStore(futureDate);
		store.setSchedule(
			makeSchedule({
				trainings: [
					{
						id: 99,
						day_long: dateStr,
						day: Number(dateStr.replace(/-/g, '')),
						title: 'Future run',
						type: 'run',
						training: {
							blocks: [],
							total_time: '45:00',
							total_time_in_sec: 2700,
							core_time: '30:00',
							core_time_in_sec: 1800,
							core_time_value: 30,
							core_time_unit: 'min',
							total_time_value: 45,
							total_time_unit: 'min',
							total_distance: '8km',
							total_distance_value: 8,
							total_distance_unit: 'km',
							total_distance_unit_text: 'km',
							core_distance: '6km',
							core_distance_value: 6,
							core_distance_unit: 'km',
							core_distance_unit_text: 'km'
						},
						can_be_edited: true,
						description: '',
						show_description_from: 0,
						nutritional_advice: '',
						icon_url: '',
						hex_training: '#60a5fa',
						hex_completed: null,
						last_garmin_sync: '',
						training_condition: {
							id: 1,
							height_difference: '0',
							surface: 'road',
							updated_at: 0,
							height: null,
							height_value: null,
							height_unit: null,
							height_unit_text: null
						}
					}
				]
			})
		);
		expect(store.getTrainingStatusForDate({ type: 'run', day: futureDate.getDate() })).toBe(
			'scheduled'
		);
	});

	it('returns "completed" when a run entry exists for the date', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		// Use a clearly past date so "missed" logic doesn't interfere with "completed"
		store.setSchedule(
			makeSchedule({
				entries: [
					{
						id: 10,
						name: 'Morning run',
						start_time: '2025-01-10T08:00:00.000Z',
						type: 'run',
						icon: '',
						total_altitude: null,
						avg_heartbeat: null,
						rpe: null,
						comment: null,
						strava: false,
						strava_url: null,
						garmin: false,
						polar: false,
						trenara: true,
						distance: '10km',
						distance_value: 10,
						distance_unit: 'km',
						distance_unit_text: 'km',
						time: '45:00',
						time_in_sec: 2700,
						time_value: 45,
						time_unit: 'min',
						pace: '4:30 min/km',
						pace_value: 4.5,
						pace_unit: 'min/km',
						gps_media: [],
						notification: null,
						laps: [],
						allow_shoe: true,
						ask_feedback: false,
						cross_type: null,
						cross_percentage: null,
						cross_percentage_min: null,
						cross_percentage_max: null,
						splits: []
					}
				]
			})
		);
		// The store uses currentDate to build the calendarDate string, so we need
		// the currentDate month to match the entry date (January 2025 → month index 0)
		// We re-create with Jan 2025 as the current view month.
		const store2 = createCalendarStore(new Date('2025-01-10'));
		store2.setSchedule(
			makeSchedule({
				// The session the run is paired with: without one the day reads
				// 'unplanned' rather than 'completed'.
				trainings: [{ id: 1, day_long: '2025-01-10', cross_type: null } as ScheduledTraining],
				entries: [
					{
						id: 10,
						name: 'Morning run',
						start_time: '2025-01-10T08:00:00.000Z',
						type: 'run',
						icon: '',
						total_altitude: null,
						avg_heartbeat: null,
						rpe: null,
						comment: null,
						strava: false,
						strava_url: null,
						garmin: false,
						polar: false,
						trenara: true,
						distance: '10km',
						distance_value: 10,
						distance_unit: 'km',
						distance_unit_text: 'km',
						time: '45:00',
						time_in_sec: 2700,
						time_value: 45,
						time_unit: 'min',
						pace: '4:30 min/km',
						pace_value: 4.5,
						pace_unit: 'min/km',
						gps_media: [],
						notification: null,
						laps: [],
						allow_shoe: true,
						ask_feedback: false,
						cross_type: null,
						cross_percentage: null,
						cross_percentage_min: null,
						cross_percentage_max: null,
						splits: []
					}
				]
			})
		);
		expect(store2.getTrainingStatusForDate({ type: 'run', day: 10 })).toBe('completed');
	});

	it('returns "none" for a day with no training or entry', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(makeSchedule({ trainings: [], entries: [] }));
		expect(store.getTrainingStatusForDate({ type: 'run', day: 15 })).toBe('none');
	});
});

// ─────────────────────────────────────────────────────────────
// loadMonthData (integration — mocked fetch)
// ─────────────────────────────────────────────────────────────
describe('loadMonthData', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('sets isLoading=true during fetch then false after', async () => {
		const schedule = makeSchedule();
		mockFetch.mockResolvedValue({
			ok: true,
			json: () => Promise.resolve(schedule)
		});

		const store = createCalendarStore(new Date('2025-03-05'));
		const promise = store.loadMonthData(new Date('2025-03-05'));
		// isLoading becomes true synchronously at start of loadMonthData
		// We don't assert mid-flight because the rune update may be batched;
		// instead we just verify it ends up false.
		await promise;
		expect(store.isLoading).toBe(false);
	});

	it('stores the fetched schedule on success', async () => {
		const schedule = makeSchedule({ id: 99 });
		mockFetch.mockResolvedValue({
			ok: true,
			json: () => Promise.resolve(schedule)
		});

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		expect(store.schedule?.id).toBe(99);
		expect(store.error).toBeNull();
	});

	it('sets error and empty schedule on fetch failure', async () => {
		mockFetch.mockResolvedValue({ ok: false, statusText: 'Internal Server Error' });

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		expect(store.error).toBeInstanceOf(Error);
		expect(store.schedule?.trainings).toHaveLength(0);
		expect(store.isLoading).toBe(false);
	});

	it('sets error when fetch throws (network error)', async () => {
		mockFetch.mockRejectedValue(new Error('Network error'));

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		expect(store.error).toBeInstanceOf(Error);
		expect(store.isLoading).toBe(false);
	});

	it('wraps non-Error throws in a new Error (?: branch)', async () => {
		// Throwing a plain string (not an Error instance) triggers the ternary else branch
		mockFetch.mockRejectedValue('plain string rejection');

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		expect(store.error).toBeInstanceOf(Error);
		expect(store.error?.message).toBe('Failed to load month data');
		expect(store.isLoading).toBe(false);
	});

	it('returns cached schedule on second load of same month (cache hit)', async () => {
		const schedule = makeSchedule({ id: 42 });
		mockFetch.mockResolvedValue({
			ok: true,
			json: () => Promise.resolve(schedule)
		});

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(store.schedule?.id).toBe(42);

		// Second load of the same month — should use cache, not fetch
		await store.loadMonthData(new Date('2025-03-15'));
		expect(mockFetch).toHaveBeenCalledTimes(1); // still 1
		expect(store.schedule?.id).toBe(42);
	});

	it('refresh() busts cache and re-fetches', async () => {
		const schedule1 = makeSchedule({ id: 1 });
		const schedule2 = makeSchedule({ id: 2 });
		mockFetch
			.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(schedule1) })
			.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(schedule2) });

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		expect(store.schedule?.id).toBe(1);

		// refresh should bust cache and fetch fresh data
		await store.navigation.refresh();
		expect(mockFetch).toHaveBeenCalledTimes(2);
		expect(store.schedule?.id).toBe(2);
	});
});

// ─────────────────────────────────────────────────────────────
// filteredStrengthTrainings
// ─────────────────────────────────────────────────────────────
describe('filteredStrengthTrainings', () => {
	function makeStrengthTraining(day: string) {
		return {
			id: 1,
			strength_id: null,
			type_id: 1,
			title: 'Core workout',
			training_type: 'strength',
			description: '',
			icon_url: '',
			day,
			time: '08:00',
			rest_between_sets: 60,
			rest_between_exercises: 90,
			exercises: [],
			accessories: []
		};
	}

	it('is empty when no schedule is set', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.filteredStrengthTrainings).toHaveLength(0);
	});

	it('returns matching strength training for selected date', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(makeSchedule({ strength_trainings: [makeStrengthTraining('2025-03-05')] }));
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.filteredStrengthTrainings).toHaveLength(1);
		expect(store.filteredStrengthTrainings[0].title).toBe('Core workout');
	});

	it('does not return strength training for a different date', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(makeSchedule({ strength_trainings: [makeStrengthTraining('2025-03-06')] }));
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.filteredStrengthTrainings).toHaveLength(0);
	});
});

// ─────────────────────────────────────────────────────────────
// selectedEntry / selectedActivities
// ─────────────────────────────────────────────────────────────
describe('selectedEntry / selectedActivities', () => {
	function makeEntry(type: string, startTime: string, id = 10, crossType: string | null = null) {
		return {
			id,
			name: 'Run',
			start_time: startTime,
			type,
			icon: '',
			total_altitude: null,
			avg_heartbeat: null,
			rpe: null,
			comment: null,
			strava: false,
			strava_url: null,
			garmin: false,
			polar: false,
			trenara: true,
			distance: '10km',
			distance_value: 10,
			distance_unit: 'km',
			distance_unit_text: 'km',
			time: '45:00',
			time_in_sec: 2700,
			time_value: 45,
			time_unit: 'min',
			pace: '4:30 min/km',
			pace_value: 4.5,
			pace_unit: 'min/km',
			gps_media: [],
			notification: null,
			laps: [],
			allow_shoe: true,
			ask_feedback: false,
			cross_type: crossType,
			cross_percentage: null,
			cross_percentage_min: null,
			cross_percentage_max: null,
			splits: []
		};
	}

	function makeTraining(id: number, day: string, crossType: string | null = null) {
		return {
			id,
			day_long: day,
			title: 'Session',
			cross_type: crossType
		} as unknown as ScheduledTraining;
	}

	function select(schedule: Schedule) {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(schedule);
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		return store;
	}

	it("pairs the day's run with its run session", () => {
		const store = select(
			makeSchedule({
				trainings: [makeTraining(1, '2025-03-05')],
				entries: [makeEntry('run', '2025-03-05T08:00:00.000Z')]
			})
		);
		expect(store.selectedEntry?.id).toBe(10);
		expect(store.selectedActivities).toEqual([]);
	});

	// Failed on the old code: the session swapped to a ride looked only for a
	// `run` entry, found none, and the ride was shown nowhere.
	it('pairs a session swapped to a ride with the ride', () => {
		const store = select(
			makeSchedule({
				trainings: [makeTraining(1, '2025-03-05', 'road_bike')],
				entries: [makeEntry('cycling', '2025-03-05T08:00:00.000Z')]
			})
		);
		expect(store.selectedEntry?.id).toBe(10);
		expect(store.selectedActivities).toEqual([]);
	});

	it('lists what no session claimed as activities', () => {
		const store = select(
			makeSchedule({
				trainings: [makeTraining(1, '2025-03-05')],
				entries: [
					makeEntry('run', '2025-03-05T08:00:00.000Z', 10),
					makeEntry('swimming', '2025-03-05T12:00:00.000Z', 11),
					makeEntry('run', '2025-03-05T18:00:00.000Z', 12)
				]
			})
		);
		expect(store.selectedEntry?.id).toBe(10);
		expect(store.selectedActivities.map((e) => e.id)).toEqual([11, 12]);
	});

	// Failed on the old code: the panel always drew the day's first session, so
	// the second — and the run matched to it — could not be reached at all. The
	// run is not "unmatched" (the second session claims it), so it never
	// reached the Activities tab either.
	describe('a day with two sessions', () => {
		function doubleDay() {
			return select(
				makeSchedule({
					trainings: [makeTraining(1, '2025-03-05'), makeTraining(2, '2025-03-05')],
					entries: [
						makeEntry('run', '2025-03-05T07:00:00.000Z', 10),
						makeEntry('run', '2025-03-05T18:00:00.000Z', 11)
					]
				})
			);
		}

		it('opens on the first session and its run', () => {
			const store = doubleDay();
			expect(store.selectedSessionIndex).toBe(0);
			expect(store.selectedTraining?.id).toBe(1);
			expect(store.selectedEntry?.id).toBe(10);
		});

		it('shows the second session and the run matched to it when picked', () => {
			const store = doubleDay();
			store.selectSession(1);
			expect(store.selectedTraining?.id).toBe(2);
			expect(store.selectedEntry?.id).toBe(11);
			expect(store.selectedActivities).toEqual([]);
		});

		it('ignores a session that is not there', () => {
			const store = doubleDay();
			store.selectSession(2);
			store.selectSession(-1);
			expect(store.selectedTraining?.id).toBe(1);
		});

		it('starts the next day on its first session', () => {
			const store = doubleDay();
			store.selectSession(1);
			store.setSelectedDate({ year: 2025, month: 2, day: 6 });
			expect(store.selectedSessionIndex).toBe(0);
		});

		it('falls back to the last session when the one picked is moved away', () => {
			const store = doubleDay();
			store.selectSession(1);
			store.setSchedule(makeSchedule({ trainings: [makeTraining(1, '2025-03-05')] }));
			expect(store.selectedTraining?.id).toBe(1);
		});
	});

	it('does not count a ride as the run that was planned', () => {
		const store = select(
			makeSchedule({
				trainings: [makeTraining(1, '2025-03-05')],
				entries: [makeEntry('cycling', '2025-03-05T08:00:00.000Z')]
			})
		);
		expect(store.selectedEntry).toBeNull();
		expect(store.selectedActivities).toHaveLength(1);
	});

	it('lists a run on a rest day as an activity', () => {
		const store = select(makeSchedule({ entries: [makeEntry('run', '2025-03-05T08:00:00.000Z')] }));
		expect(store.selectedEntry).toBeNull();
		expect(store.selectedActivities).toHaveLength(1);
	});

	it('excludes entries from other dates', () => {
		const store = select(
			makeSchedule({
				trainings: [makeTraining(1, '2025-03-05')],
				entries: [makeEntry('run', '2025-03-06T08:00:00.000Z')]
			})
		);
		expect(store.selectedEntry).toBeNull();
		expect(store.selectedActivities).toHaveLength(0);
	});

	it("marks a swapped session's day completed once the ride synced", () => {
		const store = select(
			makeSchedule({
				trainings: [makeTraining(1, '2025-03-04', 'road_bike')],
				entries: [makeEntry('road_bike', '2025-03-04T08:00:00.000Z')]
			})
		);
		expect(store.getTrainingStatusForDay({ year: 2025, month: 2, day: 4 }, 'run')).toBe(
			'completed'
		);
	});

	it('keeps a planned run missed when only a ride was recorded', () => {
		const store = select(
			makeSchedule({
				trainings: [makeTraining(1, '2025-03-04')],
				entries: [makeEntry('cycling', '2025-03-04T08:00:00.000Z')]
			})
		);
		expect(store.getTrainingStatusForDay({ year: 2025, month: 2, day: 4 }, 'run')).toBe('missed');
	});

	// Failed on the previous commit, which drew this day green — as if a plan
	// had been kept on a day that had none.
	it('marks a rest day with a recorded activity unplanned, not completed', () => {
		const store = select(
			makeSchedule({ entries: [makeEntry('swimming', '2025-03-04T08:00:00.000Z')] })
		);
		expect(store.getTrainingStatusForDay({ year: 2025, month: 2, day: 4 }, 'run')).toBe(
			'unplanned'
		);
	});

	it('keeps a missed session missed when an unplanned activity sits beside it', () => {
		const store = select(
			makeSchedule({
				trainings: [makeTraining(1, '2025-03-04')],
				entries: [makeEntry('swimming', '2025-03-04T08:00:00.000Z')]
			})
		);
		expect(store.getTrainingStatusForDay({ year: 2025, month: 2, day: 4 }, 'run')).toBe('missed');
	});

	it('marks strength with no strength session planned unplanned, and leaves the run dot off', () => {
		const store = select(
			makeSchedule({ entries: [makeEntry('strength', '2025-03-04T08:00:00.000Z')] })
		);
		expect(store.getTrainingStatusForDay({ year: 2025, month: 2, day: 4 }, 'run')).toBe('none');
		expect(store.getTrainingStatusForDay({ year: 2025, month: 2, day: 4 }, 'strength')).toBe(
			'unplanned'
		);
	});

	it('marks strength done when a strength session was planned that day', () => {
		const store = select(
			makeSchedule({
				strength_trainings: [
					{ id: 3, day: '2025-03-04' } as unknown as Schedule['strength_trainings'][number]
				],
				entries: [makeEntry('strength', '2025-03-04T08:00:00.000Z')]
			})
		);
		expect(store.getTrainingStatusForDay({ year: 2025, month: 2, day: 4 }, 'strength')).toBe(
			'completed'
		);
	});
});

// ─────────────────────────────────────────────────────────────
// getTrainingStatusForDate — strength + missed
// ─────────────────────────────────────────────────────────────
describe('getTrainingStatusForDate — strength and missed', () => {
	function makeStrengthTraining(day: string) {
		return {
			id: 1,
			strength_id: null,
			type_id: 1,
			title: 'Core',
			training_type: 'strength',
			description: '',
			icon_url: '',
			day,
			time: '08:00',
			rest_between_sets: 60,
			rest_between_exercises: 90,
			exercises: [],
			accessories: []
		};
	}

	it('returns "scheduled" for a future strength training', () => {
		const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
		const yyyy = futureDate.getFullYear();
		const mm = String(futureDate.getMonth() + 1).padStart(2, '0');
		const dd = String(futureDate.getDate()).padStart(2, '0');
		const dateStr = `${yyyy}-${mm}-${dd}`;

		const store = createCalendarStore(futureDate);
		store.setSchedule(makeSchedule({ strength_trainings: [makeStrengthTraining(dateStr)] }));
		expect(store.getTrainingStatusForDate({ type: 'strength', day: futureDate.getDate() })).toBe(
			'scheduled'
		);
	});

	it('returns "completed" when a strength entry exists', () => {
		const store = createCalendarStore(new Date('2025-01-10'));
		store.setSchedule(
			makeSchedule({
				// Planned that day, so the entry completes it rather than being unplanned.
				strength_trainings: [
					{ id: 1, day: '2025-01-10' } as unknown as Schedule['strength_trainings'][number]
				],
				entries: [
					{
						id: 20,
						name: 'Strength',
						start_time: '2025-01-10T08:00:00.000Z',
						type: 'strength',
						icon: '',
						total_altitude: null,
						avg_heartbeat: null,
						rpe: null,
						comment: null,
						strava: false,
						strava_url: null,
						garmin: false,
						polar: false,
						trenara: true,
						distance: '0km',
						distance_value: 0,
						distance_unit: 'km',
						distance_unit_text: 'km',
						time: '30:00',
						time_in_sec: 1800,
						time_value: 30,
						time_unit: 'min',
						pace: '-',
						pace_value: 0,
						pace_unit: 'min/km',
						gps_media: [],
						notification: null,
						laps: [],
						allow_shoe: true,
						ask_feedback: false,
						cross_type: null,
						cross_percentage: null,
						cross_percentage_min: null,
						cross_percentage_max: null,
						splits: []
					}
				]
			})
		);
		expect(store.getTrainingStatusForDate({ type: 'strength', day: 10 })).toBe('completed');
	});

	it('returns "missed" for a past scheduled run with no entry', () => {
		// Use January 2025 (clearly in the past) as both the store view month and training date
		const store = createCalendarStore(new Date('2025-01-15'));
		store.setSchedule(
			makeSchedule({
				trainings: [
					{
						id: 5,
						day_long: '2025-01-05',
						day: 20250105,
						title: 'Past run',
						type: 'run',
						training: {
							blocks: [],
							total_time: '45:00',
							total_time_in_sec: 2700,
							core_time: '30:00',
							core_time_in_sec: 1800,
							core_time_value: 30,
							core_time_unit: 'min',
							total_time_value: 45,
							total_time_unit: 'min',
							total_distance: '8km',
							total_distance_value: 8,
							total_distance_unit: 'km',
							total_distance_unit_text: 'km',
							core_distance: '6km',
							core_distance_value: 6,
							core_distance_unit: 'km',
							core_distance_unit_text: 'km'
						},
						can_be_edited: false,
						description: '',
						show_description_from: 0,
						nutritional_advice: '',
						icon_url: '',
						hex_training: '#60a5fa',
						hex_completed: null,
						last_garmin_sync: '',
						training_condition: {
							id: 1,
							height_difference: '0',
							surface: 'road',
							updated_at: 0,
							height: null,
							height_value: null,
							height_unit: null,
							height_unit_text: null
						}
					}
				],
				entries: []
			})
		);
		expect(store.getTrainingStatusForDate({ type: 'run', day: 5 })).toBe('missed');
	});

	it('returns "missed" for a past scheduled strength with no entry', () => {
		const store = createCalendarStore(new Date('2025-01-15'));
		store.setSchedule(
			makeSchedule({ strength_trainings: [makeStrengthTraining('2025-01-05')], entries: [] })
		);
		expect(store.getTrainingStatusForDate({ type: 'strength', day: 5 })).toBe('missed');
	});
});

// ─────────────────────────────────────────────────────────────
// hasTrainingEntriesForDate
// ─────────────────────────────────────────────────────────────
describe('hasTrainingEntriesForDate', () => {
	it('returns false when no training exists for the day', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(makeSchedule());
		expect(store.hasTrainingEntriesForDate({ type: 'run', day: 10 })).toBe(false);
	});

	it('returns true when a training is scheduled for the day', () => {
		const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
		const yyyy = futureDate.getFullYear();
		const mm = String(futureDate.getMonth() + 1).padStart(2, '0');
		const dd = String(futureDate.getDate()).padStart(2, '0');
		const dateStr = `${yyyy}-${mm}-${dd}`;

		const store = createCalendarStore(futureDate);
		store.setSchedule(
			makeSchedule({
				trainings: [
					{
						id: 1,
						day_long: dateStr,
						day: Number(dateStr.replace(/-/g, '')),
						title: 'Run',
						type: 'run',
						training: {
							blocks: [],
							total_time: '45:00',
							total_time_in_sec: 2700,
							core_time: '30:00',
							core_time_in_sec: 1800,
							core_time_value: 30,
							core_time_unit: 'min',
							total_time_value: 45,
							total_time_unit: 'min',
							total_distance: '8km',
							total_distance_value: 8,
							total_distance_unit: 'km',
							total_distance_unit_text: 'km',
							core_distance: '6km',
							core_distance_value: 6,
							core_distance_unit: 'km',
							core_distance_unit_text: 'km'
						},
						can_be_edited: true,
						description: '',
						show_description_from: 0,
						nutritional_advice: '',
						icon_url: '',
						hex_training: '#60a5fa',
						hex_completed: null,
						last_garmin_sync: '',
						training_condition: {
							id: 1,
							height_difference: '0',
							surface: 'road',
							updated_at: 0,
							height: null,
							height_value: null,
							height_unit: null,
							height_unit_text: null
						}
					}
				]
			})
		);
		expect(store.hasTrainingEntriesForDate({ type: 'run', day: futureDate.getDate() })).toBe(true);
	});
});

// ─────────────────────────────────────────────────────────────
// selectedStrengthEntries
// ─────────────────────────────────────────────────────────────
describe('selectedStrengthEntries', () => {
	function makeEntry(type: string, startTime: string) {
		return {
			id: 30,
			name: 'Workout',
			start_time: startTime,
			type,
			icon: '',
			total_altitude: null,
			avg_heartbeat: null,
			rpe: null,
			comment: null,
			strava: false,
			strava_url: null,
			garmin: false,
			polar: false,
			trenara: true,
			distance: '0km',
			distance_value: 0,
			distance_unit: 'km',
			distance_unit_text: 'km',
			time: '30:00',
			time_in_sec: 1800,
			time_value: 30,
			time_unit: 'min',
			pace: '-',
			pace_value: 0,
			pace_unit: 'min/km',
			gps_media: [],
			notification: null,
			laps: [],
			allow_shoe: true,
			ask_feedback: false,
			cross_type: null,
			cross_percentage: null,
			cross_percentage_min: null,
			cross_percentage_max: null,
			splits: []
		};
	}

	it('returns strength entries for the selected date', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(
			makeSchedule({ entries: [makeEntry('strength', '2025-03-05T08:00:00.000Z')] })
		);
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.selectedStrengthEntries).toHaveLength(1);
	});

	it('excludes run entries from selectedStrengthEntries', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(makeSchedule({ entries: [makeEntry('run', '2025-03-05T08:00:00.000Z')] }));
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.selectedStrengthEntries).toHaveLength(0);
	});

	it('returns empty array when no date is selected', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(
			makeSchedule({ entries: [makeEntry('strength', '2025-03-05T08:00:00.000Z')] })
		);
		// No setSelectedDate call — selectedDate is null
		expect(store.selectedStrengthEntries).toHaveLength(0);
	});
});

// ─────────────────────────────────────────────────────────────
// selectedEntry / selectedStrengthEntries — no schedule
// ─────────────────────────────────────────────────────────────
describe('selectedEntry / selectedStrengthEntries — no schedule set', () => {
	it('selectedEntry and selectedActivities are empty when schedule is null (??[] branch)', () => {
		// No setSchedule call — schedule is null, triggers ?? []
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.selectedEntry).toBeNull();
		expect(store.selectedActivities).toEqual([]);
	});

	it('selectedStrengthEntries returns [] when schedule is null (??[] branch)', () => {
		// No setSchedule call — schedule is null, triggers ?? []
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSelectedDate({ year: 2025, month: 2, day: 5 });
		expect(store.selectedStrengthEntries).toEqual([]);
	});
});

// ─────────────────────────────────────────────────────────────
// selectedActivities — no date selected
// ─────────────────────────────────────────────────────────────
describe('selectedActivities — no date selected', () => {
	it('returns empty array when no date is selected', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(
			makeSchedule({
				entries: [
					{
						id: 5,
						name: 'Morning run',
						start_time: '2025-03-05T08:00:00.000Z',
						type: 'run',
						icon: '',
						total_altitude: null,
						avg_heartbeat: null,
						rpe: null,
						comment: null,
						strava: false,
						strava_url: null,
						garmin: false,
						polar: false,
						trenara: true,
						distance: '10km',
						distance_value: 10,
						distance_unit: 'km',
						distance_unit_text: 'km',
						time: '45:00',
						time_in_sec: 2700,
						time_value: 45,
						time_unit: 'min',
						pace: '4:30 min/km',
						pace_value: 4.5,
						pace_unit: 'min/km',
						gps_media: [],
						notification: null,
						laps: [],
						allow_shoe: true,
						ask_feedback: false,
						cross_type: null,
						cross_percentage: null,
						cross_percentage_min: null,
						cross_percentage_max: null,
						splits: []
					}
				]
			})
		);
		// No setSelectedDate call — selectedDateString is null → filter returns false for all entries
		expect(store.selectedActivities).toHaveLength(0);
	});
});

// ─────────────────────────────────────────────────────────────
// getTrainingStatusForDate — 'none' from non-empty schedule
// ─────────────────────────────────────────────────────────────
describe('getTrainingStatusForDate — none with non-empty schedule', () => {
	function makeRunTraining(dayLong: string) {
		return {
			id: 1,
			day_long: dayLong,
			day: Number(dayLong.replace(/-/g, '')),
			title: 'Run',
			type: 'run',
			training: {
				blocks: [],
				total_time: '45:00',
				total_time_in_sec: 2700,
				core_time: '30:00',
				core_time_in_sec: 1800,
				core_time_value: 30,
				core_time_unit: 'min',
				total_time_value: 45,
				total_time_unit: 'min',
				total_distance: '8km',
				total_distance_value: 8,
				total_distance_unit: 'km',
				total_distance_unit_text: 'km',
				core_distance: '6km',
				core_distance_value: 6,
				core_distance_unit: 'km',
				core_distance_unit_text: 'km'
			},
			can_be_edited: true,
			description: '',
			show_description_from: 0,
			nutritional_advice: '',
			icon_url: '',
			hex_training: '#60a5fa',
			hex_completed: null,
			last_garmin_sync: '',
			training_condition: {
				id: 1,
				height_difference: '0',
				surface: 'road',
				updated_at: 0,
				height: null,
				height_value: null,
				height_unit: null,
				height_unit_text: null
			}
		};
	}

	function makeStrengthTraining(day: string) {
		return {
			id: 2,
			strength_id: null,
			type_id: 1,
			title: 'Core',
			training_type: 'strength',
			description: '',
			icon_url: '',
			day,
			time: '08:00',
			rest_between_sets: 60,
			rest_between_exercises: 90,
			exercises: [],
			accessories: []
		};
	}

	it('returns "none" for run type when schedule has trainings but not on requested day', () => {
		// Schedule has a run on day 10, but we query day 20
		const store = createCalendarStore(new Date('2025-03-15'));
		store.setSchedule(makeSchedule({ trainings: [makeRunTraining('2025-03-10')], entries: [] }));
		expect(store.getTrainingStatusForDate({ type: 'run', day: 20 })).toBe('none');
	});

	it('returns "none" for strength type when schedule has strength trainings but not on requested day', () => {
		// Schedule has strength on day 10, but we query day 20
		const store = createCalendarStore(new Date('2025-03-15'));
		store.setSchedule(
			makeSchedule({
				strength_trainings: [makeStrengthTraining('2025-03-10')],
				entries: []
			})
		);
		expect(store.getTrainingStatusForDate({ type: 'strength', day: 20 })).toBe('none');
	});
});

// ─────────────────────────────────────────────────────────────
// monthData (derived grid structure)
// ─────────────────────────────────────────────────────────────
describe('monthData', () => {
	it('daysInMonthWithOffset has at least 28 elements', () => {
		const store = createCalendarStore(new Date('2025-02-01'));
		expect(store.monthData.daysInMonthWithOffset.length).toBeGreaterThanOrEqual(28);
	});

	it('offsetAtStart is between 0 and 6', () => {
		const store = createCalendarStore(new Date('2025-03-01'));
		expect(store.monthData.offsetAtStart).toBeGreaterThanOrEqual(0);
		expect(store.monthData.offsetAtStart).toBeLessThanOrEqual(6);
	});

	it('offsetAtEnd is between 0 and 6', () => {
		const store = createCalendarStore(new Date('2025-03-01'));
		expect(store.monthData.offsetAtEnd).toBeGreaterThanOrEqual(0);
		expect(store.monthData.offsetAtEnd).toBeLessThanOrEqual(6);
	});

	it('handles a month starting on Sunday (June 2025) — adds extra week offset', () => {
		// June 1, 2025 is a Sunday — triggers the isSunday branch (line 72)
		const store = createCalendarStore(new Date('2025-06-01'));
		const { firstDayOfMonth, daysInMonthWithOffset, offsetAtStart } = store.monthData;
		expect(firstDayOfMonth).toBe(0); // 0 = Sunday
		expect(offsetAtStart).toBe(6); // Sunday maps to offset 6 (Mon-based grid)
		// 30 days + Sunday offset (6 leading + 7 extra) = at least 36 cells
		expect(daysInMonthWithOffset.length).toBeGreaterThanOrEqual(36);
	});
});

// ─────────────────────────────────────────────────────────────
// Navigation: goToPreviousMonth / goToNextMonth / goToToday
// ─────────────────────────────────────────────────────────────
describe('navigation', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockFetch.mockResolvedValue({
			ok: true,
			json: () => Promise.resolve(makeSchedule())
		});
	});

	it('goToPreviousMonth decrements the month', async () => {
		const store = createCalendarStore(new Date('2025-03-15'));
		await store.navigation.goToPreviousMonth();
		expect(store.currentDate.getMonth()).toBe(1); // February
		expect(store.currentDate.getFullYear()).toBe(2025);
	});

	it('goToPreviousMonth wraps December → previous year', async () => {
		const store = createCalendarStore(new Date('2025-01-15'));
		await store.navigation.goToPreviousMonth();
		expect(store.currentDate.getMonth()).toBe(11); // December
		expect(store.currentDate.getFullYear()).toBe(2024);
	});

	it('goToNextMonth increments the month', async () => {
		const store = createCalendarStore(new Date('2025-03-15'));
		await store.navigation.goToNextMonth();
		expect(store.currentDate.getMonth()).toBe(3); // April
		expect(store.currentDate.getFullYear()).toBe(2025);
	});

	it('goToNextMonth wraps December → next year', async () => {
		const store = createCalendarStore(new Date('2025-12-15'));
		await store.navigation.goToNextMonth();
		expect(store.currentDate.getMonth()).toBe(0); // January
		expect(store.currentDate.getFullYear()).toBe(2026);
	});

	it('goToPreviousMonth clears selectedDate', async () => {
		const store = createCalendarStore(new Date('2025-03-15'));
		store.setSelectedDate({ year: 2025, month: 2, day: 10 });
		await store.navigation.goToPreviousMonth();
		expect(store.selectedDate).toBeNull();
	});

	it('goToToday sets selectedDate to today and loads the current month', async () => {
		const store = createCalendarStore(new Date('2025-01-01'));
		await store.navigation.goToToday();
		const today = new Date();
		expect(store.selectedDate?.year).toBe(today.getFullYear());
		expect(store.selectedDate?.month).toBe(today.getMonth());
		expect(store.selectedDate?.day).toBe(today.getDate());
		expect(store.currentDate.getMonth()).toBe(today.getMonth());
	});

	it('records which way each step went, for the grid to animate from', async () => {
		const store = createCalendarStore(new Date('2025-03-15'));
		expect(store.navigationDirection).toBe(0);

		await store.navigation.goToNextMonth();
		expect(store.navigationDirection).toBe(1);

		await store.navigation.goToPreviousMonth();
		expect(store.navigationDirection).toBe(-1);
	});

	it('records the direction of a step through the folded weeks too', async () => {
		const store = createCalendarStore(new Date('2025-03-15'));
		await store.setViewMode('week');

		await store.navigation.goToNextWeek();
		expect(store.navigationDirection).toBe(1);

		await store.navigation.goToPreviousWeek();
		expect(store.navigationDirection).toBe(-1);
	});

	it('calls folding the month neither forward nor back', async () => {
		const store = createCalendarStore(new Date('2025-03-15'));
		await store.navigation.goToNextMonth();
		expect(store.navigationDirection).toBe(1);

		await store.setViewMode('week');
		expect(store.navigationDirection).toBe(0);
	});

	it('works out the direction of a jump to today from where the grid is sitting', async () => {
		const past = createCalendarStore(new Date('2020-03-15'));
		await past.navigation.goToToday();
		expect(past.navigationDirection).toBe(1);

		const future = createCalendarStore(new Date('2099-03-15'));
		await future.navigation.goToToday();
		expect(future.navigationDirection).toBe(-1);

		const now = createCalendarStore(new Date());
		await now.navigation.goToToday();
		expect(now.navigationDirection).toBe(0);
	});

	it('refresh re-fetches without changing currentDate', async () => {
		const store = createCalendarStore(new Date('2025-03-15'));
		const monthBefore = store.currentDate.getMonth();
		await store.navigation.refresh();
		expect(store.currentDate.getMonth()).toBe(monthBefore);
		expect(mockFetch).toHaveBeenCalled();
	});
});

describe('replaceTraining', () => {
	function training(overrides: Record<string, unknown> = {}) {
		return {
			id: 42,
			day: 0,
			day_long: '2025-03-05',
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
				total_time_in_sec: 4068,
				core_time_in_sec: 3285,
				core_time: '54:45',
				core_time_value: 3285,
				core_time_unit: 'sec',
				total_time: '01:07:48',
				total_time_value: 4068,
				total_time_unit: 'sec',
				total_distance: '12km',
				total_distance_value: 12,
				total_distance_unit: 'km'
			},
			...overrides
		} as unknown as Schedule['trainings'][number];
	}

	beforeEach(() => {
		mockFetch.mockReset();
	});

	it('swaps in the newer copy the server handed back', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ trainings: [training()] })
		});
		await store.loadMonthData(new Date('2025-03-05'));

		// A session mutation returns the whole training, so the week is updated
		// rather than refetched.
		store.replaceTraining(training({ title: 'Easy run', hex_training: '#009E73' }));

		expect(store.schedule?.trainings[0].title).toBe('Easy run');
		expect(store.schedule?.trainings[0].hex_training).toBe('#009E73');
	});

	it('survives leaving the month and coming back', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ trainings: [training()] })
		});
		await store.loadMonthData(new Date('2025-03-05'));
		store.replaceTraining(training({ title: 'Easy run' }));

		// The month cache holds the very object the store serves, so without
		// updating it too, coming back would resurrect the stale copy.
		mockFetch.mockResolvedValue({ ok: true, json: async () => makeSchedule() });
		await store.loadMonthData(new Date('2025-04-05'));
		await store.loadMonthData(new Date('2025-03-05'));

		expect(store.schedule?.trainings[0].title).toBe('Easy run');
	});

	it('leaves every other training alone', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () =>
				makeSchedule({ trainings: [training(), training({ id: 43, title: 'LSD' })] })
		});
		await store.loadMonthData(new Date('2025-03-05'));

		store.replaceTraining(training({ title: 'Easy run' }));

		expect(store.schedule?.trainings.map((t) => t.title)).toEqual(['Easy run', 'LSD']);
	});

	it('ignores a training the week does not hold', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ trainings: [training()] })
		});
		await store.loadMonthData(new Date('2025-03-05'));

		// The runner moved months while a change was in flight.
		store.replaceTraining(training({ id: 999, title: 'Somewhere else' }));

		expect(store.schedule?.trainings).toHaveLength(1);
		expect(store.schedule?.trainings[0].title).toBe('Tempo run');
	});

	it('lands in the month next door too, when the week spans both', async () => {
		// Monday 31 March: its week runs into April, so both months hold it.
		const store = createCalendarStore(new Date('2025-03-31T12:00:00'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ trainings: [training({ day_long: '2025-03-31' })] })
		});
		await store.loadMonthData(new Date('2025-04-01T12:00:00'));
		await store.loadMonthData(new Date('2025-03-31T12:00:00'));

		store.replaceTraining(training({ day_long: '2025-03-31', title: 'Easy run' }));

		mockFetch.mockReset();
		mockFetch.mockRejectedValue(new Error('served from cache, not fetched'));
		await store.loadMonthData(new Date('2025-04-01T12:00:00'));

		expect(mockFetch).not.toHaveBeenCalled();
		expect(store.schedule?.trainings[0].title).toBe('Easy run');
	});
});

describe('replaceEntry', () => {
	function entry(overrides: Record<string, unknown> = {}) {
		return {
			id: 29626510,
			name: 'Garmin Treadmill running',
			start_time: '2025-03-05T08:00:00.000Z',
			type: 'run',
			rpe: null,
			ask_feedback: true,
			laps: [],
			splits: [],
			gps_media: [],
			notification: null,
			...overrides
		} as unknown as Schedule['entries'][number];
	}

	beforeEach(() => {
		mockFetch.mockReset();
	});

	it('swaps in the rated copy the server handed back', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ entries: [entry()] })
		});
		await store.loadMonthData(new Date('2025-03-05'));

		// Rating answers with the whole entry, so the week is updated rather
		// than refetched — and the prompt is retired by the same answer.
		store.replaceEntry(entry({ rpe: 2, ask_feedback: false }));

		expect(store.schedule?.entries[0].rpe).toBe(2);
		expect(store.schedule?.entries[0].ask_feedback).toBe(false);
	});

	it('survives leaving the month and coming back', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ entries: [entry()] })
		});
		await store.loadMonthData(new Date('2025-03-05'));
		store.replaceEntry(entry({ rpe: 2 }));

		// The month cache holds the very object the store serves; without
		// updating it too, coming back would ask for the rating again.
		mockFetch.mockResolvedValue({ ok: true, json: async () => makeSchedule() });
		await store.loadMonthData(new Date('2025-04-05'));
		await store.loadMonthData(new Date('2025-03-05'));

		expect(store.schedule?.entries[0].rpe).toBe(2);
	});

	it('leaves every other entry alone', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ entries: [entry(), entry({ id: 29626511 })] })
		});
		await store.loadMonthData(new Date('2025-03-05'));

		store.replaceEntry(entry({ rpe: 2 }));

		expect(store.schedule?.entries.map((e) => e.rpe)).toEqual([2, null]);
	});

	it('is not undone by a refresh that was already in flight', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			status: 200,
			statusText: 'OK',
			headers: { get: () => null },
			json: async () => makeSchedule({ entries: [entry()] })
		});
		await store.loadMonthData(new Date('2025-03-05'));

		// A background refresh that left before the rating did. Its answer
		// cannot know about the rating, and seating it would put the prompt
		// back on a session the runner has just rated.
		let answer: (value: unknown) => void = () => {};
		mockFetch.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		const refreshing = store.revalidate();

		store.replaceEntry(entry({ rpe: 2, ask_feedback: false }));
		answer({
			ok: true,
			status: 200,
			statusText: 'OK',
			headers: { get: () => null },
			json: async () => makeSchedule({ entries: [entry()] })
		});
		await refreshing;

		expect(store.schedule?.entries[0].rpe).toBe(2);
	});

	it('takes a refresh that was asked for after the rating', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			status: 200,
			statusText: 'OK',
			headers: { get: () => null },
			json: async () => makeSchedule({ entries: [entry()] })
		});
		await store.loadMonthData(new Date('2025-03-05'));
		store.replaceEntry(entry({ rpe: 2 }));

		// The guard is against answers that predate the rating, not against
		// the server: one asked for afterwards knows better than we do.
		mockFetch.mockResolvedValue({
			ok: true,
			status: 200,
			statusText: 'OK',
			headers: { get: () => null },
			json: async () => makeSchedule({ entries: [entry({ rpe: 7 })] })
		});
		await store.revalidate();

		expect(store.schedule?.entries[0].rpe).toBe(7);
	});

	it('ignores an entry the week does not hold', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ entries: [entry()] })
		});
		await store.loadMonthData(new Date('2025-03-05'));

		// The runner paged away while the rating was in flight.
		store.replaceEntry(entry({ id: 999, rpe: 2 }));

		expect(store.schedule?.entries).toHaveLength(1);
		expect(store.schedule?.entries[0].rpe).toBeNull();
	});

	it('lands in the month next door too, when the week spans both', async () => {
		// Monday 31 March: its week runs into April, so both months hold the run.
		const store = createCalendarStore(new Date('2025-03-31T12:00:00'));
		const straddling = entry({ start_time: '2025-03-31T08:00:00.000Z' });
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ entries: [straddling] })
		});
		await store.loadMonthData(new Date('2025-04-01T12:00:00'));
		await store.loadMonthData(new Date('2025-03-31T12:00:00'));

		store.replaceEntry(entry({ start_time: '2025-03-31T08:00:00.000Z', rpe: 2 }));

		// April is served from its cache, not refetched — so a copy left
		// unpatched there would ask for the rating again the moment the runner
		// stepped into it.
		mockFetch.mockReset();
		mockFetch.mockRejectedValue(new Error('served from cache, not fetched'));
		await store.loadMonthData(new Date('2025-04-01T12:00:00'));

		expect(mockFetch).not.toHaveBeenCalled();
		expect(store.schedule?.entries[0].rpe).toBe(2);
	});

	it('lands in the month that holds it when the runner has paged away', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({
			ok: true,
			json: async () => makeSchedule({ entries: [entry()] })
		});
		await store.loadMonthData(new Date('2025-03-05'));
		mockFetch.mockResolvedValue({ ok: true, json: async () => makeSchedule() });
		await store.loadMonthData(new Date('2025-04-05'));

		// Rated from March, answered once the runner was already on April.
		store.replaceEntry(entry({ rpe: 2 }));
		expect(store.schedule?.entries).toHaveLength(0);

		await store.loadMonthData(new Date('2025-03-05'));
		expect(store.schedule?.entries[0].rpe).toBe(2);
	});
});

// ─────────────────────────────────────────────────────────────
// Background revalidation
// ─────────────────────────────────────────────────────────────
describe('revalidate', () => {
	function okResponse(schedule: Schedule, etag: string | null = null) {
		return {
			ok: true,
			status: 200,
			statusText: 'OK',
			headers: { get: (name: string) => (name.toLowerCase() === 'etag' ? etag : null) },
			json: () => Promise.resolve(schedule)
		};
	}

	/** The `from` parameter of the nth request, or null if it asked for everything. */
	function requestedFrom(call: number): string | null {
		return new URL(mockFetch.mock.calls[call][0], 'http://localhost').searchParams.get('from');
	}

	function runOn(id: number, day: string) {
		return { id, day_long: day, title: `Run ${id}` } as unknown as Schedule['trainings'][number];
	}

	function notModified() {
		return {
			ok: false,
			status: 304,
			statusText: 'Not Modified',
			headers: { get: () => null },
			json: () => Promise.reject(new Error('no body'))
		};
	}

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('swaps in a schedule that came back changed', async () => {
		mockFetch
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 1 })))
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 2 })));

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		await store.revalidate();

		expect(store.schedule?.id).toBe(2);
	});

	it('leaves the very same schedule object in place when nothing changed', async () => {
		mockFetch
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 1 })))
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 1 })));

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		const before = store.schedule;

		await store.revalidate();

		// Same object, so nothing downstream rebuilds an index or re-renders.
		expect(store.schedule).toBe(before);
	});

	it('bumps scheduleRevision only when the plan actually moved', async () => {
		mockFetch
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 1 })))
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 1 })))
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 2 })));

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		const initial = store.scheduleRevision;

		await store.revalidate();
		expect(store.scheduleRevision).toBe(initial);

		await store.revalidate();
		expect(store.scheduleRevision).toBe(initial + 1);
	});

	it('never raises the blocking loading flag', async () => {
		mockFetch.mockResolvedValue(okResponse(makeSchedule()));

		const store = createCalendarStore(new Date('2025-03-05'));
		const inFlight = store.revalidate();
		expect(store.isLoading).toBe(false);
		await inFlight;
		expect(store.isLoading).toBe(false);
	});

	it('raises isRevalidating while in flight and drops it afterwards', async () => {
		let release: (value: unknown) => void = () => {};
		mockFetch.mockReturnValueOnce(
			new Promise((resolve) => {
				release = () => resolve(okResponse(makeSchedule()));
			})
		);

		const store = createCalendarStore(new Date('2025-03-05'));
		const inFlight = store.revalidate();
		expect(store.isRevalidating).toBe(true);

		release(null);
		await inFlight;
		expect(store.isRevalidating).toBe(false);
	});

	it('ignores a second call while one is already in flight', async () => {
		mockFetch.mockResolvedValue(okResponse(makeSchedule()));

		const store = createCalendarStore(new Date('2025-03-05'));
		await Promise.all([store.revalidate(), store.revalidate()]);

		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it('sends the stored etag so an unchanged month costs nothing', async () => {
		mockFetch
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 7 }), 'W/"abc"'))
			.mockResolvedValueOnce(notModified());

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		await store.revalidate();

		expect(mockFetch.mock.calls[1][1]).toMatchObject({ headers: { 'If-None-Match': 'W/"abc"' } });
		expect(store.schedule?.id).toBe(7);
	});

	it('asks for the whole month, unconditionally, when the runner presses refresh', async () => {
		mockFetch
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 7 }), 'W/"abc"'))
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 8 }), 'W/"def"'));

		const store = createCalendarStore(new Date(2025, 2, 28));
		await store.loadMonthData(new Date(2025, 2, 28));
		await store.refresh();

		expect(mockFetch.mock.calls[1][1]?.headers).toEqual({});
		expect(requestedFrom(1)).toBeNull();
		expect(store.schedule?.id).toBe(8);
	});

	it('asks only about the weeks that can still change once a month is in hand', async () => {
		mockFetch.mockResolvedValue(okResponse(makeSchedule()));

		const store = createCalendarStore(new Date(2025, 2, 28));
		await store.loadMonthData(new Date(2025, 2, 28));
		// Nothing cached to graft onto yet, so the first ask is for all of it.
		expect(requestedFrom(0)).toBeNull();

		await store.revalidate();
		// A week's grace behind today, so a run synced late still lands.
		expect(requestedFrom(1)).toBe('2025-03-21');
	});

	it('grafts a partial answer onto the month it already holds', async () => {
		const full = makeSchedule({
			trainings: [runOn(1, '2025-03-03'), runOn(2, '2025-03-25')]
		});
		const partial = {
			...makeSchedule({ trainings: [runOn(2, '2025-03-26')] }),
			covered_from: '2025-03-24'
		};

		mockFetch
			.mockResolvedValueOnce(okResponse(full))
			.mockResolvedValueOnce(okResponse(partial as Schedule));

		const store = createCalendarStore(new Date(2025, 2, 28));
		await store.loadMonthData(new Date(2025, 2, 28));
		await store.revalidate();

		// The untouched week survives; the answered week is taken as given.
		expect(store.schedule?.trainings.map((t) => t.day_long)).toEqual(['2025-03-03', '2025-03-26']);
	});

	it('says nothing at all about a month that is wholly in the past', async () => {
		mockFetch.mockResolvedValue(okResponse(makeSchedule()));

		const store = createCalendarStore(new Date(2025, 7, 15));
		await store.loadMonthData(new Date(2025, 2, 15));
		vi.clearAllMocks();

		await store.revalidate();

		expect(mockFetch).not.toHaveBeenCalled();
	});

	it('keeps the plan on screen when the refresh fails', async () => {
		mockFetch
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 5 })))
			.mockRejectedValueOnce(new Error('offline'));

		const store = createCalendarStore(new Date('2025-03-05'));
		await store.loadMonthData(new Date('2025-03-05'));
		await store.revalidate();

		expect(store.schedule?.id).toBe(5);
		expect(store.error).toBeNull();
		expect(store.isRevalidating).toBe(false);
	});

	it('records when the data last came back', async () => {
		mockFetch.mockResolvedValue(okResponse(makeSchedule()));

		const store = createCalendarStore(new Date('2025-03-05'));
		expect(store.lastUpdatedAt).toBeNull();

		await store.loadMonthData(new Date('2025-03-05'));
		expect(store.lastUpdatedAt).toBeTypeOf('number');
	});

	it('fetches the month itself, alongside whatever else the page shows', async () => {
		mockFetch.mockResolvedValue(okResponse(makeSchedule()));
		const refreshPageData = vi.fn().mockResolvedValue(undefined);
		const store = createCalendarStore(new Date(2025, 2, 5), { refreshPageData });

		await store.revalidate();

		expect(refreshPageData).toHaveBeenCalledTimes(1);
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it('fetches a month the runner paged to, which no page load covers', async () => {
		mockFetch.mockResolvedValue(okResponse(makeSchedule()));
		const refreshPageData = vi.fn().mockResolvedValue(undefined);
		const store = createCalendarStore(new Date('2025-03-05'), { refreshPageData });

		await store.navigation.goToNextMonth();
		vi.clearAllMocks();

		await store.revalidate();

		expect(refreshPageData).toHaveBeenCalledTimes(1);
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it('survives a page refresh that throws', async () => {
		const refreshPageData = vi.fn().mockRejectedValue(new Error('load failed'));
		const store = createCalendarStore(new Date('2025-03-05'), { refreshPageData });

		await expect(store.revalidate()).resolves.toBeUndefined();
		expect(store.isRevalidating).toBe(false);
	});
});

// ─────────────────────────────────────────────────────────────
// planChanged — a session moved, deleted or added
// ─────────────────────────────────────────────────────────────
describe('planChanged', () => {
	function okResponse(schedule: Schedule, etag: string | null = null) {
		return {
			ok: true,
			status: 200,
			statusText: 'OK',
			headers: { get: (name: string) => (name.toLowerCase() === 'etag' ? etag : null) },
			json: () => Promise.resolve(schedule)
		};
	}

	/** A response that is handed back only once `release` is called. */
	function pending(schedule: Schedule) {
		let release: () => void = () => {};
		const response = new Promise((resolve) => {
			release = () => resolve(okResponse(schedule));
		});
		return { response, release: () => release() };
	}

	function paramsOf(call: number): URLSearchParams {
		return new URL(mockFetch.mock.calls[call][0], 'http://localhost').searchParams;
	}

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('refreshes the month even though a background check is already in flight', async () => {
		const background = pending(makeSchedule({ id: 1 }));
		mockFetch
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 1 })))
			.mockReturnValueOnce(background.response)
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 2 })));

		const store = createCalendarStore(new Date(2025, 2, 5));
		await store.loadMonthData(new Date(2025, 2, 5));

		const checking = store.revalidate();
		// The change lands while that one is still out. Dropped for arriving
		// second, it would leave the move invisible until a page reload.
		const changed = store.planChanged();

		background.release();
		await Promise.all([checking, changed]);

		expect(store.schedule?.id).toBe(2);
	});

	it('drops an answer that left before the change instead of putting the old plan back', async () => {
		const background = pending(makeSchedule({ id: 2 }));
		const forced = pending(makeSchedule({ id: 3 }));
		mockFetch
			.mockResolvedValueOnce(okResponse(makeSchedule({ id: 1 })))
			.mockReturnValueOnce(background.response)
			.mockReturnValueOnce(forced.response);

		const store = createCalendarStore(new Date(2025, 2, 5));
		await store.loadMonthData(new Date(2025, 2, 5));

		const checking = store.revalidate();
		const changed = store.planChanged();

		background.release();
		await checking;
		// That answer was fetched before the move, so it cannot know about it.
		// Seated, it would take the change straight back off the screen.
		expect(store.schedule?.id).toBe(1);

		forced.release();
		await changed;
		expect(store.schedule?.id).toBe(3);
	});

	it('asks again for a month it is not showing, which is where a session may have moved to', async () => {
		mockFetch.mockResolvedValue(okResponse(makeSchedule()));

		const store = createCalendarStore(new Date(2025, 2, 5));
		await store.loadMonthData(new Date(2025, 2, 5));
		await store.navigation.goToNextMonth();
		await store.navigation.goToPreviousMonth();

		vi.clearAllMocks();
		mockFetch.mockResolvedValue(okResponse(makeSchedule()));

		await store.planChanged();
		const askedForMarch = mockFetch.mock.calls.length;
		expect(askedForMarch).toBe(1);

		await store.navigation.goToNextMonth();

		// April was in the cache from before the change, and served from there it
		// would still be showing the session on the day it was moved off.
		expect(mockFetch).toHaveBeenCalledTimes(askedForMarch + 1);
		expect(paramsOf(askedForMarch).get('fresh')).toBe('1');
		expect(paramsOf(askedForMarch).get('from')).toBeNull();
	});

	it('sends no stale etag with the months it goes back for', async () => {
		mockFetch.mockResolvedValue(okResponse(makeSchedule(), 'W/"abc"'));

		const store = createCalendarStore(new Date(2025, 2, 5));
		await store.loadMonthData(new Date(2025, 2, 5));
		await store.navigation.goToNextMonth();
		await store.navigation.goToPreviousMonth();

		vi.clearAllMocks();
		mockFetch.mockResolvedValue(okResponse(makeSchedule(), 'W/"def"'));

		await store.planChanged();
		await store.navigation.goToNextMonth();

		for (const call of mockFetch.mock.calls) {
			expect(call[1]?.headers ?? {}).toEqual({});
		}
	});
});

// ─────────────────────────────────────────────────────────────
// setSchedule with an explicit month
// ─────────────────────────────────────────────────────────────
describe('setSchedule(schedule, forMonth)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockFetch.mockResolvedValue({
			ok: true,
			status: 200,
			headers: { get: () => null },
			json: () => Promise.resolve(makeSchedule({ id: 0 }))
		});
	});

	it('shows a schedule that covers the month on screen', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(makeSchedule({ id: 11 }), new Date('2025-03-20'));
		expect(store.schedule?.id).toBe(11);
	});

	it('files a schedule for another month away instead of showing it', async () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(makeSchedule({ id: 11 }));

		// The runner has paged on; a refresh for March must not land on April.
		await store.navigation.goToNextMonth();
		store.setSchedule(makeSchedule({ id: 99 }), new Date('2025-03-05'));
		expect(store.schedule?.id).toBe(0);

		// ...but it is waiting for them when they page back.
		await store.navigation.goToPreviousMonth();
		expect(store.schedule?.id).toBe(99);
	});
});

// ─────────────────────────────────────────────────────────────
// syncToday
// ─────────────────────────────────────────────────────────────
describe('syncToday', () => {
	it('reports no change within the same day', () => {
		const store = createCalendarStore(new Date(2025, 2, 5, 9, 0));
		expect(store.syncToday(new Date(2025, 2, 5, 23, 59))).toBe(false);
	});

	it('moves today on once the date has rolled over', () => {
		const store = createCalendarStore(new Date(2025, 2, 5, 23, 0));
		expect(store.syncToday(new Date(2025, 2, 6, 0, 5))).toBe(true);
		expect(store.today.getDate()).toBe(6);
	});

	it('re-reads a scheduled session as missed once its day has passed', () => {
		const store = createCalendarStore(new Date(2025, 2, 5, 23, 0));
		store.setSchedule(
			makeSchedule({
				strength_trainings: [
					{
						id: 1,
						strength_id: null,
						type_id: 1,
						title: 'Core',
						training_type: 'strength',
						description: '',
						icon_url: '',
						day: '2025-03-05',
						time: '08:00',
						rest_between_sets: 60,
						rest_between_exercises: 90,
						exercises: [],
						accessories: []
					}
				]
			})
		);

		expect(store.getTrainingStatusForDate({ type: 'strength', day: 5 })).toBe('scheduled');

		store.syncToday(new Date(2025, 2, 6, 0, 5));
		expect(store.getTrainingStatusForDate({ type: 'strength', day: 5 })).toBe('missed');
	});
});

// ─────────────────────────────────────────────────────────────
// Folding the month into a single week
// ─────────────────────────────────────────────────────────────
describe('week view', () => {
	// Wednesday. August 2026 ends on a Monday, so the last week of it runs
	// straight into September — the case the fold has to get right.
	const AUGUST_2026 = new Date(2026, 7, 26);

	/** The month a `/api/v1/schedule` call asked about, as `YYYY-MM`. */
	function requestedMonth(url: string): string {
		return (new URL(url, 'http://localhost').searchParams.get('date') ?? '').slice(0, 7);
	}

	/** Serve a different schedule per month, so a fetched neighbour is visible. */
	function serveByMonth(schedules: Record<string, Schedule>) {
		mockFetch.mockImplementation((url: string) =>
			Promise.resolve({
				ok: true,
				json: () => Promise.resolve(schedules[requestedMonth(url)] ?? makeSchedule())
			})
		);
	}

	beforeEach(() => {
		vi.clearAllMocks();
		mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve(makeSchedule()) });
	});

	it('starts on the month', () => {
		const store = createCalendarStore(AUGUST_2026);
		expect(store.viewMode).toBe('month');
	});

	it('folds to the week and back again', async () => {
		const store = createCalendarStore(AUGUST_2026);

		await store.toggleViewMode();
		expect(store.viewMode).toBe('week');

		await store.toggleViewMode();
		expect(store.viewMode).toBe('month');
	});

	it('folds onto the week of the selected day, Monday first', async () => {
		const store = createCalendarStore(AUGUST_2026);
		store.setSelectedDate({ year: 2026, month: 7, day: 26 });

		await store.setViewMode('week');

		expect(store.weekDays).toHaveLength(7);
		expect(store.weekDays[0]).toEqual({ year: 2026, month: 7, day: 24 });
		expect(store.weekDays[6]).toEqual({ year: 2026, month: 7, day: 30 });
	});

	it('falls back to the week of today when nothing is selected', async () => {
		const store = createCalendarStore(AUGUST_2026);

		await store.setViewMode('week');

		expect(store.weekDays[0]).toEqual({ year: 2026, month: 7, day: 24 });
	});

	it('keeps the days of the next month on a week that straddles the turn', async () => {
		const store = createCalendarStore(AUGUST_2026);
		store.setSelectedDate({ year: 2026, month: 7, day: 31 });

		await store.setViewMode('week');

		expect(store.weekDays[0]).toEqual({ year: 2026, month: 7, day: 31 });
		expect(store.weekDays[6]).toEqual({ year: 2026, month: 8, day: 6 });
	});

	it('fetches the month a straddling week reaches into', async () => {
		const store = createCalendarStore(AUGUST_2026);
		store.setSchedule(makeSchedule(), AUGUST_2026);
		store.setSelectedDate({ year: 2026, month: 7, day: 31 });

		await store.setViewMode('week');

		const months = mockFetch.mock.calls.map((call) => requestedMonth(String(call[0])));
		expect(months).toContain('2026-09');
	});

	it('shows the training dots of the month next door', async () => {
		serveByMonth({
			'2026-09': makeSchedule({
				trainings: [{ day_long: '2026-09-02' }] as unknown as Schedule['trainings']
			})
		});

		const store = createCalendarStore(AUGUST_2026);
		store.setSchedule(makeSchedule(), AUGUST_2026);
		store.setSelectedDate({ year: 2026, month: 7, day: 31 });

		await store.setViewMode('week');

		expect(store.getTrainingStatusForDay({ year: 2026, month: 8, day: 2 }, 'run')).toBe(
			'scheduled'
		);
	});

	it('steps a week at a time, carrying the picked weekday along', async () => {
		const store = createCalendarStore(AUGUST_2026);
		store.setSelectedDate({ year: 2026, month: 7, day: 26 });
		await store.setViewMode('week');

		await store.navigation.goToNextWeek();
		expect(store.weekDays[0]).toEqual({ year: 2026, month: 7, day: 31 });
		expect(store.selectedDate).toEqual({ year: 2026, month: 8, day: 2 });

		await store.navigation.goToPreviousWeek();
		expect(store.weekDays[0]).toEqual({ year: 2026, month: 7, day: 24 });
		expect(store.selectedDate).toEqual({ year: 2026, month: 7, day: 26 });
	});

	it('brings the month in hand along when a week step crosses into it', async () => {
		const store = createCalendarStore(AUGUST_2026);
		store.setSelectedDate({ year: 2026, month: 7, day: 26 });
		await store.setViewMode('week');

		await store.navigation.goToNextWeek();

		expect(store.currentDate.getMonth()).toBe(8); // September, where the pick landed
	});

	it('sends the arrows a month at a time again once unfolded', async () => {
		const store = createCalendarStore(AUGUST_2026);

		await store.navigation.goToNext();
		expect(store.currentDate.getMonth()).toBe(8);

		await store.setViewMode('week');
		const anchor = store.weekDays[0];
		await store.navigation.goToNext();
		expect(store.weekDays[0].day).not.toBe(anchor.day);
	});

	it('unfolds onto the month the picked day belongs to', async () => {
		const store = createCalendarStore(AUGUST_2026);
		store.setSelectedDate({ year: 2026, month: 7, day: 31 });
		await store.setViewMode('week');

		await store.navigation.goToNextWeek(); // Monday 7 September
		await store.setViewMode('month');

		expect(store.viewMode).toBe('month');
		expect(store.currentDate.getMonth()).toBe(8);
	});

	it('unfolds onto the month holding most of the week when nothing is picked', async () => {
		const store = createCalendarStore(AUGUST_2026);
		await store.setViewMode('week');
		store.setSelectedDate(null);

		// Monday 31 August, whose Thursday — and five of whose days — are September.
		await store.navigation.goToNextWeek();
		await store.setViewMode('month');

		expect(store.currentDate.getMonth()).toBe(8);
	});

	it('follows a pick into the month next door', async () => {
		serveByMonth({ '2026-09': makeSchedule({ id: 909 }) });

		const store = createCalendarStore(AUGUST_2026);
		store.setSchedule(makeSchedule({ id: 808 }), AUGUST_2026);
		store.setSelectedDate({ year: 2026, month: 7, day: 31 });
		await store.setViewMode('week');

		await store.selectDay({ year: 2026, month: 8, day: 3 });

		expect(store.selectedDate).toEqual({ year: 2026, month: 8, day: 3 });
		expect(store.currentDate.getMonth()).toBe(8);
		expect(store.schedule?.id).toBe(909);
	});

	it('takes the view the screen asks for', async () => {
		const store = createCalendarStore(AUGUST_2026);

		await store.setPreferredViewMode('week');

		expect(store.viewMode).toBe('week');
		expect(store.viewModeChosen).toBe(false);
	});

	it("stops taking the screen's word for it once the arrow has been used", async () => {
		const store = createCalendarStore(AUGUST_2026);
		await store.setPreferredViewMode('week');

		await store.toggleViewMode(); // the runner opens the month back up
		expect(store.viewMode).toBe('month');
		expect(store.viewModeChosen).toBe(true);

		await store.setPreferredViewMode('week'); // a resize, or a turn of the phone
		expect(store.viewMode).toBe('month');
	});

	it('setting the mode it is already in changes nothing', async () => {
		const store = createCalendarStore(AUGUST_2026);
		store.setSelectedDate({ year: 2026, month: 7, day: 26 });

		await store.setViewMode('month');

		expect(store.viewMode).toBe('month');
		expect(store.selectedDate).toEqual({ year: 2026, month: 7, day: 26 });
	});
});

// ─────────────────────────────────────────────────────────────
// A row the API sent without a readable date
//
// The status index is built for the whole month at once, so reaching into a
// single malformed row used to throw out of the derivation and take the
// calendar — the app's main screen — down with it.
// ─────────────────────────────────────────────────────────────
describe('a schedule carrying an undated row', () => {
	function scheduleWithBadRows(): Schedule {
		return makeSchedule({
			trainings: [
				{ id: 1, day_long: '2025-03-05' },
				{ id: 2, day_long: null },
				{ id: 3 }
			] as unknown as Schedule['trainings'],
			strength_trainings: [
				{ id: 4, day: '2025-03-06' },
				{ id: 5, day: undefined }
			] as unknown as Schedule['strength_trainings'],
			entries: [
				{ id: 6, type: 'run', start_time: '2025-03-07T09:00:00+01:00' },
				{ id: 7, type: 'run', start_time: 'whenever' }
			] as unknown as Schedule['entries']
		});
	}

	it('still reports the status of the days it can read', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(scheduleWithBadRows());

		expect(store.getTrainingStatusForDate({ type: 'run', day: 5 })).toBe('scheduled');
		expect(store.getTrainingStatusForDate({ type: 'strength', day: 6 })).toBe('scheduled');
	});

	it('leaves the undated rows out rather than filing them on a wrong day', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		store.setSchedule(scheduleWithBadRows());

		// Nothing in the month may claim a day that no row actually named.
		for (const day of [1, 2, 3, 4, 8, 9, 20, 31]) {
			expect(store.getTrainingStatusForDate({ type: 'run', day })).toBe('none');
			expect(store.getTrainingStatusForDate({ type: 'strength', day })).toBe('none');
		}
	});

	it('does not throw while indexing them', () => {
		const store = createCalendarStore(new Date('2025-03-05'));
		expect(() => {
			store.setSchedule(scheduleWithBadRows());
			store.getTrainingStatusForDate({ type: 'run', day: 5 });
		}).not.toThrow();
	});
});

// ─────────────────────────────────────────────────────────────
// prefetchAdjacentWeeks
// ─────────────────────────────────────────────────────────────
describe('prefetchAdjacentWeeks', () => {
	// A Sunday. The week after this one runs 28 September – 4 October, so
	// stepping to it moves the picked weekday, and the month in hand, into
	// October — the step that used to wait on October behind the overlay.
	const SEPTEMBER_27 = new Date(2026, 8, 27);

	function requestedMonth(url: string): string {
		return (new URL(url, 'http://localhost').searchParams.get('date') ?? '').slice(0, 7);
	}

	function requestedMonths(): string[] {
		return mockFetch.mock.calls.map((call) => requestedMonth(String(call[0])));
	}

	const october = makeSchedule({
		trainings: [{ day_long: '2026-10-04' }] as unknown as Schedule['trainings']
	});

	async function foldedOn(date: Date) {
		const store = createCalendarStore(date);
		store.setSchedule(makeSchedule(), date);
		store.setSelectedDate({
			year: date.getFullYear(),
			month: date.getMonth(),
			day: date.getDate()
		});
		await store.setViewMode('week');
		mockFetch.mockClear();
		return store;
	}

	beforeEach(() => {
		vi.clearAllMocks();
		mockFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve(october) });
	});

	it('fetches the month the next week reaches into, so the step does not wait for it', async () => {
		const store = await foldedOn(SEPTEMBER_27);

		await store.prefetchAdjacentWeeks();
		expect(requestedMonths()).toEqual(['2026-10']);

		const step = store.navigation.goToNextWeek();
		const sawLoading = store.isLoading;
		await step;

		expect(sawLoading).toBe(false);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(store.currentDate.getMonth()).toBe(9);
		expect(store.getTrainingStatusForDay({ year: 2026, month: 9, day: 4 }, 'run')).toBe(
			'scheduled'
		);
	});

	it('names the month by its calendar day, not by the instant of local midnight', async () => {
		const store = await foldedOn(SEPTEMBER_27);

		await store.prefetchAdjacentWeeks();

		// The instant was read back on a server in UTC, where midnight on
		// 1 October east of Greenwich is still 30 September — and September's
		// weeks came back filed under October.
		const url = new URL(String(mockFetch.mock.calls[0][0]), 'http://localhost');
		expect(url.searchParams.get('date')).toBe('2026-10-01');
	});

	it('joins a prefetch still in flight instead of asking for the month again', async () => {
		let answer!: (value: unknown) => void;
		mockFetch.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const store = await foldedOn(SEPTEMBER_27);

		const warming = store.prefetchAdjacentWeeks();
		const step = store.navigation.goToNextWeek();

		answer({ ok: true, json: () => Promise.resolve(october) });
		await Promise.all([warming, step]);

		expect(requestedMonths()).toEqual(['2026-10']);
		expect(store.getTrainingStatusForDay({ year: 2026, month: 9, day: 4 }, 'run')).toBe(
			'scheduled'
		);
	});

	it('asks for nothing in the middle of a month, where both neighbours are held', async () => {
		const store = await foldedOn(new Date(2026, 8, 16));

		await store.prefetchAdjacentWeeks();

		expect(mockFetch).not.toHaveBeenCalled();
	});

	it('asks for nothing in the month view', async () => {
		const store = createCalendarStore(SEPTEMBER_27);
		store.setSchedule(makeSchedule(), SEPTEMBER_27);

		await store.prefetchAdjacentWeeks();

		expect(mockFetch).not.toHaveBeenCalled();
	});

	it('leaves the week alone when the prefetch fails, and the step fetches for itself', async () => {
		mockFetch.mockRejectedValueOnce(new Error('offline'));
		const store = await foldedOn(SEPTEMBER_27);

		await store.prefetchAdjacentWeeks();
		expect(store.error).toBeNull();

		await store.navigation.goToNextWeek();
		expect(requestedMonths()).toEqual(['2026-10', '2026-10']);
		expect(store.currentDate.getMonth()).toBe(9);
	});
});

// ─────────────────────────────────────────────────────────────
// The folded week across the turn of a month
// ─────────────────────────────────────────────────────────────
describe('the folded week across the turn of a month', () => {
	// Monday 31 March 2025: the week it folds onto runs into April.
	const monday = new Date(2025, 2, 31);
	const marchWeeks = makeSchedule({
		// The page's schedule is whole weeks, so it already holds the April days
		// of the week that starts in March.
		trainings: [{ id: 1, day_long: '2025-04-02' } as Schedule['trainings'][number]]
	});

	function foldedOnMonday() {
		const store = createCalendarStore(monday);
		store.setSchedule(marchWeeks);
		store.setSelectedDate({ year: 2025, month: 2, day: 31 });
		store.openFolded();
		return store;
	}

	/**
	 * A day of the next month used to be looked up in that month's cache
	 * alone, which is empty until it has been fetched — so the server drew a
	 * phone's week at the turn of a month with its April days bare, and they
	 * lit up only once April had arrived, although the month in hand had them
	 * all along.
	 */
	it("answers next month's days from the weeks in hand before that month arrives", () => {
		const store = foldedOnMonday();

		expect(store.viewMode).toBe('week');
		expect(store.getTrainingStatusForDay({ year: 2025, month: 3, day: 2 }, 'run')).toBe(
			'scheduled'
		);
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it('takes the month itself over the weeks in hand once it has arrived', () => {
		const store = foldedOnMonday();

		// April as April tells it: the session on the 2nd has been moved off.
		store.setSchedule(makeSchedule({ trainings: [] }), new Date(2025, 3, 1));

		expect(store.getTrainingStatusForDay({ year: 2025, month: 3, day: 2 }, 'run')).toBe('none');
	});
});

// ─────────────────────────────────────────────────────────────
// offlinePlan — what is kept on the device for when there is no connection
// ─────────────────────────────────────────────────────────────
describe('offlinePlan', () => {
	function training(id: number, day: string, title = `Run ${id}`): ScheduledTraining {
		return {
			id,
			day_long: day,
			title,
			description: '',
			hex_training: '#123456',
			training: { blocks: [], total_distance: '5 km', total_time: '30:00' }
		} as unknown as ScheduledTraining;
	}

	const titles = (store: ReturnType<typeof createCalendarStore>) =>
		store.offlinePlan?.months.flatMap((m) => m.schedule.trainings.map((t) => t.title)) ?? null;

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("keeps this month's plan, dated when it was read", () => {
		const before = Date.now();
		const store = createCalendarStore(new Date(2025, 2, 5));
		store.setSchedule(makeSchedule({ trainings: [training(1, '2025-03-06')] }));

		expect(titles(store)).toEqual(['Run 1']);
		expect(store.offlinePlan!.savedAt).toBeGreaterThanOrEqual(before);
	});

	it('takes in next month when it is held, and no month further away', () => {
		const store = createCalendarStore(new Date(2025, 2, 5));
		store.setSchedule(makeSchedule({ trainings: [training(1, '2025-03-06')] }));
		store.setSchedule(
			makeSchedule({ trainings: [training(2, '2025-04-02')] }),
			new Date(2025, 3, 1)
		);
		store.setSchedule(
			makeSchedule({ trainings: [training(3, '2025-05-07')] }),
			new Date(2025, 4, 1)
		);

		expect(titles(store)).toEqual(['Run 1', 'Run 2']);
		expect(store.offlinePlan!.months.map((m) => m.month)).toEqual(['2025-03', '2025-04']);
	});

	// Paging back through the calendar must not replace the kept plan with an
	// old month: offline, the question is what to run today.
	it('has nothing to keep while only another month is held', () => {
		const store = createCalendarStore(new Date(2025, 2, 5));
		store.setSchedule(
			makeSchedule({ trainings: [training(1, '2025-01-08')] }),
			new Date(2025, 0, 1)
		);

		expect(store.offlinePlan).toBeNull();
	});

	it('follows a session changed on this device', () => {
		const store = createCalendarStore(new Date(2025, 2, 5));
		store.setSchedule(makeSchedule({ trainings: [training(1, '2025-03-06')] }));

		store.replaceTraining(training(1, '2025-03-06', 'Run 1, on grass'));

		expect(titles(store)).toEqual(['Run 1, on grass']);
	});

	it('keeps nothing new while this month is the copy from before a change', async () => {
		let release: (value: unknown) => void = () => {};
		mockFetch.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));

		const store = createCalendarStore(new Date(2025, 2, 5));
		store.setSchedule(makeSchedule({ trainings: [training(1, '2025-03-06')] }));
		const changed = store.planChanged();

		expect(store.offlinePlan).toBeNull();

		release({
			ok: true,
			status: 200,
			statusText: 'OK',
			headers: { get: () => null },
			json: () => Promise.resolve(makeSchedule({ trainings: [training(1, '2025-03-07')] }))
		});
		await changed;

		expect(store.offlinePlan?.months[0].schedule.trainings[0].day_long).toBe('2025-03-07');
	});
});

// ─────────────────────────────────────────────────────────────
// readOnly — the offline calendar's store
// ─────────────────────────────────────────────────────────────
describe('readOnly', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('pages to a month it was given without asking the network', async () => {
		const store = createCalendarStore(new Date(2025, 2, 5), { readOnly: true });
		store.setSchedule(makeSchedule({ id: 3 }));
		store.setSchedule(makeSchedule({ id: 4 }), new Date(2025, 3, 1));

		await store.navigation.goToNextMonth();

		expect(store.schedule?.id).toBe(4);
		expect(store.error).toBeNull();
		expect(mockFetch).not.toHaveBeenCalled();
	});

	// Offline, a request is a wait for nothing. The page draws the error as
	// "not saved on this device".
	it('says a month it was not given is not saved, without fetching it', async () => {
		const store = createCalendarStore(new Date(2025, 2, 5), { readOnly: true });
		store.setSchedule(makeSchedule({ id: 3 }));

		await store.navigation.goToPreviousMonth();

		expect(store.error).toBeInstanceOf(MonthNotSavedError);
		expect(store.schedule?.trainings).toEqual([]);
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it('comes back to a saved month cleanly', async () => {
		const store = createCalendarStore(new Date(2025, 2, 5), { readOnly: true });
		store.setSchedule(makeSchedule({ id: 3 }));

		await store.navigation.goToPreviousMonth();
		await store.navigation.goToNextMonth();

		expect(store.error).toBeNull();
		expect(store.schedule?.id).toBe(3);
	});

	it('asks nothing of the network on a refresh either', async () => {
		const store = createCalendarStore(new Date(2025, 2, 5), { readOnly: true });
		store.setSchedule(makeSchedule({ id: 3 }));

		await store.revalidate({ force: true });

		expect(mockFetch).not.toHaveBeenCalled();
		expect(store.schedule?.id).toBe(3);
	});
});

// ─────────────────────────────────────────────────────────────
// A week that spans two months
// ─────────────────────────────────────────────────────────────
/**
 * Folded to a week, the grid draws days of the neighbouring month. Trenara's
 * weeks run Monday to Sunday, so September's own load already holds the week
 * that starts on Monday 31 August; those days are drawn from it until
 * August's own copy is in the cache, and from August's after that. The
 * statuses added with activity matching — unplanned, strength unplanned —
 * must survive both routes.
 */
describe('statuses across the turn of a month', () => {
	function entry(id: number, startTime: string, type: string) {
		return {
			id,
			type,
			start_time: startTime,
			cross_type: null,
			rpe: null
		} as unknown as Schedule['entries'][number];
	}
	const training = (id: number, day: string, crossType: string | null = null) =>
		({ id, day_long: day, cross_type: crossType }) as unknown as ScheduledTraining;

	// Wednesday 2 September 2026; its week starts on Monday 31 August.
	const TODAY = new Date(2026, 8, 2, 12, 0);
	const AUG_31 = { year: 2026, month: 7, day: 31 };

	function september(): Schedule {
		return makeSchedule({
			id: 9,
			start_day_long: '2026-08-31',
			trainings: [training(1, '2026-09-01', 'road_bike')],
			entries: [
				// A ride on the rest day that is the last of August.
				entry(10, '2026-08-31T18:00:00+02:00', 'cycling'),
				// The swapped session, ridden.
				entry(11, '2026-09-01T18:00:00+02:00', 'cycling'),
				// Strength with no strength session.
				entry(12, '2026-08-31T07:00:00+02:00', 'strength')
			]
		});
	}

	it("reads August's last day from September's weeks before August is loaded", () => {
		const store = createCalendarStore(TODAY);
		store.setSchedule(september());
		expect(store.getTrainingStatusForDay(AUG_31, 'run')).toBe('unplanned');
		expect(store.getTrainingStatusForDay(AUG_31, 'strength')).toBe('unplanned');
		expect(store.getTrainingStatusForDay({ year: 2026, month: 8, day: 1 }, 'run')).toBe(
			'completed'
		);
	});

	it("reads it from August's own copy once that is in the cache, in the folded week", async () => {
		const store = createCalendarStore(TODAY);
		store.setSchedule(september());
		// August's copy says the same day held a planned run, done — it is the
		// copy that speaks for August once it has arrived.
		store.setSchedule(
			makeSchedule({
				id: 8,
				trainings: [training(2, '2026-08-31')],
				entries: [entry(20, '2026-08-31T07:00:00+02:00', 'run')]
			}),
			new Date(2026, 7, 1)
		);
		await store.setViewMode('week');

		expect(store.getTrainingStatusForDay(AUG_31, 'run')).toBe('completed');
	});
});
