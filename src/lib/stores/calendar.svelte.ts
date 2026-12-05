/**
 * Calendar store using Svelte 5 runes
 */

import { createContext, untrack } from 'svelte';
import type {
	Schedule,
	ScheduledTraining,
	StrengthTraining,
	Entry
} from '#lib/server/trenara/types.js';
import { fingerprint } from '#lib/utils/fingerprint.js';
import { stalenessReason } from '#lib/utils/revalidation.js';
import {
	dayKeyOf,
	formatDateString,
	getMonthTimestamps,
	mondayOf,
	toLocalDateString,
	weeksStillOpen
} from '#lib/utils/date.js';
import { entryLocalDate, mergeSchedule, type SchedulePayload } from '#lib/utils/schedule.js';
import { reconcileRatedEntries } from '#lib/utils/rated-locally.js';
import { buildOfflinePlan, type OfflinePlan } from '#lib/utils/offline-plan.js';
import { entryKind, matchDay } from '#lib/utils/entry-match.js';

export type CalendarDate = {
	year: number;
	month: number;
	day: number;
};

/** Whether the grid is showing a whole month or a single folded week. */
export type ViewMode = 'month' | 'week';

export type TrainingFilter = {
	type: 'run' | 'strength';
	day: number;
};

/**
 * `unplanned`: something was recorded on a day with no session of that kind
 * planned — a ride on a rest day. Not `completed`, which would claim a plan
 * was kept when there was none to keep.
 */
export type TrainingStatus = 'none' | 'scheduled' | 'completed' | 'missed' | 'unplanned';

export enum Tab {
	Training = 'training',
	Strength = 'strength',
	Nutrition = 'nutrition',
	Activities = 'activities'
}

export interface CalendarStoreOptions {
	/**
	 * Re-runs the page's own `load`, which is where the schedule for the month
	 * the page was opened on comes from — along with the goal and prediction
	 * cards beside the calendar. Supplied by the page; without it the store
	 * simply fetches every month itself.
	 */
	refreshPageData?: () => Promise<unknown>;
	/**
	 * The offline calendar (`src/routes/offline`): months come only from what
	 * is seeded with `setSchedule`, and nothing is ever fetched — a month that
	 * was not kept is an error the page draws, not a request. Nothing in the
	 * store writes upstream itself, so this closes the one door it has; the
	 * page draws no control that would call a mutation.
	 */
	readOnly?: boolean;
}

/** What a month that was not kept for offline use fails with. */
export class MonthNotSavedError extends Error {
	constructor() {
		super('This month is not saved on this device.');
		this.name = 'MonthNotSavedError';
	}
}

/**
 * How far back a refresh still asks about.
 *
 * The plan only ever changes ahead of the runner, so a finished week could in
 * principle be skipped outright. Completed runs are the exception: a watch that
 * syncs the next morning files an activity against yesterday, and a week that
 * had already been written off would never pick it up. A week's grace covers
 * that for the price of one extra request.
 */
export const REFRESH_LOOKBACK_DAYS = 7;

// ── Helpers (pure, no allocations on hot path) ──────────────

/** Extract YYYY-MM-DD from an ISO timestamp without creating a Date object. */
function isoToDateString(iso: string | null | undefined): string | null {
	return dayKeyOf(iso);
}

/** Build a cache key from a year and a 0-based month (YYYY-MM). */
function monthKeyOf(year: number, month: number): string {
	return `${year}-${String(month + 1).padStart(2, '0')}`;
}

/** Build a cache key from a Date (YYYY-MM). */
function monthKey(date: Date): string {
	return monthKeyOf(date.getFullYear(), date.getMonth());
}

/** `n` days on from `date`, at local midnight. */
function addDays(date: Date, days: number): Date {
	const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
	next.setDate(next.getDate() + days);
	return next;
}

/** The 1st of `date`'s month, at local midnight. */
function firstOfMonth(date: Date): Date {
	return new Date(date.getFullYear(), date.getMonth(), 1);
}

/** Whether `to` is ahead of `from` (1), behind it (-1), or the same (0). */
function stepSign(from: Date, to: Date): -1 | 0 | 1 {
	if (to.getTime() > from.getTime()) return 1;
	if (to.getTime() < from.getTime()) return -1;
	return 0;
}

/** Monday-first index of a date's weekday: Monday 0 … Sunday 6. */
function weekdayIndex(date: Date): number {
	return (date.getDay() + 6) % 7;
}

function isSameDay(a: Date, b: Date): boolean {
	return (
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate()
	);
}

function emptySchedule(): Schedule {
	return {
		id: 0,
		start_day: 0,
		start_day_long: '',
		training_week: 0,
		type: 'other',
		trainings: [],
		strength_trainings: [],
		entries: []
	};
}

// ── Status index type ───────────────────────────────────────

type StatusIndex = {
	scheduledRuns: Set<string>;
	completedRuns: Set<string>;
	/** Days with no session planned and something other than strength recorded. */
	unplannedRuns: Set<string>;
	scheduledStrength: Set<string>;
	completedStrength: Set<string>;
	/** Days with a strength entry and no strength session planned. */
	unplannedStrength: Set<string>;
};

/** Build O(1) lookup sets from a schedule. Called once per schedule change. */
function buildStatusIndex(schedule: Schedule): StatusIndex {
	const scheduledRuns = new Set<string>();
	const completedRuns = new Set<string>();
	const unplannedRuns = new Set<string>();
	const scheduledStrength = new Set<string>();
	const completedStrength = new Set<string>();
	const unplannedStrength = new Set<string>();

	// A row the API sent without a readable date is skipped. It cannot be drawn
	// in any cell anyway, and reaching into it used to throw here — taking the
	// whole month down over one malformed row.
	const trainingsByDay = new Map<string, ScheduledTraining[]>();
	for (const t of schedule.trainings ?? []) {
		const day = isoToDateString(t.day_long);
		if (!day) continue;
		scheduledRuns.add(day);
		const list = trainingsByDay.get(day);
		if (list) list.push(t);
		else trainingsByDay.set(day, [t]);
	}
	for (const s of schedule.strength_trainings ?? []) {
		const day = isoToDateString(s.day);
		if (day) scheduledStrength.add(day);
	}
	const entriesByDay = new Map<string, Entry[]>();
	for (const e of schedule.entries ?? []) {
		const d = entryLocalDate(e.start_time);
		if (!d) continue;
		const list = entriesByDay.get(d);
		if (list) list.push(e);
		else entriesByDay.set(d, [e]);
	}

	// A planned day is done when its session was paired with what the runner
	// did — `matchDay` decides that, the same way the day's own card does, so a
	// session swapped to a ride and ridden reads as done. It used to count any
	// entry typed `run`, which left the ride's day marked missed. A day with no
	// session that still has something recorded on it is `unplanned`, not done:
	// it has its own colour, so a rest day the runner trained on is not drawn
	// as a plan kept. Strength follows the same rule against strength sessions.
	for (const [day, entries] of entriesByDay) {
		const planned = trainingsByDay.get(day);
		const { byTraining, unmatched } = matchDay(planned ?? [], entries, scheduledStrength.has(day));
		if (byTraining.size > 0) {
			completedRuns.add(day);
		} else if (!planned && unmatched.some((e) => entryKind(e) !== 'strength')) {
			unplannedRuns.add(day);
		}
		if (entries.some((e) => entryKind(e) === 'strength')) {
			(scheduledStrength.has(day) ? completedStrength : unplannedStrength).add(day);
		}
	}

	return {
		scheduledRuns,
		completedRuns,
		unplannedRuns,
		scheduledStrength,
		completedStrength,
		unplannedStrength
	};
}

// ── Entry date cache ────────────────────────────────────────

/** Pre-compute date strings for all entries so filters don't re-parse. */
function buildEntryDateCache(entries: Entry[]): Map<Entry, string | null> {
	const map = new Map<Entry, string | null>();
	for (const e of entries) {
		map.set(e, entryLocalDate(e.start_time));
	}
	return map;
}

// ── Month cache ─────────────────────────────────────────────

/**
 * What is kept per visited month.
 *
 * The fingerprint is the point of it: a background refresh that comes back
 * with the very same week is the common case, and swapping the schedule
 * anyway would rebuild every index and re-render the grid for nothing.
 */
type CachedMonth = {
	schedule: Schedule;
	fingerprint: string;
	/** From the API response, for a conditional request next time. */
	etag: string | null;
	fetchedAt: number;
	/**
	 * How many times this month has been changed here rather than fetched.
	 *
	 * A mutation answers with the changed session and the store seats it
	 * immediately — but a background refresh may already have been in flight
	 * when that happened, and its answer predates the change. Seated, it takes
	 * the change back off the screen: the rating prompt returns on a session
	 * the runner has just rated, which reads as the rating having been lost.
	 *
	 * So a request notes this count before it leaves, and its answer is dropped
	 * if the count has moved by the time it lands. A counter rather than a
	 * timestamp because `Date.now()` cannot separate a request that left just
	 * before a change from one that left just after: inside one millisecond
	 * both compare equal, and the second is the one that must be seated.
	 */
	editSeq?: number;
	/**
	 * Set when the plan changed somewhere other than here.
	 *
	 * A session moved to another day is not a session edited in place: the
	 * server reworks the schedule around it, and what comes back can land in a
	 * month the runner is not looking at. Every month held here is therefore
	 * suspect afterwards, and this says so — the copy is still good enough to
	 * draw while the real answer is on its way, but it must not be served as if
	 * it were current.
	 *
	 * Cleared by the next answer that is allowed to seat, which is any of them
	 * that left after the change (see `editSeq`).
	 */
	stale?: boolean;
};

// ─────────────────────────────────────────────────────────────

export function createCalendarStore(initialDate: Date, options: CalendarStoreOptions = {}) {
	// Core state
	let currentDate = $state(initialDate);
	let selectedDate = $state<CalendarDate | null>(null);
	let schedule = $state<Schedule | null>(null);
	let isLoading = $state(false);
	let error = $state<Error | null>(null);

	/**
	 * Month grid, or the one week folded out of it.
	 *
	 * The week is held as its Monday rather than as a row of the month grid,
	 * because a week does not belong to a month: fold on the 31st and the six
	 * days after it are next month's, and they have to be on screen — and
	 * carrying their training dots — all the same.
	 */
	let viewMode = $state<ViewMode>('month');
	let weekAnchor = $state<Date>(mondayOf(initialDate));

	/**
	 * Whether the runner has used the fold arrow themselves.
	 *
	 * Once they have, the screen size stops having an opinion: a window dragged
	 * across the breakpoint, or a phone turned on its side, must not undo the
	 * view they just asked for.
	 */
	let viewModeChosen = $state(false);

	/**
	 * Which way the view last stepped: 1 forward, -1 back, 0 for a move that is
	 * neither — the opening month, a fold, a jump to today's week.
	 *
	 * Only the grid reads it, and only to decide which edge to bring the new
	 * period in from. Nothing about what is shown depends on it, so a stale or
	 * zeroed value costs an animation and nothing else.
	 */
	let navigationDirection = $state<-1 | 0 | 1>(0);

	/**
	 * Today, as the store understands it.
	 *
	 * Held as state rather than read from `new Date()` on demand because the
	 * page is expected to outlive the day: at midnight the highlighted cell and
	 * every "scheduled or missed?" verdict have to move on, and they only will
	 * if the thing they read from can change.
	 */
	let today = $state(initialDate);

	/** A refresh happening underneath the UI, as opposed to one blocking it. */
	let isRevalidating = $state(false);
	/**
	 * That same refresh as something to wait on.
	 *
	 * Plain, not `$state`: nothing renders from it. It is here so a forced
	 * refresh can queue behind a background one instead of being dropped for
	 * arriving second — see `revalidate`.
	 */
	let inFlight: Promise<void> | null = null;
	let lastUpdatedAt = $state<number | null>(null);

	/**
	 * Bumped only when the schedule on screen genuinely changed — not on every
	 * refresh that confirmed it. Anything derived from the plan but fetched
	 * separately, nutrition advice above all, can hang its own cache off this.
	 */
	let scheduleRevision = $state(0);

	// ── Month schedule cache (avoids re-fetching visited months) ──
	const scheduleCache = new Map<string, CachedMonth>();

	/**
	 * Month fetches started by `prefetchMonth` and not yet settled, by month
	 * key, so a second ask for the same month joins the first. Bounded by what
	 * can be in flight at once: the months either side of one week.
	 */
	const monthsInFlight = new Map<string, Promise<void>>();

	/**
	 * Bumped whenever the cache is written to, so anything derived from a month
	 * other than the one on screen — the neighbouring month a folded week reaches
	 * into — re-runs when that month arrives. The Map itself is not reactive.
	 */
	let cacheRevision = $state(0);

	/**
	 * Untracked on the way in: the increment reads the counter as well as writing
	 * it, and the effect that hands the page's schedule down calls through to
	 * here — a tracked read would make that effect its own trigger.
	 */
	function bumpCacheRevision() {
		cacheRevision = untrack(() => cacheRevision) + 1;
	}

	// ── Pre-computed status index (rebuilt when schedule changes) ──
	const statusIndex = $derived<StatusIndex | null>(schedule ? buildStatusIndex(schedule) : null);

	// ── Pre-computed entry date cache ─────────────────────────────
	const entryDates = $derived<Map<Entry, string | null>>(
		buildEntryDateCache(schedule?.entries ?? [])
	);

	/**
	 * The plan worth keeping on this device for when there is no connection
	 * (`#lib/utils/offline-plan`): this month and, when it is held, the next —
	 * so the last days of a month still show what comes after them.
	 *
	 * By today rather than by the month on screen: paging back to March must
	 * not replace the kept plan with March. A month marked `stale` is left out,
	 * since it is the copy from before a change the runner just made; until it
	 * is read again the plan kept last time stands. `lastUpdatedAt` is read so a
	 * 304, which re-stamps `fetchedAt` without touching the cache revision,
	 * still moves the time the offline banner shows.
	 */
	const offlinePlan = $derived.by<OfflinePlan | null>(() => {
		void cacheRevision;
		void lastUpdatedAt;
		// Without this month there is no "today" to show, and a plan of next
		// month alone would read as a rest week until the 1st.
		const thisMonth = scheduleCache.get(monthKey(today));
		if (!thisMonth || thisMonth.stale) return null;

		const nextKey = monthKey(new Date(today.getFullYear(), today.getMonth() + 1, 1));
		const nextMonth = scheduleCache.get(nextKey);
		return buildOfflinePlan([
			{ month: monthKey(today), schedule: thisMonth.schedule, fetchedAt: thisMonth.fetchedAt },
			...(nextMonth && !nextMonth.stale
				? [{ month: nextKey, schedule: nextMonth.schedule, fetchedAt: nextMonth.fetchedAt }]
				: [])
		]);
	});

	// Derived: selected date as formatted string
	const selectedDateString = $derived(
		selectedDate
			? `${selectedDate.year}-${String(selectedDate.month + 1).padStart(2, '0')}-${String(selectedDate.day).padStart(2, '0')}`
			: null
	);

	// Derived: filtered trainings for selected date
	const filteredTrainings = $derived(
		schedule?.trainings?.filter(
			(training: ScheduledTraining) => training.day_long === selectedDateString
		) ?? []
	);

	// Derived: filtered strength trainings for selected date
	const filteredStrengthTrainings = $derived(
		schedule?.strength_trainings?.filter(
			(training: StrengthTraining) => training.day === selectedDateString
		) ?? []
	);

	// Derived: month grid data
	const monthData = $derived.by(() => {
		const year = currentDate.getFullYear();
		const month = currentDate.getMonth();

		const firstDayOfMonth = new Date(year, month, 1).getDay();
		const isSunday = firstDayOfMonth === 0;
		const offsetAtStart = isSunday ? firstDayOfMonth + 6 : firstDayOfMonth - 1;

		let daysInCurrentMonthWithOffset = new Date(year, month + 1, 0).getDate() + firstDayOfMonth - 1;
		if (isSunday) {
			daysInCurrentMonthWithOffset += 7;
		}
		const offsetAtEnd = daysInCurrentMonthWithOffset % 7;

		const daysInMonthWithOffset = Array.from(
			{ length: daysInCurrentMonthWithOffset },
			(_, i) => i + 1
		);

		return {
			daysInMonthWithOffset,
			firstDayOfMonth,
			offsetAtStart,
			offsetAtEnd
		};
	});

	// Derived: the seven days of the folded week, Monday first.
	const weekDays = $derived.by<CalendarDate[]>(() => {
		const monday = weekAnchor;
		return Array.from({ length: 7 }, (_, i) => {
			const date = addDays(monday, i);
			return { year: date.getFullYear(), month: date.getMonth(), day: date.getDate() };
		});
	});

	/**
	 * Status lookups for the months the folded week reaches into.
	 *
	 * The month on screen is served by `statusIndex` off the live schedule; this
	 * covers the days either side of a week that straddles two months, which come
	 * from whatever that month left in the cache.
	 */
	const weekStatusIndexes = $derived.by<Map<string, StatusIndex>>(() => {
		const indexes = new Map<string, StatusIndex>();
		if (viewMode !== 'week') return indexes;

		// Read so the map is rebuilt when a neighbouring month lands in the cache.
		void cacheRevision;

		for (const day of weekDays) {
			const key = monthKeyOf(day.year, day.month);
			if (indexes.has(key)) continue;
			const cached = scheduleCache.get(key);
			if (cached) indexes.set(key, buildStatusIndex(cached.schedule));
		}
		return indexes;
	});

	// Derived: every entry recorded on the selected date — uses cached dates
	const selectedDayEntries = $derived(
		schedule?.entries?.filter((entry: Entry) => {
			if (!selectedDateString) return false;
			return entryDates.get(entry) === selectedDateString;
		}) ?? []
	);

	/** The selected day's entries, paired with its sessions (`#lib/utils/entry-match`). */
	const selectedDayMatch = $derived(
		matchDay(filteredTrainings, selectedDayEntries, filteredStrengthTrainings.length > 0)
	);

	/**
	 * Which of the day's sessions is on screen, remembered with the day it was
	 * picked on so that choosing another day starts again at its first.
	 *
	 * A day can hold two sessions — a double day, or a session moved onto a
	 * day that had one — and the panel used to draw `filteredTrainings[0]`
	 * only: the second, and whatever was recorded against it, could not be
	 * reached at all. Its activity was not "unmatched" either (the matcher
	 * paired it with the second session), so it did not reach the Activities
	 * tab; it was simply invisible.
	 */
	let sessionPick = $state<{ day: string | null; index: number }>({ day: null, index: 0 });

	const selectedSessionIndex = $derived.by(() => {
		const index = sessionPick.day === selectedDateString ? sessionPick.index : 0;
		return Math.min(index, Math.max(filteredTrainings.length - 1, 0));
	});

	/** The session the panel draws: the day's first unless another was picked. */
	const selectedTraining = $derived<ScheduledTraining | null>(
		filteredTrainings[selectedSessionIndex] ?? null
	);

	/**
	 * What the runner did for the session on screen, whatever the activity —
	 * a ride for a session swapped to a ride. `null` when the day has no
	 * session or it was not done.
	 */
	const selectedEntry = $derived.by<Entry | null>(() => {
		const training = selectedTraining;
		return training ? (selectedDayMatch.byTraining.get(training.id) ?? null) : null;
	});

	/**
	 * Everything recorded on the selected day that no session claimed: a second
	 * run, a swim, a ride on a rest day. Drawn on the Activities tab; before it
	 * existed these were read from Trenara and shown nowhere.
	 */
	const selectedActivities = $derived(selectedDayMatch.unmatched);

	// Derived: entries filtered for selected date (strength) — uses cached dates
	const selectedStrengthEntries = $derived(
		schedule?.entries?.filter((entry: Entry) => {
			if (!selectedDateString) return false;
			return entryDates.get(entry) === selectedDateString && entry.type === 'strength';
		}) ?? []
	);

	// Training status — O(1) lookups via pre-computed Sets

	/** Whichever index speaks for a given month: the live one, or the cache. */
	function indexForMonth(year: number, month: number): StatusIndex | null {
		if (year === currentDate.getFullYear() && month === currentDate.getMonth()) {
			return statusIndex;
		}
		// The neighbouring month's own copy once it has arrived. Until then, the
		// weeks in hand: Trenara's weeks run Monday to Sunday, so the month the
		// page loaded already holds the days of a week that crosses the turn of
		// the month. Looking only in the neighbour's cache left those days bare
		// until it had been fetched — and on the server, which now draws a phone's
		// week folded and can fetch nothing, they would have stayed bare in the
		// first paint.
		return weekStatusIndexes.get(monthKeyOf(year, month)) ?? statusIndex;
	}

	/**
	 * Status for an absolute day, whichever month it belongs to.
	 *
	 * A day outside the month on screen only comes up in the folded week view,
	 * and only resolves once that month has been fetched — until then it reads
	 * as 'none', the same as a day with nothing planned.
	 */
	function getTrainingStatusForDay(
		date: CalendarDate,
		type: TrainingFilter['type']
	): TrainingStatus {
		const index = indexForMonth(date.year, date.month);
		if (!index) return 'none';

		const calendarDate = formatDateString(date.year, date.month, date.day);

		const targetDate = new Date(date.year, date.month, date.day);
		const isToday = isSameDay(targetDate, today);
		const isPast = targetDate < today && !isToday;

		if (type === 'strength') {
			if (index.completedStrength.has(calendarDate)) return 'completed';
			if (index.scheduledStrength.has(calendarDate)) return isPast ? 'missed' : 'scheduled';
			if (index.unplannedStrength.has(calendarDate)) return 'unplanned';
			return 'none';
		}

		if (index.completedRuns.has(calendarDate)) return 'completed';
		if (index.scheduledRuns.has(calendarDate)) return isPast ? 'missed' : 'scheduled';
		if (index.unplannedRuns.has(calendarDate)) return 'unplanned';
		return 'none';
	}

	/** Status for a day of the month on screen, by day number. */
	function getTrainingStatusForDate(filter: TrainingFilter): TrainingStatus {
		return getTrainingStatusForDay(
			{
				year: currentDate.getFullYear(),
				month: currentDate.getMonth(),
				day: filter.day
			},
			filter.type
		);
	}

	function hasTrainingEntriesForDate(filter: TrainingFilter): boolean {
		return getTrainingStatusForDate(filter) !== 'none';
	}

	// Actions
	function setSelectedDate(date: CalendarDate | null) {
		selectedDate = date;
	}

	/**
	 * Move the store's idea of "today" on, if the clock has left it behind.
	 *
	 * Returns whether it moved, so a caller waking up after midnight can treat
	 * that as reason enough to go and ask the server for the plan again.
	 */
	function syncToday(now: Date = new Date()): boolean {
		if (isSameDay(today, now)) return false;
		today = now;
		return true;
	}

	/**
	 * Put a freshly fetched month into the cache, and on screen if it is the one
	 * being looked at.
	 *
	 * Unchanged payloads stop here: the fingerprint matches, the cache entry is
	 * refreshed so the next conditional request has something to send, and the
	 * schedule the UI is deriving from is left exactly as it was.
	 */
	function commitSchedule(
		key: string,
		next: Schedule,
		etag: string | null = null,
		/**
		 * The month's `editSeq` when the request that produced `next` left.
		 * Omitted by callers that are not answering a request — the page's own
		 * seed — which are always seated.
		 */
		seenEditSeq?: number
	): boolean {
		const previous = scheduleCache.get(key);
		const editSeq = previous?.editSeq ?? 0;

		// The month changed here while this was in flight, so the answer cannot
		// know about the change. Dropped rather than merged: `lastUpdatedAt` is
		// left where it was, which is what has the revalidation trigger come
		// back for an answer that does know.
		if (seenEditSeq !== undefined && seenEditSeq !== editSeq) return false;

		// A read that has not caught up with a rating this browser already made
		// — a stale instance, an upstream that has not propagated the write yet
		// — gets that rating patched back in rather than shown as lost. See
		// `rated-locally.ts`.
		const reconciled: Schedule = { ...next, entries: reconcileRatedEntries(next.entries) };

		const print = fingerprint(reconciled);
		const changed = !previous || previous.fingerprint !== print;
		const fetchedAt = Date.now();

		// Unchanged: keep the object already in hand, so the identity every
		// derived index is keyed on survives the refresh.
		const kept = changed ? reconciled : previous.schedule;

		scheduleCache.set(key, {
			schedule: kept,
			fingerprint: print,
			etag: etag ?? (changed ? null : previous.etag),
			fetchedAt,
			editSeq
		});
		bumpCacheRevision();

		if (key !== monthKey(currentDate)) return changed;

		lastUpdatedAt = fetchedAt;
		if (changed || schedule === null) {
			schedule = kept;
			scheduleRevision += 1;
		}
		return changed;
	}

	/**
	 * Seed the store with a schedule the page already had.
	 *
	 * `forMonth` says which month it covers. Without it the schedule is taken to
	 * be for the month on screen; with it, a schedule that arrives for a month
	 * the user has since paged away from is filed in the cache instead of
	 * replacing what they are looking at.
	 */
	function setSchedule(newSchedule: Schedule, forMonth?: Date) {
		// Untracked, and this is load-bearing rather than tidiness.
		//
		// The page hands its schedule down from an effect, and `commitSchedule`
		// reads the very state it writes — `schedule`, `scheduleRevision`,
		// `currentDate`. Tracked, that effect takes the store's own schedule as a
		// dependency and becomes its own undo: a refresh seats the month that
		// came back, the write wakes the effect, and the effect puts the page's
		// original schedule straight back. The plan on screen is then whatever
		// the last page load said, and *nothing* can move it — not a session
		// moved to another day, not the refresh button — short of loading the
		// page again.
		//
		// `bumpCacheRevision` untracks its own read for the same reason; this is
		// the rest of that argument.
		untrack(() => commitSchedule(monthKey(forMonth ?? currentDate), newSchedule));
	}

	/**
	 * A list with one member swapped for a newer copy of itself, or `null` when
	 * the list does not hold it.
	 *
	 * `null` rather than the list unchanged, so a caller can tell "nothing to
	 * do" from "done" without comparing: a month that does not hold the member
	 * is left alone, rather than rewritten and re-fingerprinted for nothing.
	 */
	function withReplaced<T extends { id: number }>(items: T[] | undefined, updated: T): T[] | null {
		if (!items?.some((item) => item.id === updated.id)) return null;
		return items.map((item) => (item.id === updated.id ? updated : item));
	}

	/**
	 * Seat one changed member in every month that holds it.
	 *
	 * Every month, not only the one on screen. A week that straddles the turn of
	 * a month is fetched with both months, so its sessions sit in two cache
	 * entries at once — and patching only the month on screen left the other
	 * copy as it was. Stepping into that month is served from its cache without
	 * a refetch, so a session rated on the 31st was asked about again on the
	 * 1st. The same goes for an answer that lands after the runner has paged
	 * away: the month that holds the member takes it, rather than nobody.
	 *
	 * `swap` answers `null` for a schedule that does not hold the member (see
	 * `withReplaced`), and that month is left exactly as it was.
	 *
	 * Each month changed bumps its `editSeq`, so a refresh already in flight for
	 * it is dropped on arrival rather than taking the change back. `fetchedAt`
	 * is carried over rather than reset — the week was not refetched, and
	 * pretending otherwise would postpone the next revalidation.
	 */
	function commitReplacement(swap: (from: Schedule) => Schedule | null) {
		const onScreen = monthKey(currentDate);

		const seat = (key: string, next: Schedule) => {
			const previous = scheduleCache.get(key);
			scheduleCache.set(key, {
				schedule: next,
				fingerprint: fingerprint(next),
				etag: null,
				fetchedAt: previous?.fetchedAt ?? Date.now(),
				editSeq: (previous?.editSeq ?? 0) + 1
			});
		};

		// The month on screen from the schedule being served, which the cache
		// entry for it holds too — but the served one is what the UI derives from.
		const shown = schedule ? swap(schedule) : null;
		if (shown) {
			schedule = shown;
			scheduleRevision += 1;
			seat(onScreen, shown);
		}

		for (const [key, cached] of scheduleCache) {
			if (key === onScreen) continue;
			const next = swap(cached.schedule);
			if (next) seat(key, next);
		}

		bumpCacheRevision();
	}

	/**
	 * Swap one training for a newer copy of itself.
	 *
	 * Every session mutation hands back the complete training, so changing the
	 * terrain or swapping the workout does not need the week refetching — but it
	 * does need the week updating, or the calendar goes on showing the distance,
	 * title and colour the session had before.
	 */
	function replaceTraining(updated: ScheduledTraining) {
		commitReplacement((from) => {
			const trainings = withReplaced(from.trainings, updated);
			return trainings ? { ...from, trainings } : null;
		});
	}

	/**
	 * Swap one completed entry for a newer copy of itself.
	 *
	 * The same move as `replaceTraining` against the other half of the week —
	 * the plan and what was actually run are two lists in one payload, with ids
	 * from different spaces, so which list is being patched is the whole of the
	 * difference.
	 *
	 * Rating a session answers with the whole entry — `rpe` set and
	 * `ask_feedback` retired — so the rating lands on the calendar without a
	 * refetch, which on this app is five or six upstream requests for a month
	 * the runner is already looking at.
	 */
	function replaceEntry(updated: Entry) {
		commitReplacement((from) => {
			const entries = withReplaced(from.entries, updated);
			return entries ? { ...from, entries } : null;
		});
	}

	/**
	 * The plan itself changed on the server — a session moved to another day,
	 * one deleted, one added.
	 *
	 * These are not the per-session edits `replaceTraining` seats. Trenara
	 * reworks the schedule around them, so the answer is a whole week rather
	 * than one training, and it can fall in a month the runner is not looking
	 * at: move Monday's session to the 2nd of next month and *two* months are
	 * now wrong, only one of which is on screen.
	 *
	 * So every month held is marked, and the mark does two things. It bumps
	 * `editSeq`, which drops any answer already in flight — those left before
	 * the change and cannot carry it, and seated they would quietly put the old
	 * plan back. And it sets `stale`, so a month reached later is fetched again
	 * instead of being served from a copy that predates the change; without it
	 * the destination month goes on showing the session on its old day until the
	 * page is reloaded.
	 *
	 * The stored etag goes with them: it describes the copy from before the
	 * change, and offering it would invite a 304 confirming exactly what is no
	 * longer true.
	 */
	function markPlanChanged(): void {
		for (const [key, cached] of scheduleCache) {
			scheduleCache.set(key, {
				...cached,
				etag: null,
				stale: true,
				editSeq: (cached.editSeq ?? 0) + 1
			});
		}
		bumpCacheRevision();
	}

	/** The oldest day a refresh still asks the server about. */
	function lookbackFrom(): Date {
		const from = new Date(today.getFullYear(), today.getMonth(), today.getDate());
		from.setDate(from.getDate() - REFRESH_LOOKBACK_DAYS);
		return from;
	}

	/** Whether every week of a month finished before the lookback — nothing left to ask. */
	function isSettled(date: Date): boolean {
		return weeksStillOpen(getMonthTimestamps(date), lookbackFrom()).anchors.length === 0;
	}

	/** One month, straight from the API. Throws; callers decide what that means. */
	async function fetchMonth(
		date: Date,
		{
			conditional,
			from,
			fresh = false
		}: { conditional: boolean; from: Date | null; fresh?: boolean }
	): Promise<{ payload: SchedulePayload; etag: string | null } | null> {
		if (options.readOnly) throw new MonthNotSavedError();

		const cached = scheduleCache.get(monthKey(date));
		const headers: Record<string, string> = {};
		if (conditional && cached?.etag) {
			headers['If-None-Match'] = cached.etag;
		}

		// The day, not the instant: the server reads the month out of this in
		// UTC, and the instant of local midnight on the 1st is still the month
		// before there for anyone east of Greenwich.
		const params = new URLSearchParams({ date: toLocalDateString(date) });
		if (from) {
			params.set('from', toLocalDateString(from));
		}
		// Weeks are held for a minute on the server to stay inside Trenara's
		// rate limit. Someone who pressed refresh is entitled to go past that,
		// for the same reason they are entitled to skip the conditional request.
		if (fresh) {
			params.set('fresh', '1');
		}

		const response = await fetch(`/api/v1/schedule?${params}`, { headers });

		// Nothing moved — the server recognised the fingerprint we sent.
		if (response.status === 304) return null;

		if (!response.ok) {
			throw new Error(`Failed to load schedule: ${response.statusText}`);
		}

		return {
			payload: (await response.json()) as SchedulePayload,
			etag: response.headers?.get?.('etag') ?? null
		};
	}

	/**
	 * Fetch a month without anyone noticing.
	 *
	 * Failures are swallowed on purpose: what is on screen came from somewhere
	 * and is still the best answer available, so a refresh that could not reach
	 * the server should leave it alone rather than replace a plan with an error.
	 */
	async function revalidateMonth(
		date: Date,
		{ full = false }: { full?: boolean } = {}
	): Promise<void> {
		// A month whose every week is over cannot have moved. Say nothing to
		// the server about it at all.
		if (isSettled(date)) return;

		const key = monthKey(date);
		const cached = scheduleCache.get(key);
		// Noted as the request leaves; see `CachedMonth.editSeq`.
		const seenEditSeq = cached?.editSeq ?? 0;

		// A month the plan changed under is asked the same way a forced refresh
		// asks: the whole of it, unconditionally, and past the server's own
		// minute-long hold on a week. Everything softer risks being answered
		// with the copy that is already known to be wrong.
		const wholeMonth = full || (cached?.stale ?? false);

		try {
			const result = await fetchMonth(date, {
				conditional: !wholeMonth,
				fresh: wholeMonth,
				// Only worth asking for part of a month when there is a whole one
				// already in hand for the answer to be grafted onto. A forced
				// refresh asks for all of it, since it is the button people press
				// when they think something is wrong.
				from: wholeMonth || !cached ? null : lookbackFrom()
			});

			if (!result) {
				// Same guard as `commitSchedule`, for the answer with no body: a
				// 304 earned by an etag from before a change confirms the copy
				// from before the change, and taking it would clear `stale` and
				// re-stamp `fetchedAt` on a month that is still wrong.
				const current = scheduleCache.get(key);
				if (current && (current.editSeq ?? 0) === seenEditSeq) {
					scheduleCache.set(key, { ...current, stale: false, fetchedAt: Date.now() });
					if (key === monthKey(currentDate)) lastUpdatedAt = Date.now();
				}
				return;
			}

			const { covered_from: coveredFrom, ...incoming } = result.payload;
			const next =
				coveredFrom && cached ? mergeSchedule(cached.schedule, incoming, coveredFrom) : incoming;

			commitSchedule(key, next, result.etag, seenEditSeq);
		} catch {
			// Keep what we have.
		}
	}

	/**
	 * Go and check everything, without taking the UI away from the runner.
	 *
	 * The month on screen is fetched here whichever month it is, and only for
	 * the weeks that can still change. `refreshPageData` runs alongside for
	 * everything else the page is showing — it must not fetch the schedule
	 * itself, or the trimming here buys nothing.
	 */
	async function revalidate({ force = false }: { force?: boolean } = {}): Promise<void> {
		// Two background checks want the same answer, so the second joins the
		// first rather than asking again.
		if (!force && isRevalidating) return inFlight ?? undefined;

		// A forced one cannot join it. Whatever forced it — the refresh button,
		// a session just moved — happened after the request in flight left, so
		// that request's answer cannot carry it, and dropping the forced call on
		// the floor is how a change stays invisible until the page is reloaded.
		// Queued behind instead: both answers arrive, and the one that left
		// before the change is dropped on the way in (see `CachedMonth.editSeq`).
		if (inFlight) await inFlight.catch(() => {});

		isRevalidating = true;
		const run = (async () => {
			await Promise.all([
				options.refreshPageData?.().catch(() => {}),
				revalidateMonth(new Date(currentDate), { full: force }),
				// A folded week that straddles the turn of a month is showing days
				// out of the month next door, so that one has to be checked too or
				// half the row goes stale.
				...spilloverMonths().map((date) => revalidateMonth(date, { full: force }))
			]);
		})();
		inFlight = run;

		// Cleared however it ends, and only if nothing has taken its place since.
		const settle = () => {
			isRevalidating = false;
			if (inFlight === run) inFlight = null;
		};
		run.then(settle, settle);

		return run;
	}

	/**
	 * The plan changed on the server, so go and get it — and treat every month
	 * held as suspect until it has been.
	 *
	 * This is what a move, a delete or an added session calls, rather than
	 * `refresh` on its own: the refresh alone would fetch the month on screen
	 * and leave the destination month sitting in the cache, still showing the
	 * session where it used to be.
	 */
	async function planChanged(): Promise<void> {
		markPlanChanged();
		await revalidate({ force: true });
	}

	/** The months the folded week reaches into, other than the one on screen. */
	function spilloverMonths(): Date[] {
		if (viewMode !== 'week') return [];

		const seen = new Set([monthKey(currentDate)]);
		const months: Date[] = [];
		for (const day of weekDays) {
			const key = monthKeyOf(day.year, day.month);
			if (seen.has(key)) continue;
			seen.add(key);
			months.push(new Date(day.year, day.month, 1));
		}
		return months;
	}

	async function loadMonthData(date: Date) {
		isLoading = true;
		error = null;

		try {
			currentDate = date;
			const key = monthKey(date);

			// A prefetch already on its way for this month is joined rather than
			// repeated: the step that follows a warm-up usually lands while the
			// warm-up is still out, and asking again would spend the upstream
			// budget twice for one month.
			const prefetching = monthsInFlight.get(key);
			if (prefetching) await prefetching;

			// Check cache first
			const cached = scheduleCache.get(key);
			if (cached) {
				schedule = cached.schedule;
				lastUpdatedAt = cached.fetchedAt;
				// Shown straight away, and checked afterwards only if it was cached
				// before today's rework — paging between months never costs a request
				// on its own — or if the plan has changed under it since, which is
				// the month a session was moved into.
				if ((cached.stale || stalenessReason(cached.fetchedAt, Date.now())) && !isRevalidating) {
					isRevalidating = true;
					const run = revalidateMonth(new Date(date));
					inFlight = run;
					const settle = () => {
						isRevalidating = false;
						if (inFlight === run) inFlight = null;
					};
					run.then(settle, settle);
				}
				return;
			}

			// Nothing cached to graft onto, so the whole month it is.
			// Noted as the request leaves; see `CachedMonth.editSeq`.
			const seenEditSeq = scheduleCache.get(key)?.editSeq ?? 0;
			const result = await fetchMonth(date, { conditional: false, from: null });
			if (result) {
				const { covered_from: _coverage, ...incoming } = result.payload;
				commitSchedule(key, incoming, result.etag, seenEditSeq);
			}
		} catch (err) {
			error = err instanceof Error ? err : new Error('Failed to load month data');
			schedule = emptySchedule();
		} finally {
			isLoading = false;
		}
	}

	/**
	 * Put a month in the cache without taking anyone off the one they are on.
	 *
	 * `commitSchedule` only swaps the schedule being rendered when the month it
	 * is given is the month on screen, so this is safe to run for the neighbour a
	 * folded week spills into: the dots for those days light up, nothing else
	 * moves. Failures are swallowed — a week missing next month's dots is a lot
	 * better than a week replaced by an error.
	 */
	function prefetchMonth(date: Date): Promise<void> {
		const key = monthKey(date);
		const cached = scheduleCache.get(key);
		// Held already and still trusted. A month the plan changed under is
		// fetched again — its dots are what say a session moved out of one week
		// and into the next.
		if (cached && !cached.stale) return Promise.resolve();

		// Already on its way — the idle warm-up and a week step can both ask.
		const pending = monthsInFlight.get(key);
		if (pending) return pending;

		const seenEditSeq = cached?.editSeq ?? 0;

		const run = (async () => {
			try {
				const result = await fetchMonth(date, {
					conditional: false,
					from: null,
					fresh: cached?.stale
				});
				if (!result) return;
				const { covered_from: _coverage, ...incoming } = result.payload;
				commitSchedule(key, incoming, result.etag, seenEditSeq);
			} catch {
				// Leave the day without its dots.
			} finally {
				monthsInFlight.delete(key);
			}
		})();
		monthsInFlight.set(key, run);
		return run;
	}

	/**
	 * Fetch, ahead of the tap, the months the weeks either side of the folded
	 * one reach into.
	 *
	 * Stepping from the last week of a month into the next one used to wait on
	 * the whole of the new month behind the loading overlay: the picked weekday
	 * moves into it, so it becomes the month in hand, and nothing had asked for
	 * it yet. The calendar calls this once the page is idle after each step, so
	 * by the time the arrow is pressed the month is usually cached and the step
	 * is immediate — and when it is not, `loadMonthData` joins the request
	 * already out.
	 *
	 * Only months not held at all. A month held but stale is still drawn at once
	 * on arrival and checked in the background, so warming it early buys
	 * nothing. And only in the folded week, where it costs a month's fetch
	 * only near the turn of a month — mid-month, both neighbouring weeks are in
	 * the month already held — rather than both neighbours of every month view.
	 */
	function prefetchAdjacentWeeks(): Promise<void> {
		if (viewMode !== 'week') return Promise.resolve();

		const months = new Map<string, Date>();
		for (const offset of [-7, 7]) {
			const monday = addDays(weekAnchor, offset);
			for (let i = 0; i < 7; i++) {
				const day = addDays(monday, i);
				const key = monthKey(day);
				if (scheduleCache.has(key) || months.has(key)) continue;
				months.set(key, firstOfMonth(day));
			}
		}

		return Promise.all([...months.values()].map((month) => prefetchMonth(month))).then(
			() => undefined
		);
	}

	/** Fetch whatever months the folded week needs and does not already have. */
	async function ensureWeekMonthsLoaded(): Promise<void> {
		const keys = new Set<string>();
		const pending: Date[] = [];

		for (const day of weekDays) {
			const key = monthKeyOf(day.year, day.month);
			if (keys.has(key)) continue;
			// Already held, and nothing has happened since to doubt it.
			const cached = scheduleCache.get(key);
			if (cached && !cached.stale) continue;
			keys.add(key);
			pending.push(new Date(day.year, day.month, 1));
		}

		await Promise.all(pending.map((date) => prefetchMonth(date)));
	}

	/**
	 * Pick a day, wherever it falls.
	 *
	 * In the folded week the day clicked can belong to the month either side of
	 * the one loaded, and the panel underneath reads its session out of the
	 * schedule in hand — so the month has to follow the pick.
	 */
	async function selectDay(date: CalendarDate): Promise<void> {
		selectedDate = date;

		const picked = new Date(date.year, date.month, date.day);
		if (monthKey(picked) !== monthKey(currentDate)) {
			await loadMonthData(picked);
		}
	}

	/** The day a fold should open on: what is selected, else today, else the 1st. */
	function foldAnchorDay(): Date {
		if (selectedDate) {
			return new Date(selectedDate.year, selectedDate.month, selectedDate.day);
		}
		if (
			today.getFullYear() === currentDate.getFullYear() &&
			today.getMonth() === currentDate.getMonth()
		) {
			return new Date(today.getFullYear(), today.getMonth(), today.getDate());
		}
		return new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
	}

	/**
	 * Which month a week counts as, when nothing is selected to say otherwise.
	 *
	 * Its Thursday, the ISO rule: a week that straddles the turn of the month
	 * belongs to whichever month holds the most of it, so unfolding it lands on
	 * the month the runner was actually looking at.
	 */
	function weekOwnerDay(): Date {
		if (selectedDate) {
			return new Date(selectedDate.year, selectedDate.month, selectedDate.day);
		}
		return addDays(weekAnchor, 3);
	}

	/**
	 * Fold onto the week of whatever is selected, and ask for nothing.
	 *
	 * The synchronous half of folding, for the calendar's setup: it runs on the
	 * server, where the page is rendered folded for a phone, and nothing may be
	 * fetched there. The months either side of the week are left to
	 * `ensureWeekMonthsLoaded`, which the calendar calls once it is in the
	 * browser — `setViewMode` does both halves together.
	 */
	function openFolded(): void {
		weekAnchor = mondayOf(foldAnchorDay());
		viewMode = 'week';
	}

	async function setViewMode(mode: ViewMode): Promise<void> {
		if (mode === viewMode) return;

		// Folding is a change of scale, not a step through time: the grid should
		// swap rather than slide in from one side or the other.
		navigationDirection = 0;

		if (mode === 'week') {
			openFolded();
			await ensureWeekMonthsLoaded();
			return;
		}

		viewMode = 'month';
		const owner = weekOwnerDay();
		if (monthKey(owner) !== monthKey(currentDate)) {
			await loadMonthData(owner);
		}
	}

	async function toggleViewMode(): Promise<void> {
		viewModeChosen = true;
		await setViewMode(viewMode === 'month' ? 'week' : 'month');
	}

	/**
	 * What the viewport would like the view to be.
	 *
	 * A phone has room for one week and the session underneath it, where a
	 * desktop has room for the month — so the screen picks the opening view, and
	 * goes on picking it while the runner has not said otherwise.
	 */
	async function setPreferredViewMode(mode: ViewMode): Promise<void> {
		if (viewModeChosen) return;
		await setViewMode(mode);
	}

	/**
	 * Step the folded week, carrying the selection with it.
	 *
	 * The picked weekday moves along rather than being dropped, because in the
	 * folded view the panel below the week is the whole of the content: clearing
	 * the selection the way paging a month does would empty the screen on every
	 * step.
	 */
	async function goToWeek(delta: number): Promise<void> {
		navigationDirection = delta > 0 ? 1 : -1;
		weekAnchor = addDays(weekAnchor, delta * 7);

		if (selectedDate) {
			const previous = new Date(selectedDate.year, selectedDate.month, selectedDate.day);
			const moved = addDays(weekAnchor, weekdayIndex(previous));
			selectedDate = {
				year: moved.getFullYear(),
				month: moved.getMonth(),
				day: moved.getDate()
			};
		}

		const owner = weekOwnerDay();
		if (monthKey(owner) !== monthKey(currentDate)) {
			await loadMonthData(owner);
		}
		await ensureWeekMonthsLoaded();
	}

	async function goToPreviousWeek() {
		await goToWeek(-1);
	}

	async function goToNextWeek() {
		await goToWeek(1);
	}

	// Navigation
	async function goToPreviousMonth() {
		navigationDirection = -1;
		const newDate = new Date(currentDate);
		newDate.setMonth(newDate.getMonth() - 1);
		selectedDate = null;
		await loadMonthData(newDate);
	}

	async function goToNextMonth() {
		navigationDirection = 1;
		const newDate = new Date(currentDate);
		newDate.setMonth(newDate.getMonth() + 1);
		selectedDate = null;
		await loadMonthData(newDate);
	}

	async function goToToday() {
		const now = new Date();
		// A jump can land either side of where the grid is sitting, so work the
		// direction out from the distance rather than assuming one.
		const from = viewMode === 'week' ? weekAnchor : firstOfMonth(currentDate);
		const to = viewMode === 'week' ? mondayOf(now) : firstOfMonth(now);
		navigationDirection = stepSign(from, to);
		syncToday(now);
		selectedDate = {
			year: now.getFullYear(),
			month: now.getMonth(),
			day: now.getDate()
		};
		weekAnchor = mondayOf(now);
		await loadMonthData(now);
		if (viewMode === 'week') await ensureWeekMonthsLoaded();
	}

	/** Back one step, of whatever size the view is currently showing. */
	async function goToPrevious() {
		if (viewMode === 'week') return goToPreviousWeek();
		return goToPreviousMonth();
	}

	/** Forward one step, of whatever size the view is currently showing. */
	async function goToNext() {
		if (viewMode === 'week') return goToNextWeek();
		return goToNextMonth();
	}

	/**
	 * The refresh button.
	 *
	 * Deliberately not a reload: the month stays on screen and is replaced only
	 * once something new has actually arrived. `force` skips the conditional
	 * request, because someone pressing refresh is entitled to a real answer
	 * rather than a 304 from a cache we may have got wrong.
	 *
	 * Something that has just changed the plan calls `planChanged` instead,
	 * which does this and marks the months it cannot see.
	 */
	async function refresh() {
		await revalidate({ force: true });
	}

	return {
		get currentDate() {
			return currentDate;
		},
		get today() {
			return today;
		},
		get selectedDate() {
			return selectedDate;
		},
		get selectedDateString() {
			return selectedDateString;
		},
		get schedule() {
			return schedule;
		},
		get isLoading() {
			return isLoading;
		},
		get isRevalidating() {
			return isRevalidating;
		},
		get lastUpdatedAt() {
			return lastUpdatedAt;
		},
		get scheduleRevision() {
			return scheduleRevision;
		},
		get offlinePlan() {
			return offlinePlan;
		},
		/** The offline calendar's store: nothing is fetched, nothing is changed. */
		readOnly: options.readOnly ?? false,
		get error() {
			return error;
		},
		get filteredTrainings() {
			return filteredTrainings;
		},
		get filteredStrengthTrainings() {
			return filteredStrengthTrainings;
		},
		get monthData() {
			return monthData;
		},
		get viewMode() {
			return viewMode;
		},
		get viewModeChosen() {
			return viewModeChosen;
		},
		get navigationDirection() {
			return navigationDirection;
		},
		get weekDays() {
			return weekDays;
		},
		get selectedTraining() {
			return selectedTraining;
		},
		get selectedSessionIndex() {
			return selectedSessionIndex;
		},
		/** Show the day's `index`th session; out of range is ignored. */
		selectSession(index: number) {
			if (index < 0 || index >= filteredTrainings.length) return;
			sessionPick = { day: selectedDateString, index };
		},
		get selectedEntry() {
			return selectedEntry;
		},
		get selectedActivities() {
			return selectedActivities;
		},
		get selectedStrengthEntries() {
			return selectedStrengthEntries;
		},

		setSelectedDate,
		selectDay,
		setViewMode,
		openFolded,
		ensureWeekMonthsLoaded,
		setPreferredViewMode,
		toggleViewMode,
		setSchedule,
		replaceTraining,
		replaceEntry,
		loadMonthData,
		prefetchAdjacentWeeks,
		revalidate,
		syncToday,
		refresh,
		planChanged,

		navigation: {
			goToPrevious,
			goToNext,
			goToPreviousMonth,
			goToNextMonth,
			goToPreviousWeek,
			goToNextWeek,
			goToToday,
			refresh
		},

		getTrainingStatusForDate,
		getTrainingStatusForDay,
		hasTrainingEntriesForDate
	};
}

export type CalendarStore = ReturnType<typeof createCalendarStore>;

/**
 * The calendar's store, handed from `calendar.svelte` — its one owner — to the
 * components the calendar is drawn from.
 *
 * `createContext` rather than `setContext('calendar', …)` and
 * `getContext<CalendarStore>('calendar')` in each reader: those were a string
 * key and a type, written out six times and checked by nothing. A typo in the
 * key read `undefined`, and the generic asserted whatever it was told. Here the
 * key is private and the type travels with it.
 */
export const [getCalendarStore, setCalendarStore] = createContext<CalendarStore>();
