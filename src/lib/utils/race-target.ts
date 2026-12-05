import type { ScheduledTraining, Training, TrainingBlock } from '#lib/server/trenara/types.js';
import { equivalentSeconds, RIEGEL_EXPONENT } from './race-equivalent';
import { isRun } from './session-setup';
import { blockDistanceKm } from './treadmill-instructions';

/**
 * The finish time a runner has chosen for their goal race, kept on this device.
 *
 * Trenara builds the race-day session from the goal's target time, and that
 * target was set months ago: by race week the coach's own forecast can be
 * minutes away from it, and the splits on the race card are then splits for a
 * race the runner is not going to run. Trenara's API has no recorded way to
 * change a goal's time (see `docs/backend-api.md`), and changing it there
 * would rebuild the whole plan besides — so the chosen time stays here and the
 * race card is redrawn for it: every step's time, pace and speed scaled by one
 * factor, distances untouched, so the pacing plan keeps its shape.
 *
 * It lives in a cookie rather than `localStorage` so the server can draw the
 * race card with it (agents.md §7, "What the server cannot measure, it is
 * told") — on race morning the app opens on the race, and a card that showed
 * Trenara's splits and then swapped to the runner's after hydrating would be
 * the first thing they saw. It is a display preference and nothing more: it
 * names a training id and a number of seconds, is never sent to Trenara, and
 * is removed on logout and whenever the login page renders, as the offline
 * plan is.
 */
export interface RaceTarget {
	trainingId: number;
	/** Chosen finish time, in seconds. */
	seconds: number;
}

/** Read on the server by the dashboard's load, written in the browser. */
export const RACE_TARGET_COOKIE = 'race-target';

/**
 * Four months: long enough to cover a race chosen in advance, short enough
 * that a target for a race long gone does not sit on the device for a year.
 * A target for a training id that is no longer on screen does nothing anyway.
 */
const MAX_AGE_SECONDS = 120 * 24 * 60 * 60;

/** A finish time outside this is a typo, not a race. */
export const MIN_TARGET_SECONDS = 60;
export const MAX_TARGET_SECONDS = 24 * 60 * 60;

/**
 * How far from Trenara's plan a target may move, as a factor on its time.
 *
 * A guard against a slip of the thumb (2:58 typed as 0:58), set well past any
 * real change of mind on race week.
 */
export const MIN_FACTOR = 0.5;
export const MAX_FACTOR = 2;

const COOKIE_VALUE = /^(\d{1,12}):(\d{1,6})$/;

/**
 * The cookie's value as a target, or null for anything that is not exactly
 * `<training id>:<seconds>`. It is the browser's own word, but only in that
 * shape: anything else is ignored, never echoed.
 */
export function parseRaceTarget(value: string | null | undefined): RaceTarget | null {
	if (typeof value !== 'string') return null;
	const match = COOKIE_VALUE.exec(value);
	if (!match) return null;
	const trainingId = Number(match[1]);
	const seconds = Number(match[2]);
	if (!Number.isSafeInteger(trainingId) || trainingId <= 0) return null;
	if (seconds < MIN_TARGET_SECONDS || seconds > MAX_TARGET_SECONDS) return null;
	return { trainingId, seconds };
}

/** The target from a whole `document.cookie` string. */
export function readRaceTargetCookie(cookieHeader: string | null | undefined): RaceTarget | null {
	if (typeof cookieHeader !== 'string') return null;
	for (const part of cookieHeader.split(';')) {
		const [name, ...rest] = part.trim().split('=');
		if (name === RACE_TARGET_COOKIE) return parseRaceTarget(rest.join('='));
	}
	return null;
}

/**
 * The `document.cookie` assignment that keeps a target, or removes it when
 * `target` is null. Not `HttpOnly`, because the browser writes it; `Secure`
 * wherever the page itself is, which is everywhere but local dev.
 */
export function raceTargetCookie(target: RaceTarget | null, secure: boolean): string {
	const value = target ? `${Math.trunc(target.trainingId)}:${Math.round(target.seconds)}` : '';
	const age = target ? MAX_AGE_SECONDS : 0;
	return `${RACE_TARGET_COOKIE}=${value}; Path=/; Max-Age=${age}; SameSite=Lax${
		secure ? '; Secure' : ''
	}`;
}

/** Forget the target: the runner has signed out, or is about to. */
export function clearRaceTarget(): void {
	if (typeof document === 'undefined') return;
	document.cookie = raceTargetCookie(null, location.protocol === 'https:');
}

/**
 * Whether this is the goal race — the one session a target can apply to.
 *
 * `can_change_pacing_plan` is true on the goal race and on nothing else
 * (`session-setup.ts`), and the week's copy carries it as well as the
 * detail's, so the offline calendar can tell too.
 */
export function isGoalRace(training: ScheduledTraining | null | undefined): boolean {
	return (
		!!training &&
		training.can_change_pacing_plan === true &&
		isRun(training) &&
		(training.training?.total_time_in_sec ?? 0) > 0
	);
}

/** The target's seconds if it is for this training, else null. */
export function targetFor(
	training: ScheduledTraining | null | undefined,
	target: RaceTarget | null | undefined
): number | null {
	if (!training || !target || target.trainingId !== training.id) return null;
	return isGoalRace(training) ? target.seconds : null;
}

/** The factor a target scales Trenara's plan by, or null when it cannot. */
export function targetFactor(plannedSeconds: number, targetSeconds: number): number | null {
	if (!(plannedSeconds > 0) || !Number.isFinite(targetSeconds)) return null;
	const factor = targetSeconds / plannedSeconds;
	return factor >= MIN_FACTOR && factor <= MAX_FACTOR ? factor : null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A duration as Trenara writes one: `MM:SS` under the hour, `HH:MM:SS` from
 * it (`"20:45"`, `"01:05:28"`). Written by value rather than copied from the
 * old string, because a scaled step can cross the hour.
 */
export function trenaraClock(seconds: number): string {
	const total = Math.max(0, Math.round(seconds));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** A pace as Trenara writes one, `04:09`, from seconds per unit. */
export function trenaraPace(seconds: number): string {
	const total = Math.max(0, Math.round(seconds));
	return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

function clockToSeconds(clock: string): number {
	return clock.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}

const scaledPace = (clock: string, factor: number) => trenaraPace(clockToSeconds(clock) * factor);

/** Speed goes the other way: a slower target is a lower km/h. */
const scaledSpeed = (speed: string, factor: number) => (Number(speed) / factor).toFixed(2);

/**
 * One pass over a step's text, left to right, so a time and a pace that
 * happen to read the same (`"Run 1km in 04:09 (04:09 min/km)"`) are each
 * replaced as what they are rather than one of them twice.
 *
 * - a clock or a clock range followed by `min/km` or `min/mi` is a pace;
 * - a number or range followed by `km/h` or `mph` is a speed;
 * - any other clock is the step's own time when it reads as `oldTime`, and is
 *   left alone otherwise.
 */
const TOKENS =
	/(\d+:\d{2})(?:-(\d+:\d{2}))?(\s*min\/(?:km|mi))|(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?(\s*(?:km\/h|mph))|(\d+:\d{2}(?::\d{2})?)/g;

export function scaleStepText(
	text: string,
	factor: number,
	oldTime: string | null | undefined,
	newTime: string | null,
	exactPace: { old: string; new: string } | null = null
): string {
	return text.replace(
		TOKENS,
		(
			match,
			pace: string | undefined,
			paceTo: string | undefined,
			paceUnit: string | undefined,
			speed: string | undefined,
			speedTo: string | undefined,
			speedUnit: string | undefined,
			clock: string | undefined
		) => {
			if (pace && paceUnit !== undefined) {
				if (!paceTo && exactPace && pace === exactPace.old) return `${exactPace.new}${paceUnit}`;
				const range = paceTo ? `-${scaledPace(paceTo, factor)}` : '';
				return `${scaledPace(pace, factor)}${range}${paceUnit}`;
			}
			if (speed && speedUnit !== undefined) {
				const range = speedTo ? `-${scaledSpeed(speedTo, factor)}` : '';
				return `${scaledSpeed(speed, factor)}${range}${speedUnit}`;
			}
			if (clock && newTime !== null && clock === oldTime) return newTime;
			return match;
		}
	);
}

/** A `"04:09 min/km"`-style field with its clock part, or parts, scaled. */
function scalePaceField(value: string | null | undefined, factor: number) {
	return typeof value === 'string' ? scaleStepText(value, factor, null, null) : value;
}

/**
 * A distance step's pace, unrounded, when Trenara's own figure is its time
 * over its distance — as every captured distance step's is, to the second
 * (`20:45` over 5 km is `04:09`).
 *
 * Scaling the stored pace instead carries Trenara's rounding along and
 * multiplies it: 243.8 s/km is stored as 244, and 244 scaled to a 2:58 finish
 * over 42 km reads 04:15 where the race is run at 04:14. Anything that is not
 * plainly time over kilometres — a time-led rest, a mile account, a step
 * whose pace is a zone rather than a quotient — keeps the scaled figure.
 */
function unroundedPace(block: TrainingBlock): number | null {
	if (typeof block.pace_value !== 'number' || typeof block.time_in_sec !== 'number') return null;
	if (!/min\/km/.test(block.pace_unit ?? block.pace ?? '')) return null;
	const km = blockDistanceKm(block);
	if (!(km > 0)) return null;
	const pace = block.time_in_sec / km;
	return Math.abs(pace - block.pace_value) <= 1 ? pace : null;
}

const scaleNumber = (value: number | null | undefined, factor: number) =>
	typeof value === 'number' ? Math.round(value * factor) : value;

function scaleBlock(block: TrainingBlock, factor: number): TrainingBlock {
	if (block.blocks && block.blocks.length > 0) {
		return {
			...block,
			calc_time_in_sec: scaleNumber(block.calc_time_in_sec, factor),
			blocks: block.blocks.map((sub) => scaleBlock(sub, factor))
		};
	}

	const seconds = typeof block.time_in_sec === 'number' ? block.time_in_sec * factor : null;
	const newTime = seconds === null ? null : trenaraClock(seconds);
	const exact = unroundedPace(block);
	const paceSeconds = exact === null ? null : exact * factor;
	const exactPace =
		paceSeconds === null || typeof block.pace !== 'string'
			? null
			: { old: block.pace.split(' ')[0], new: trenaraPace(paceSeconds) };
	const rewrite = (text: string) => scaleStepText(text, factor, block.time, newTime, exactPace);

	return {
		...block,
		calc_time_in_sec: scaleNumber(block.calc_time_in_sec, factor),
		time_in_sec: seconds === null ? block.time_in_sec : Math.round(seconds),
		time_value: scaleNumber(block.time_value, factor),
		time: newTime ?? block.time,
		pace: typeof block.pace === 'string' ? rewrite(block.pace) : block.pace,
		pace_value:
			paceSeconds === null ? scaleNumber(block.pace_value, factor) : Math.round(paceSeconds),
		pace_range: scalePaceField(block.pace_range, factor),
		pace_range_value_min: scaleNumber(block.pace_range_value_min, factor),
		pace_range_value_max: scaleNumber(block.pace_range_value_max, factor),
		pace_per_hour: scalePaceField(block.pace_per_hour, factor),
		pace_per_hour_value:
			paceSeconds === null
				? scaleNumber(block.pace_per_hour_value, factor)
				: Math.round(paceSeconds),
		pace_per_hour_range: scalePaceField(block.pace_per_hour_range, factor),
		pace_per_hour_range_value_min: scaleNumber(block.pace_per_hour_range_value_min, factor),
		pace_per_hour_range_value_max: scaleNumber(block.pace_per_hour_range_value_max, factor),
		text: typeof block.text === 'string' ? rewrite(block.text) : block.text,
		text_pph: typeof block.text_pph === 'string' ? rewrite(block.text_pph) : block.text_pph
	};
}

/**
 * The race session redrawn for a chosen finish time, or the session itself
 * when there is nothing to apply.
 *
 * A copy, for display only: it is never handed to a store that writes, and
 * nothing in it reaches Trenara. Every duration and pace is multiplied by
 * `target / planned` and every speed divided by it; distances do not move.
 * The steps are rounded to the second each, so they can sum to a second or
 * two off the total — the total is the target exactly, which is the number
 * the runner chose. Trenara's own aggregates disagree with its blocks by a
 * second for the same reason (`Training` in `types.ts`).
 */
export function applyRaceTarget(
	training: ScheduledTraining,
	targetSeconds: number | null
): ScheduledTraining {
	const plan = training.training;
	if (targetSeconds === null || !plan) return training;
	const factor = targetFactor(plan.total_time_in_sec, targetSeconds);
	if (factor === null) return training;

	const target = Math.round(targetSeconds);
	const core = Math.round(plan.core_time_in_sec * factor);
	const scaled: Training = {
		...plan,
		blocks: plan.blocks.map((block) => scaleBlock(block, factor)),
		total_time_in_sec: target,
		total_time_value: target,
		total_time: trenaraClock(target),
		core_time_in_sec: core,
		core_time_value: core,
		core_time: trenaraClock(core)
	};
	return { ...training, training: scaled };
}

/**
 * The coach's forecast for the goal, over the race's own distance.
 *
 * `best_times.time_for_goal` is over the goal's distance, which is the race's
 * as a rule — but a goal written as 42.195 km and a session drawn as 42 km
 * would otherwise be compared as if they were one race. Where they differ by
 * more than a rounding, the forecast is carried across on the Riegel curve the
 * whole `best_times` block lies on (`race-equivalent.ts`).
 */
export function forecastForRace(
	forecastSeconds: number | null | undefined,
	goalKm: number | null | undefined,
	raceKm: number | null | undefined
): number | null {
	if (typeof forecastSeconds !== 'number' || !(forecastSeconds > 0)) return null;
	if (typeof goalKm !== 'number' || typeof raceKm !== 'number' || !(goalKm > 0 && raceKm > 0)) {
		return Math.round(forecastSeconds);
	}
	if (Math.abs(goalKm - raceKm) / goalKm <= 0.001) return Math.round(forecastSeconds);
	return Math.round(equivalentSeconds(forecastSeconds, goalKm, raceKm, RIEGEL_EXPONENT));
}

/** Average pace over the race, in seconds per km. */
export function averagePace(seconds: number, distanceKm: number): number | null {
	return distanceKm > 0 && seconds > 0 ? seconds / distanceKm : null;
}

/**
 * A finish time moved by a whole number of seconds per kilometre.
 *
 * Moves from the average pace rounded to the second, so repeated taps walk
 * through round paces (4:13, 4:14, …) rather than carrying a fraction along.
 */
export function nudgeTarget(seconds: number, distanceKm: number, deltaPerKm: number): number {
	const pace = averagePace(seconds, distanceKm);
	if (pace === null) return seconds;
	const next = Math.round(pace) + deltaPerKm;
	return Math.round(Math.max(1, next) * distanceKm);
}

/** Hours, minutes and seconds from a whole duration, for the dialog's fields. */
export function splitClock(seconds: number): { h: number; m: number; s: number } {
	const total = Math.max(0, Math.round(seconds));
	return { h: Math.floor(total / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 };
}
