import type {
	Entry,
	Schedule,
	ScheduledTraining,
	StrengthTraining
} from '#lib/server/trenara/types.js';

/**
 * One week of plan and activity holding every case the calendar tells apart
 * since activities were matched by kind (`#lib/utils/entry-match`), for the
 * component tests and the visual render tests alike.
 *
 * Sunday 30 August 2026 is "today", so the week reads as a runner would see it
 * on Sunday evening:
 *
 * | Day     | Plan                       | Recorded                    | Run dot   | Strength dot |
 * | ------- | -------------------------- | --------------------------- | --------- | ------------ |
 * | Mon 24  | easy run, strength         | the run, the strength       | done      | done         |
 * | Tue 25  | session swapped to a ride  | a ride                      | done      | —            |
 * | Wed 26  | tempo run, strength        | nothing                     | missed    | missed       |
 * | Thu 27  | rest                       | a ride and a swim           | unplanned | —            |
 * | Fri 28  | easy run                   | the run and a second run    | done      | —            |
 * | Sat 29  | rest                       | a strength session          | —         | unplanned    |
 * | Sun 30  | long run, strength         | nothing yet                 | planned   | planned      |
 *
 * The entries follow the captured `PUT /api/entries/{id}/rpe` sample in
 * `docs/backend-api.md`. What an entry's `type` holds for a ride or a swim
 * has not been captured; `cycling` and `swimming` are stand-ins, which is
 * exactly why the matcher reads activities by family.
 */

/** Sunday evening, local time. Pass it as the calendar's `today` and the system clock. */
export const ACTIVITY_WEEK_TODAY = new Date(2026, 7, 30, 18, 0);

export const DAYS = {
	runDone: '2026-08-24',
	rideDone: '2026-08-25',
	missed: '2026-08-26',
	restDayActivities: '2026-08-27',
	extraRun: '2026-08-28',
	strengthOnly: '2026-08-29',
	today: '2026-08-30'
} as const;

/** A completed activity, shaped like the captured entry; `overrides` say what it was. */
export function activityEntry(overrides: Partial<Entry> & Pick<Entry, 'id' | 'start_time'>): Entry {
	return {
		name: 'Garmin Treadmill running',
		type: 'run',
		icon: 'https://api.example.test/icons/icon__step.svg',
		total_altitude: null,
		avg_heartbeat: 151,
		rpe: 4,
		comment: null,
		strava: false,
		strava_url: null,
		garmin: true,
		polar: false,
		trenara: false,
		allow_shoe: true,
		cross_type: null,
		cross_percentage: null,
		cross_percentage_min: null,
		cross_percentage_max: null,
		ask_feedback: false,
		distance: '9.5km',
		distance_value: 9.5,
		distance_unit: 'km',
		distance_unit_text: 'km',
		time: '48:15',
		time_in_sec: 2895,
		time_value: 2895,
		time_unit: 'sec',
		pace: '05:04 min/km',
		pace_value: 304,
		pace_unit: 'min/km',
		gps_media: [],
		notification: null,
		...overrides
	} as Entry;
}

/** A run of `km` at an easy pace, as one warm-up block, the way Trenara sends an easy run. */
function runTraining(id: number, day: string, title: string, km: number): ScheduledTraining {
	const seconds = km * 330;
	const time = `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(
		Math.floor((seconds % 3600) / 60)
	).padStart(2, '0')}:00`;
	return {
		id,
		day: 0,
		day_long: day,
		title,
		description: 'Making kilometers at a comfortable pace.',
		type: 'training',
		hex_training: '#7B3294',
		hex_completed: null,
		cross_type: null,
		can_be_edited: false,
		training: {
			blocks: [
				{
					order: 1,
					type: 'warmup',
					prior: 'distance',
					hex_graph: '#009E73',
					time,
					time_in_sec: seconds,
					distance: `${km}km`,
					distance_value: km,
					distance_unit: 'km',
					pace: '05:30 min/km',
					pace_value: 330,
					text: `Warm-up: ${km}km in ${time} (05:20-05:40 min/km)`
				}
			],
			total_time_in_sec: seconds,
			total_distance_in_km: km,
			total_distance: `${km}km`,
			total_time: time,
			core_distance: null
		}
	} as unknown as ScheduledTraining;
}

/**
 * A session swapped to a ride: the block keeps its structural `run` type with
 * every measurement `null`, and only the session's `cross_type` says what it
 * is (see `TrainingBlock` in types.ts).
 */
function rideTraining(id: number, day: string): ScheduledTraining {
	return {
		id,
		day: 0,
		day_long: day,
		title: 'Endurance ride',
		description: 'Swapped from an easy run.',
		type: 'training',
		hex_training: '#56B4E9',
		hex_completed: null,
		cross_type: 'road_bike',
		can_be_edited: false,
		training: {
			blocks: [
				{
					order: 1,
					type: 'run',
					prior: 'time',
					hex_graph: '#56B4E9',
					time: '01:00:00',
					time_in_sec: 3600,
					distance: null,
					distance_value: null,
					pace: null,
					pace_value: null,
					text: 'Ride 01:00:00'
				}
			],
			total_time_in_sec: 3600,
			total_distance_in_km: null,
			total_distance: null,
			total_time: '01:00:00',
			core_distance: null
		}
	} as unknown as ScheduledTraining;
}

function strengthTraining(id: number, day: string): StrengthTraining {
	return {
		id,
		strength_id: null,
		type_id: 1,
		title: 'Core stability',
		training_type: 'strength',
		description: 'Plank, side plank and glute bridge.',
		icon_url: '',
		day,
		time: '18:00',
		rest_between_sets: 60,
		rest_between_exercises: 90,
		exercises: [],
		accessories: []
	};
}

export const ENTRY_IDS = {
	run: 101,
	ride: 102,
	restRide: 103,
	restSwim: 104,
	fridayRun: 105,
	secondRun: 106,
	mondayStrength: 107,
	saturdayStrength: 108
} as const;

export function activityWeekEntries(): Entry[] {
	return [
		activityEntry({ id: ENTRY_IDS.run, start_time: '2026-08-24T07:05:00+02:00' }),
		activityEntry({
			id: ENTRY_IDS.mondayStrength,
			start_time: '2026-08-24T18:30:00+02:00',
			name: 'Strength',
			type: 'strength',
			distance: '0km',
			distance_value: 0,
			time: '25:00',
			pace: '',
			pace_value: 0,
			avg_heartbeat: null
		}),
		activityEntry({
			id: ENTRY_IDS.ride,
			start_time: '2026-08-25T17:40:00+02:00',
			name: 'Evening ride',
			type: 'cycling',
			cross_type: 'road_bike',
			distance: '31.2km',
			distance_value: 31.2,
			time: '01:02:10',
			pace: '30.1 km/h',
			pace_value: 120,
			avg_heartbeat: 132,
			total_altitude: 180,
			notification: {
				id: 1,
				title: 'Nice ride',
				content: 'Solid aerobic work — exactly what the swap was for.',
				notification_type: 'training',
				metadata: {}
			} as unknown as Entry['notification']
		}),
		activityEntry({
			id: ENTRY_IDS.restRide,
			start_time: '2026-08-27T08:15:00+02:00',
			name: 'Commute ride',
			type: 'cycling',
			distance: '12.4km',
			distance_value: 12.4,
			time: '28:40',
			pace: '26.0 km/h',
			pace_value: 138,
			avg_heartbeat: 118,
			total_altitude: 64,
			rpe: null
		}),
		activityEntry({
			id: ENTRY_IDS.restSwim,
			start_time: '2026-08-27T19:00:00+02:00',
			name: 'Pool swim',
			type: 'swimming',
			distance: '1.8km',
			distance_value: 1.8,
			time: '42:05',
			pace: '',
			pace_value: 0,
			avg_heartbeat: 124,
			rpe: null
		}),
		activityEntry({
			id: ENTRY_IDS.fridayRun,
			start_time: '2026-08-28T06:50:00+02:00',
			name: 'Morning run',
			distance: '8.1km',
			distance_value: 8.1,
			time: '44:20',
			pace: '05:28 min/km',
			pace_value: 328
		}),
		activityEntry({
			id: ENTRY_IDS.secondRun,
			start_time: '2026-08-28T19:10:00+02:00',
			name: 'Shakeout with the club',
			distance: '5.0km',
			distance_value: 5,
			time: '29:30',
			pace: '05:54 min/km',
			pace_value: 354,
			avg_heartbeat: 128,
			rpe: null
		}),
		activityEntry({
			id: ENTRY_IDS.saturdayStrength,
			start_time: '2026-08-29T10:00:00+02:00',
			name: 'Gym',
			type: 'strength',
			distance: '0km',
			distance_value: 0,
			time: '40:00',
			pace: '',
			pace_value: 0,
			avg_heartbeat: null,
			rpe: null
		})
	];
}

export function activityWeek(): Schedule {
	return {
		id: 1,
		start_day: 0,
		start_day_long: '2026-08-24',
		training_week: 10,
		type: 'ultimate',
		trainings: [
			runTraining(201, DAYS.runDone, 'Easy run', 10),
			rideTraining(202, DAYS.rideDone),
			runTraining(203, DAYS.missed, 'Tempo run', 12),
			runTraining(204, DAYS.extraRun, 'Easy run', 8),
			runTraining(205, DAYS.today, 'Long run', 18)
		],
		strength_trainings: [
			strengthTraining(301, DAYS.runDone),
			strengthTraining(302, DAYS.missed),
			strengthTraining(303, DAYS.today)
		],
		entries: activityWeekEntries()
	};
}
