import type { ScheduledTraining } from '#lib/server/trenara/types.js';
import {
	applyRaceTarget,
	averagePace,
	nudgeTarget,
	raceTargetCookie,
	readRaceTargetCookie,
	splitClock,
	targetFactor,
	targetFor,
	type RaceTarget
} from '#lib/utils/race-target.js';

/**
 * The finish time a runner has chosen for their goal race, and the race card
 * as it is drawn for it (`#lib/utils/race-target` says why it exists at all).
 *
 * Owned by `training-details.svelte`, which creates one and hands the
 * redrawn session to everything beneath it. It never fetches and never
 * writes to the server: the target lives in a cookie on this device.
 */
export class RaceTargetStore {
	target = $state<RaceTarget | null>(null);

	/**
	 * Seeded from the cookie wherever there is one to read, and from what the
	 * page's load read otherwise — which is the server, drawing the card before
	 * there is a document. The load's copy is a snapshot of the request
	 * (agents.md §7), so in the browser the cookie itself wins: the card is
	 * remounted when the runner switches tabs, and the load's value would
	 * then be from before the last save.
	 */
	constructor(initial: RaceTarget | null = null) {
		this.target = typeof document !== 'undefined' ? readRaceTargetCookie(document.cookie) : initial;
	}

	/** The chosen time for this training, or null when none applies. */
	secondsFor(training: ScheduledTraining | null | undefined): number | null {
		return targetFor(training, this.target);
	}

	/** The training as the card should draw it. */
	shown<T extends ScheduledTraining | null>(training: T): T {
		if (!training) return training;
		return applyRaceTarget(training, this.secondsFor(training)) as T;
	}

	save(trainingId: number, seconds: number): void {
		this.#write({ trainingId, seconds: Math.round(seconds) });
	}

	reset(): void {
		this.#write(null);
	}

	#write(target: RaceTarget | null): void {
		this.target = target;
		if (typeof document === 'undefined') return;
		document.cookie = raceTargetCookie(target, location.protocol === 'https:');
	}
}

/** What the race-time dialog is opened with. */
export interface RaceTargetDraftInit {
	/** Trenara's own time for the race. */
	plannedSeconds: number;
	/** The coach's current forecast over the race's distance, if there is one. */
	forecastSeconds: number | null;
	/** The time already chosen, if any. */
	currentSeconds: number | null;
	/** The race's distance, in the unit its paces are in. */
	distance: number;
}

/**
 * The time being chosen in the dialog, before it is saved.
 *
 * Starts on the time already chosen; failing that on the forecast, which is
 * what a runner whose plan has drifted from their goal will usually want;
 * failing that on Trenara's own time. The three fields hold what was typed,
 * so a half-typed value is not rewritten under the cursor.
 */
export class RaceTargetDraft {
	readonly plannedSeconds: number;
	readonly forecastSeconds: number | null;
	readonly distance: number;

	h = $state(0);
	m = $state(0);
	s = $state(0);

	constructor(init: RaceTargetDraftInit) {
		this.plannedSeconds = init.plannedSeconds;
		this.forecastSeconds = init.forecastSeconds;
		this.distance = init.distance;
		this.use(init.currentSeconds ?? init.forecastSeconds ?? init.plannedSeconds);
	}

	/**
	 * Null for a field left empty or not a whole number — a number input
	 * hands back an empty value for that, which binds as null or NaN.
	 */
	seconds = $derived.by(() => {
		const parts = [this.h, this.m, this.s];
		if (parts.some((n) => typeof n !== 'number' || !Number.isInteger(n) || n < 0)) return null;
		if (this.m > 59 || this.s > 59) return null;
		return this.h * 3600 + this.m * 60 + this.s;
	});

	// Getters rather than `$derived` fields: they read the figures the
	// constructor sets, which a field initialiser would run before. Each is a
	// division or two over `seconds`, which is itself derived.

	/** Whether the time is one the card will draw (`targetFactor`). */
	get valid(): boolean {
		return this.seconds !== null && targetFactor(this.plannedSeconds, this.seconds) !== null;
	}

	/** Average pace over the race at this time, seconds per unit. */
	get pace(): number | null {
		return this.seconds === null ? null : averagePace(this.seconds, this.distance);
	}

	/** Against Trenara's time: positive is slower. */
	get difference(): number | null {
		return this.seconds === null ? null : this.seconds - this.plannedSeconds;
	}

	/** Whether the fields currently read as this time — for marking a preset as chosen. */
	is(seconds: number | null): boolean {
		return seconds !== null && this.seconds === Math.round(seconds);
	}

	use(seconds: number): void {
		const { h, m, s } = splitClock(seconds);
		this.h = h;
		this.m = m;
		this.s = s;
	}

	/** A second a unit faster (negative) or slower (positive). */
	nudge(deltaPerUnit: number): void {
		const from = this.seconds ?? this.plannedSeconds;
		this.use(nudgeTarget(from, this.distance, deltaPerUnit));
	}
}
