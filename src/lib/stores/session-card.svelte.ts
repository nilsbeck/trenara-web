import type { Entry, ScheduledTraining } from '#lib/server/trenara/types.js';
import type { SessionDetailStore } from './session-detail.svelte';
import type { RaceTargetStore } from './race-target.svelte';
import { trainingLoad } from '#lib/utils/training-load.js';
import { intelligenceParagraphs } from '#lib/utils/intelligence.js';
import { findTurnaround } from '#lib/utils/turnaround.js';
import { forecastForRace, isGoalRace } from '#lib/utils/race-target.js';
import {
	cooldownBlockIndex,
	chipSettings,
	hasSetupFlags,
	isRun,
	sessionSettings
} from '#lib/utils/session-setup.js';

/** What the session card is handed: its props, read through a getter so they stay live. */
export interface SessionCardInput {
	selectedDate: string | null;
	training: ScheduledTraining | null;
	entry: Entry | null;
	/** The coach's forecast for the goal, and the distance it is over. */
	raceForecast: { seconds: number; distance: number | null } | null;
}

/** One row of the plan-against-actual table. `null` for a column the session has not got. */
export interface MetricRow {
	key: 'distance' | 'core' | 'time' | 'heartrate' | 'elevation' | 'rpe';
	label: string;
	plan: string | null;
	actual: string | number | null;
}

/**
 * Everything the session card knows: what the session still allows (move,
 * delete, rate, set up), which copy of it to draw, the cool-down and the
 * turnaround, the race time, the metrics.
 *
 * It lived in `training-details.svelte`, which had grown to eight hundred
 * lines, most of them these rules, readable only by mounting the card. The
 * card now owns the two stores this reads — the detail and the race time —
 * and draws what this returns (agents.md §4, View and view-model).
 */
export function createSessionCardModel(
	input: () => SessionCardInput,
	detailStore: SessionDetailStore,
	raceTargets: RaceTargetStore
) {
	const selectedDate = $derived(input().selectedDate);
	const training = $derived(input().training);
	const entry = $derived(input().entry);
	const raceForecast = $derived(input().raceForecast);

	// True when the entry exists but has no RPE rating yet
	const needsRating = $derived(entry != null && entry.rpe == null);

	// Null on anything that is not a training notification — see `trainingLoad`.
	const load = $derived(trainingLoad(entry));

	// True when selectedDate is today or in the future
	const isTodayOrFuture = $derived.by(() => {
		if (!selectedDate) return false;
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		const [y, m, d] = selectedDate.split('-').map(Number);
		return new Date(y, m - 1, d) >= today;
	});

	// Show delete only for scheduled (unexecuted) trainings on today or future
	// dates that the plan actually allows editing. `can_be_edited` is false on
	// sessions Trenara pins — the goal race, for one — and offering delete there
	// only produces a rejected call. The move-date control beside it
	// (`canMove`) checks the same flag.
	// Move only a session not yet run. `can_be_edited` stays true on a session
	// once it has been run, so on its own it left the move-date button behind
	// after every other control had gone, offering to move a run that already
	// happened. Unlike delete, a missed session in the past can still move.
	// A rating on a day already gone is shown, not reopened. Only a rated one:
	// a past run that was never rated still needs its rating, and the star is
	// one of the two ways to give it.
	const ratingSettled = $derived(entry != null && entry.rpe != null && !isTodayOrFuture);

	const canMove = $derived(training !== null && training.can_be_edited && entry === null);

	const canDelete = $derived(
		training !== null && training.can_be_edited && entry === null && isTodayOrFuture
	);

	// The detail once it lands, the week's copy until then.
	const shownTraining = $derived(detailStore.detail ?? training);

	// ── Race time goal ─────────────────────────────────────────────
	//
	// On the goal race only: the finish time the runner has chosen on this
	// device, and the session redrawn for it (`#lib/utils/race-target`).
	// `drawnTraining` is for display — the plan, the summary, the metrics, the
	// treadmill steps. Everything that writes keeps reading `shownTraining` and
	// `setupTraining`, which are Trenara's, so nothing redrawn here can reach a
	// request. Seeded once, during setup, so the server draws the card with it.

	const drawnTraining = $derived(raceTargets.shown(shownTraining));
	const raceSeconds = $derived(raceTargets.secondsFor(shownTraining));
	const canSetRaceTime = $derived(entry === null && isGoalRace(shownTraining));
	const raceInit = $derived.by(() => {
		const plan = shownTraining?.training;
		if (!plan) return null;
		const distance = plan.total_distance_value ?? plan.total_distance_in_km ?? 0;
		return {
			plannedSeconds: plan.total_time_in_sec,
			forecastSeconds: forecastForRace(
				raceForecast?.seconds,
				raceForecast?.distance,
				distance || null
			),
			currentSeconds: raceSeconds,
			distance
		};
	});

	// Only before the run: the note explains today's adjusted distance and
	// offers to shorten it, which is no longer true of a session already done.
	const intelligence = $derived(entry === null ? intelligenceParagraphs(shownTraining) : null);

	// Which copy the setup controls render from: the detail once it lands, and
	// the week's own copy before that *if* it already carries the capability
	// flags. Nothing in the path would strip them — the API client casts
	// res.json() with no schema, and the schedule route re-serialises each
	// training whole — so this asks rather than assumes. Where the week does
	// carry them the rail is there on the first paint and the fetch only
	// confirms it; where it does not, this is null until the detail arrives.
	const setupTraining = $derived(
		detailStore.detail ?? (training && hasSetupFlags(training) ? training : null)
	);

	// What this session actually offers. Every entry is already gated on the
	// flag that governs it, so the question here is only whether anything came
	// back at all — not `can_be_edited`, which the card used to treat as a
	// master switch over the whole of setup. It is not one: the goal race sends
	// it false while offering both an intensity change and the pacing plan, and
	// reading it as a master switch hid the entire rail on the one session
	// whose pacing plan is the point. It now gates the two settings it really
	// does speak for — terrain and shoe, the ones with no flag of their own —
	// inside `sessionSettings`.
	const settings = $derived(setupTraining ? sessionSettings(setupTraining) : []);

	const canShowSetup = $derived(setupTraining !== null && entry === null && settings.length > 0);

	// The panel is only worth drawing where it would hold something. A session
	// whose every setting lives elsewhere — the cool-down on its block, the
	// workout behind its title — would otherwise get a heading over an empty
	// box, which reads as a section that failed to load.
	const railChips = $derived(setupTraining ? chipSettings(setupTraining) : []);

	// While the fetch is out with nothing to render yet, the rail says so rather
	// than being absent. The week's copy already says whether the plan lets this
	// session be edited, so a session Trenara pins — the goal race — never gets
	// a rail promised to it that then fails to appear.
	const setupLoading = $derived(
		detailStore.loading &&
			setupTraining === null &&
			entry === null &&
			training !== null &&
			training.can_be_edited
	);

	// Treadmill mode is only meaningful for a running session that hasn't been
	// completed yet. A cross-trained session has no pace to hold on a belt, so
	// the button goes with the rest of the running detail — and it goes as soon
	// as the swap lands, which is why this reads the detail rather than the week.
	const canUseTreadmillMode = $derived(
		shownTraining !== null && entry === null && isRun(shownTraining)
	);

	// ── Cool-down ──────────────────────────────────────────────────
	//
	// Only sessions that have a cool-down can drop one, and the API does not
	// flag which block it is, so the control attaches to the block we can
	// identify and falls back to its own row when we cannot.
	// `has_cooldown` decides which way the control reads, and the week's copy
	// carries the flag without it. Without this guard a session whose cool-down
	// is present renders the ghost row that means the runner dropped it.
	const canToggleCooldown = $derived(
		setupTraining !== null &&
			entry === null &&
			!!setupTraining.can_toggle_cooldown &&
			'has_cooldown' in setupTraining
	);

	const cooldownIndex = $derived(
		setupTraining && canToggleCooldown ? cooldownBlockIndex(setupTraining) : -1
	);

	/** True when the cool-down is on but its block could not be pointed at. */
	const cooldownNeedsOwnRow = $derived(
		canToggleCooldown && !!setupTraining?.has_cooldown && cooldownIndex === -1
	);

	/** True when the cool-down has been dropped, so the plan shows what is gone. */
	const cooldownRemoved = $derived(canToggleCooldown && !setupTraining?.has_cooldown);

	// Halfway, for a runner who goes out and back. Read off the shown copy, so
	// it moves as soon as a cool-down change lands; a run already done has no
	// way home left to plan.
	const turnaround = $derived(
		shownTraining && entry === null ? findTurnaround(shownTraining) : null
	);

	// Whether the session itself can be replaced, which decides whether the
	// change-session button appears among the other actions.
	const canChangeSession = $derived(
		canShowSetup &&
			!!setupTraining &&
			(!!setupTraining.can_cross_train || !!setupTraining.can_be_exchanged)
	);

	/**
	 * The plan beside what was run. The plan's time is the drawn copy, so a
	 * race time chosen on this device shows there; its distances are
	 * Trenara's own.
	 */
	const metricRows = $derived.by<MetricRow[]>(() => {
		const plan = (value: string | null | undefined) => (training ? (value ?? '-') : null);
		const actual = (value: string | number | null | undefined) => (entry ? (value ?? '-') : null);
		const rows: MetricRow[] = [
			{
				key: 'distance',
				label: 'Distance',
				plan: plan(shownTraining?.training?.total_distance),
				actual: actual(entry?.distance)
			},
			{
				key: 'core',
				label: 'Core',
				plan: plan(shownTraining?.training?.core_distance),
				actual: actual('-')
			},
			{
				key: 'time',
				label: 'Time',
				plan: plan(drawnTraining?.training?.total_time),
				actual: actual(entry?.time)
			},
			{
				key: 'heartrate',
				label: 'Heartrate',
				plan: plan('-'),
				actual: actual(entry?.avg_heartbeat)
			},
			{
				key: 'elevation',
				label: 'Elevation',
				plan: plan('-'),
				actual: actual(entry?.total_altitude)
			}
		];
		if (entry) rows.push({ key: 'rpe', label: 'RPE', plan: plan('-'), actual: entry.rpe });
		return rows;
	});

	return {
		get needsRating() {
			return needsRating;
		},
		get load() {
			return load;
		},
		get isTodayOrFuture() {
			return isTodayOrFuture;
		},
		get ratingSettled() {
			return ratingSettled;
		},
		get canMove() {
			return canMove;
		},
		get canDelete() {
			return canDelete;
		},
		get shownTraining() {
			return shownTraining;
		},
		get drawnTraining() {
			return drawnTraining;
		},
		get raceSeconds() {
			return raceSeconds;
		},
		get canSetRaceTime() {
			return canSetRaceTime;
		},
		get raceInit() {
			return raceInit;
		},
		get intelligence() {
			return intelligence;
		},
		get setupTraining() {
			return setupTraining;
		},
		get settings() {
			return settings;
		},
		get canShowSetup() {
			return canShowSetup;
		},
		get railChips() {
			return railChips;
		},
		get setupLoading() {
			return setupLoading;
		},
		get canUseTreadmillMode() {
			return canUseTreadmillMode;
		},
		get canToggleCooldown() {
			return canToggleCooldown;
		},
		get cooldownIndex() {
			return cooldownIndex;
		},
		get cooldownNeedsOwnRow() {
			return cooldownNeedsOwnRow;
		},
		get cooldownRemoved() {
			return cooldownRemoved;
		},
		get turnaround() {
			return turnaround;
		},
		get canChangeSession() {
			return canChangeSession;
		},
		get metricRows() {
			return metricRows;
		}
	};
}

export type SessionCardModel = ReturnType<typeof createSessionCardModel>;
