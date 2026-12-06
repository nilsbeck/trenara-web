import { untrack } from 'svelte';
import type { Goal, UserStats } from '#lib/server/trenara/types.js';
import type { ChartDataPoint } from '#lib/stores/prediction-chart.svelte.js';
import { readWeekDistance, readGoalDistance } from '#lib/utils/distance-graph.js';
import {
	forecast,
	loadSlices,
	isRecentTrend,
	type ForecastPoint,
	type RateRejection,
	type RecentTrendGap
} from '#lib/utils/forecast.js';
import { readPlanWeeks } from '#lib/utils/plan-weeks.js';
import { paceTrend, splitByGoalDistance } from '#lib/utils/prediction-graph.js';
import { impliedDistanceKm } from '#lib/utils/race-equivalent.js';
import {
	addDays,
	dayKeyOf,
	parseLocalDateString,
	toDate,
	weeksRemaining
} from '#lib/utils/date.js';
import type { RaceResult } from '#lib/utils/race-result.js';
import {
	timeStringToSeconds,
	paceStringToSeconds,
	formatSignedDuration,
	secondsToTimeString,
	shortenPaceUnit,
	NO_VALUE
} from '#lib/utils/format.js';

/**
 * What the card actually reads off a goal — nothing about editing it,
 * intermediate goals, or the plan's raw week template.
 *
 * Exported so a caller can be checked against it rather than against a
 * promise: a shared-goal snapshot (`#lib/server/share/snapshot.ts`) is
 * built to satisfy exactly this, and if a future change to the card reads a
 * field the snapshot does not carry, that caller stops type-checking instead
 * of failing silently on a public page.
 */
export type GoalCardGoal = Pick<
	Goal,
	| 'name'
	| 'start_date'
	| 'end_date'
	| 'distance'
	| 'distance_unit'
	| 'distance_value'
	| 'time'
	| 'time_in_sec'
	| 'pace'
> & { description?: string };

/** What the card reads off the stats response. See `GoalCardGoal`. */
export type GoalCardStats = {
	best_times?: Partial<UserStats['best_times']>;
	graph_stats?: Partial<UserStats['graph_stats']>;
};

/** Which graphs the picker offers. */
export type GraphView = 'prediction' | 'week' | 'goal';

// The picker is the heading — these read as titles, not as verbs.
export const ALL_GRAPH_VIEWS: { value: GraphView; label: string }[] = [
	{ value: 'prediction', label: 'Prediction Progress' },
	{ value: 'week', label: 'Distance This Week' },
	{ value: 'goal', label: 'Distance By Week' }
];

/** What the card is handed: its props, read through a getter so they stay live. */
export interface GoalCardInput {
	goal: GoalCardGoal;
	userStats: GoalCardStats;
	history: ChartDataPoint[];
	historyError: string | null;
	views: GraphView[];
	/**
	 * What was run on race day, when the caller has the plan to read it from
	 * (`findRaceResult`). Null where it does not — the shared page, the
	 * offline copy — and there the goal finishes when race day does.
	 */
	raceResult?: RaceResult | null;
}

/**
 * Everything the goal card knows: the dates and progress, the gap to the
 * goal, the race-day forecast and the words around it, the trend, the graph
 * on show.
 *
 * It lived in `goal-card.svelte`, which grew to eleven hundred lines, two
 * thirds of them this — and none of it could be read except by mounting the
 * card and looking for text. The card now draws what this returns
 * (agents.md §4, View and view-model).
 *
 * `now` is fixed when the card is set up, as it was in the component: a
 * forecast that moved under the reader while they read it would be worse
 * than one a minute old.
 */
export function createGoalCardModel(input: () => GoalCardInput, now = new Date()) {
	const goal = $derived(input().goal);
	const userStats = $derived(input().userStats);
	const history = $derived(input().history);
	const historyError = $derived(input().historyError);
	const views = $derived(input().views);
	const raceResult = $derived(input().raceResult ?? null);

	const predictedPace = $derived(
		userStats?.best_times?.pace_for_goal
			? shortenPaceUnit(userStats.best_times.pace_for_goal)
			: null
	);

	// ── Dates & progress ───────────────────────────────────────────

	// Read rather than trusted: an unreadable date used to reach the screen as
	// "Invalid Date", a bar of `NaN%` width and a "Day NaN of NaN" underneath
	// it, because every sum below is a subtraction of two of these.
	const startDate = $derived(toDate(goal.start_date));
	const endDate = $derived(toDate(goal.end_date));

	/**
	 * Whether the goal is behind the runner: the race has a result, or race
	 * day is over.
	 *
	 * It used to be `now > endDate`, and `endDate` is the bare date read as UTC
	 * midnight — so the card said "Goal Completed" from one in the morning on
	 * race day in Berlin, hours before the start, and from the evening before
	 * anywhere west of Greenwich, while the archive said "In progress" until
	 * the day was out. A result is the plain proof; failing one, the end of
	 * the runner's own race day, which is the archive's rule too.
	 */
	const isPast = $derived.by(() => {
		if (raceResult) return true;
		const day = dayKeyOf(goal.end_date);
		const raceDayStart = day ? parseLocalDateString(day) : null;
		if (raceDayStart) return now >= addDays(raceDayStart, 1);
		return endDate !== null && now > endDate;
	});

	/** The length of the plan in days, or null when the dates do not give one. */
	const totalDays = $derived(
		startDate && endDate
			? Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)))
			: null
	);
	const daysPassed = $derived(
		startDate
			? Math.max(0, Math.ceil((now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)))
			: null
	);

	/** Null rather than 0 when the span is unknown: an empty bar is a claim too. */
	const progress = $derived(
		totalDays !== null && daysPassed !== null
			? Math.min(100, Math.max(0, (daysPassed / totalDays) * 100))
			: null
	);

	// Shared with the dashboard's collapsed strip, which makes the same claim
	// about the same goal a few pixels above this card.
	const weeksLeft = $derived(endDate ? weeksRemaining(endDate, now) : null);

	const formattedEndDate = $derived(
		endDate
			? endDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
			: NO_VALUE
	);

	// ── Which graph is on show ─────────────────────────────────────
	//
	// Prediction is the default: it is the one that answers "am I going to make
	// it", which is what this card is for. The two distance graphs answer "what
	// have I actually done", and are a click away.

	/** The picker's own list, narrowed to what the caller offered — see `views`. */
	const availableViews = $derived(ALL_GRAPH_VIEWS.filter((v) => views.includes(v.value)));

	// `views` decides the opening view once, when the card is set up — it does
	// not change for either caller after that — so the read is untracked.
	let graphView = $state<GraphView>(untrack(() => input().views[0] ?? 'prediction'));

	// The arrows and the picker are the same control in two shapes: the picker
	// says where you are and jumps anywhere, the arrows step. Three graphs is a
	// short enough ring to wrap rather than dead-end, which also keeps the back
	// arrow live on the view the card opens on. With one view offered — the
	// shared page's case — there is nothing to step between, and the picker
	// below drops the arrows entirely rather than rendering ones that would
	// only wrap back to themselves.
	const graphIndex = $derived(availableViews.findIndex((v) => v.value === graphView));
	const previousGraph = $derived(
		availableViews[(graphIndex - 1 + availableViews.length) % availableViews.length]
	);
	const nextGraph = $derived(availableViews[(graphIndex + 1) % availableViews.length]);

	function stepGraph(to: { value: GraphView }) {
		graphView = to.value;
	}

	// Both distance graphs read the stats this card already has — no fetch, so
	// switching between them costs nothing and there is no loading state.
	const weekSeries = $derived(readWeekDistance(userStats?.graph_stats?.weeks));
	const goalSeries = $derived(readGoalDistance(userStats?.graph_stats?.goal));

	/**
	 * How far the current prediction sits from the goal itself.
	 *
	 * Both numbers were already on this card, in adjacent rows, and nobody was
	 * doing the subtraction. Positive is behind the goal.
	 */
	const gap = $derived.by(() => {
		const predicted = userStats?.best_times?.time_for_goal;
		if (!predicted || !goal.time) return null;

		const predictedSeconds = timeStringToSeconds(predicted);
		const goalSeconds = goal.time_in_sec || timeStringToSeconds(goal.time);
		if (!predictedSeconds || !goalSeconds) return null;

		const predictedPace = userStats?.best_times?.pace_for_goal;
		const paceGap =
			predictedPace && goal.pace
				? paceStringToSeconds(predictedPace) - paceStringToSeconds(goal.pace)
				: null;

		return {
			time: predictedSeconds - goalSeconds,
			pace: paceGap,
			ahead: predictedSeconds < goalSeconds
		};
	});

	const raceDay = $derived(endDate);

	/** The plan's weekly kilometres, read once and shared by the forecast and the load bars. */
	const plan = $derived(readPlanWeeks(userStats?.graph_stats?.goal));

	/**
	 * Where this runner lands on race day, given what they have actually done.
	 *
	 * The live prediction is the starting point because it has already absorbed
	 * every session run and skipped; the remaining plan supplies the volume; the
	 * rate is what a kilometre has been worth to this runner, or what the plan
	 * intends one to be worth when there is not enough history to measure. See
	 * `forecast`.
	 */
	const raceForecast = $derived.by(() => {
		const predicted = userStats?.best_times?.time_for_goal;
		if (!raceDay || !startDate || isPast || !predicted || !goal.time_in_sec) return null;

		if (plan.weeks.length === 0) return null;

		// `completedKm` is null for "no data" as well as for a week that has not
		// happened, and the two are not the same thing. Reading null as zero is
		// the conservative way round: an unsynced week looks like a missed one,
		// which can only make the measured rate fail its own fit test and hand
		// the forecast back to the plan's design rate. The opposite mistake would
		// credit training nobody did.
		return forecast({
			nowSeconds: timeStringToSeconds(predicted),
			now,
			goalSeconds: goal.time_in_sec,
			raceDay,
			planned: plan.weeks.map((w) => ({ startsOn: w.startsOn, km: w.plannedKm })),
			done: plan.weeks.map((w) => ({ startsOn: w.startsOn, km: w.completedKm ?? 0 })),
			samples: splitHistory.forGoal.map((d) => ({ date: d.date, seconds: d.predictedTime })),
			goalStart: startDate
		});
	});

	/**
	 * Why the runner's own rate was passed over, said as what it is waiting for.
	 *
	 * This used to read "not enough history" whatever the reason, which a
	 * runner with a reading on most days of the block takes for a fault.
	 */
	function whyNotYours(rejected: RateRejection | null): string {
		switch (rejected?.reason) {
			case 'few-readings':
				return `${rejected.readings} of the ${rejected.needed} readings yours needs`;
			case 'no-volume':
				return 'no km logged between your readings yet';
			case 'not-improving':
				return 'your readings so far show no net gain';
			case 'poor-fit':
				return 'your readings so far move too unevenly with your km to measure';
			default:
				return 'not enough history for yours';
		}
	}

	/** `Oct 5` for a bare `YYYY-MM-DD`, read as the local day it names. */
	function localDay(date: string): string {
		return (
			parseLocalDateString(date)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) ??
			date
		);
	}

	/** Why the graph has no trend line, in place of one. */
	function whyNoRecentTrend(gap: RecentTrendGap): string {
		switch (gap.reason) {
			case 'no-readings':
				return 'no readings for this goal yet.';
			case 'few-days':
				return `readings reach back ${gap.days} of the ${gap.needed} days it needs.`;
			case 'no-km':
				return `no km logged as run in the last ${gap.days} days.`;
			case 'recovering':
				return `the last ${gap.days} days won back ground lost earlier — you are still slower than the ${secondsToTimeString(gap.bestSeconds)} predicted on ${localDay(gap.bestDate)} — so they say nothing yet about new fitness.`;
			case 'just-recovered':
				return `you only got back past the ${secondsToTimeString(gap.bestSeconds)} predicted on ${localDay(gap.bestDate)} on ${localDay(gap.since)}, so there is not yet a week of new ground to measure.`;
		}
	}

	/**
	 * The projection the card shows: the last fortnight, carried on.
	 *
	 * The plan-rate forecast used to be both the line and the race-day figure,
	 * and after a recalibration followed by steady gains it ran far flatter than
	 * the curve drawn just to its left — fitted across the turn, or handed back
	 * to the plan's own rate, it could not see the turn at all. The runner asked
	 * for the card to follow what they can see instead. The plan's reading is
	 * still named in the basis line, and stands in whenever there is no
	 * fortnight to measure (`whyNoRecentTrend` says which).
	 */
	const recentLine = $derived(
		raceForecast && isRecentTrend(raceForecast.recent) ? raceForecast.recent : null
	);

	/** Race day as the card reports it: the trend when there is one, the forecast otherwise. */
	const projectedSeconds = $derived(recentLine?.endSeconds ?? raceForecast?.endSeconds ?? null);
	const projectedShortfall = $derived(
		projectedSeconds !== null && goal.time_in_sec ? projectedSeconds - goal.time_in_sec : null
	);

	/**
	 * What the forecast rests on, in as few words as it can be said.
	 *
	 * A projected time with nothing behind it is a number to be believed or
	 * disbelieved and nothing else. Three things decide whether it is worth
	 * believing — how much training is left that still counts, what a kilometre
	 * of it is priced at, and whether that price was measured or assumed — and
	 * none of them needs a clause to carry it.
	 */
	const forecastBasis = $derived.by(() => {
		if (!raceForecast) return null;
		const { rate, remainingKm, askedToDateKm, doneToDateKm } = raceForecast;

		const price = `${rate.secondsPerKm.toFixed(2)}s/km`;
		const basis =
			rate.source === 'observed'
				? `your measured ${price}`
				: `the plan's ${price} (${whyNotYours(raceForecast.rejected)})`;

		const done =
			askedToDateKm > 0
				? ` ${Math.round(doneToDateKm)} of ${Math.round(askedToDateKm)} km run so far.`
				: '';

		if (recentLine) {
			const recentPrice = `${Math.max(0, recentLine.secondsPerKm).toFixed(2)}s/km`;
			const cap = recentLine.capped ? ', stopped at your goal' : '';
			const fallback = `${rate.source === 'observed' ? 'your whole-goal' : "the plan's"} ${price}`;
			return (
				`${Math.round(remainingKm)} km left that still counts, at your last ${recentLine.days} days' ${recentPrice}${cap}. ` +
				`At ${fallback} instead: ${secondsToTimeString(Math.round(raceForecast.endSeconds))}.${done}`
			);
		}

		return `${Math.round(remainingKm)} km left that still counts, at ${basis}.${done}`;
	});

	/**
	 * The shortfall as a pace.
	 *
	 * A finish time is what the goal is written in, but it is not what anybody
	 * runs. "4:31 short" over a whole race is a number you have to divide before
	 * it means anything; the seconds per kilometre behind it is the thing a
	 * runner can feel on the next rep.
	 *
	 * Null when the goal carries no distance, and there is nothing to divide by.
	 */
	const shortfallPerKm = $derived(
		projectedShortfall !== null && goal.distance_value
			? projectedShortfall / goal.distance_value
			: null
	);

	/** A second per kilometre either way is the goal, not a miss. */
	const ON_GOAL_PER_KM = 1;

	const onGoalPace = $derived(
		shortfallPerKm === null ? (projectedShortfall ?? 0) <= 30 : shortfallPerKm <= ON_GOAL_PER_KM
	);

	/** `18s/km`, or `1:05/km` once it runs past a minute. */
	function perKm(seconds: number): string {
		const total = Math.round(Math.abs(seconds));
		return total >= 60
			? `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}/km`
			: `${total}s/km`;
	}

	/** What "on goal" is conditional on: the trend continuing, or the plan being followed. */
	const onCondition = $derived(
		recentLine
			? `if the last ${recentLine.days} days continue`
			: 'if you follow the rest of the plan'
	);

	/** How far short the remaining work lands, once it is worth mentioning. */
	const shortfallNote = $derived.by(() => {
		if (!raceForecast) return null;

		// No distance to divide by: fall back to the finish time, which is at
		// least a number, rather than saying nothing.
		if (shortfallPerKm === null) {
			const short = projectedShortfall ?? 0;
			if (short > 30) return `${formatSignedDuration(short).replace('+', '')} short of the goal.`;
			if (short < -30) return `${formatSignedDuration(-short).replace('+', '')} inside the goal.`;
			return `On the goal, ${onCondition}.`;
		}

		if (shortfallPerKm > ON_GOAL_PER_KM) return `${perKm(shortfallPerKm)} short of goal pace.`;
		if (shortfallPerKm < -ON_GOAL_PER_KM) return `${perKm(shortfallPerKm)} inside goal pace.`;
		return `On goal pace, ${onCondition}.`;
	});

	/**
	 * What a forecast point is standing on, in the two lines a tooltip has room
	 * for.
	 *
	 * The chart deals in seconds and dates; kilometres are this card's business,
	 * so the wording is written here. Every vertex of the line is a week of the
	 * plan, and the number that put it where it is is that week's distance —
	 * without it, a bend is just a bend.
	 */
	function forecastDetail(point: ForecastPoint): string[] {
		const since = `${Math.round(point.kmToDate)} km since today`;
		switch (point.kind) {
			// The date is already the tooltip's heading, so "today" would be the
			// same word twice, and race day has no training left to report.
			case 'today':
				return [];
			case 'race':
				return ['Race day'];
			case 'cutoff':
				return ['Training counts for less from here', since];
			default:
				return [`${Math.round(point.segmentKm)} km this week`, since];
		}
	}

	/**
	 * The dashed line: whichever projection the race-day figure comes from.
	 *
	 * The trend when there is one, the forecast otherwise. This used to draw
	 * the trend or nothing, so whenever the trend stood aside (no km logged,
	 * or a fortnight that only won back lost ground) the chart lost its line
	 * while the table still quoted the forecast's figure beside it.
	 */
	const projectionPoints = $derived(recentLine?.points ?? raceForecast?.points ?? null);

	const chartLines = $derived(
		projectionPoints
			? [
					{
						label: 'Forecast',
						colour: '#ec4899',
						points: projectionPoints.map((point) => ({
							date: point.date,
							seconds: point.seconds,
							detail: forecastDetail(point)
						}))
					}
				]
			: []
	);

	/**
	 * The weekly volume still to come, drawn under the graph.
	 *
	 * Kilometres ahead are real whether or not a forecast could be priced from
	 * them — a runner too early in a block for `raceForecast` to trust a rate
	 * still has a plan telling them what the coming weeks ask for, and that is
	 * worth seeing on the chart on its own. Computed the same way the forecast
	 * prices its own load (`loadSlices`, over the same window), so the bars
	 * never change shape depending on whether a forecast happens to be drawn
	 * beside them.
	 */
	const chartLoad = $derived.by(() => {
		if (!raceDay || isPast || plan.weeks.length === 0) return [];
		if (!(raceDay.getTime() > now.getTime())) return [];
		return loadSlices(
			plan.weeks.map((w) => ({ startsOn: w.startsOn, km: w.plannedKm })),
			now,
			raceDay
		);
	});

	const goalReference = $derived(
		goal.time_in_sec ? { seconds: goal.time_in_sec, label: `Goal ${goal.time}` } : null
	);

	/**
	 * Why there is no forecast, when there is no forecast.
	 *
	 * A chart that silently declines to forecast is indistinguishable from one
	 * that is broken. Every reason below is a real state with a real remedy, and
	 * saying which one applies is the difference between waiting for something
	 * and wondering whether it works.
	 */
	const noForecastReason = $derived.by(() => {
		if (raceForecast || isPast || historyError) return null;
		if (!userStats?.best_times?.time_for_goal || !goal.time_in_sec) {
			return 'No prediction to forecast from yet.';
		}
		if (plan.weeks.length === 0) {
			return 'No plan weeks to forecast against yet.';
		}
		if (splitHistory.forGoal.length === 0) {
			return 'No prediction recorded yet for this goal — the forecast needs at least one earlier reading to price the plan against.';
		}
		if (raceDay && raceDay <= now) {
			return 'Race day: there is no training left to forecast.';
		}
		return 'Not enough of this block on record yet to forecast — the earliest reading is too recent to tell whether you are keeping pace.';
	});

	// ── Prediction history & chart ─────────────────────────────────

	/**
	 * The goal's own distance, in whatever unit its pace is written in.
	 *
	 * `distance_value` is the goal saying so itself. The fallback divides the
	 * goal time by the goal pace, which is the same arithmetic the readings get
	 * and gives an answer for a goal that arrives without the field.
	 */
	const goalDistance = $derived(
		goal.distance_value > 0 ? goal.distance_value : impliedDistanceKm(goal.time, goal.pace)
	);

	/**
	 * The `history` prop, minus whatever was recorded for a different goal.
	 *
	 * Changing a goal does not change what is already stored, and the window
	 * callers fetch — everything since the goal's start date — catches the day
	 * of the change, whose reading was written before it. So a runner who swaps
	 * 15 km for a marathon in the morning opens this card to a 1:03 sitting
	 * under a 3:11 goal line, and every reader of the series takes it at face
	 * value: the chart draws a cliff, the badge calls it detraining, and the
	 * forecast prices the plan off a fall that never happened.
	 *
	 * Nothing in a row names its distance, but the row implies one — see
	 * `splitByGoalDistance` — and that is enough to leave the old goal's
	 * readings out of all four. They are still in the database, and the history
	 * page still plots them: converted to a fixed 10K, where they are
	 * comparable, which is exactly the thing they are not here.
	 */
	const splitHistory = $derived(splitByGoalDistance(history, goalDistance));

	/**
	 * What was left out, said plainly.
	 *
	 * A chart that quietly discards readings is a chart that disagrees with the
	 * database for reasons the runner cannot see — and the day after a goal
	 * change this one can be empty while the history behind it is not. The
	 * distance is what makes it make sense, so it is the thing the note leads
	 * with.
	 */
	const otherGoalNote = $derived.by(() => {
		const dropped = splitHistory.fromOtherGoals.length;
		if (dropped === 0) return null;

		const readings = dropped === 1 ? '1 earlier reading' : `${dropped} earlier readings`;
		const distances = splitHistory.otherDistances;
		const about =
			distances.length === 1
				? ` for a ${formatDistance(distances[0])} goal`
				: distances.length > 1
					? ' for other goal distances'
					: '';

		return `${readings}${about} in this window ${dropped === 1 ? 'is' : 'are'} not plotted — a prediction is a time over one distance, and this goal's is another.`;
	});

	/** `15 km` / `42.195 km` — a goal distance, without trailing zeroes. */
	function formatDistance(km: number): string {
		return `${Number(km.toFixed(3))} ${goal.distance_unit || 'km'}`;
	}

	// ── Which way the pace curve is going ──────────────────────────
	//
	// The card already draws the curve; what it never said is which way it is
	// pointing. That reading belongs in the heading rather than under the graph,
	// because it is true of the goal and not of whichever graph happens to be on
	// show — and because on a phone the heading is all there is when the card is
	// folded shut.

	const trend = $derived(paceTrend(splitHistory.forGoal, now));

	/** The number behind the word, for the tooltip and for screen readers. */
	const trendNote = $derived.by(() => {
		if (!trend) return undefined;
		const span = `over the last ${trend.days} days`;
		if (trend.direction === 'maintaining') {
			return `Predicted pace is holding steady ${span}.`;
		}
		const rate = Math.abs(trend.perWeekSeconds).toFixed(1);
		const way = trend.direction === 'improving' ? 'faster' : 'slower';
		return `Predicted pace is ${rate}s/km ${way} per week ${span}.`;
	});

	return {
		get isPast() {
			return isPast;
		},
		get raceResult() {
			return raceResult;
		},
		get totalDays() {
			return totalDays;
		},
		get daysPassed() {
			return daysPassed;
		},
		get progress() {
			return progress;
		},
		get weeksLeft() {
			return weeksLeft;
		},
		get formattedEndDate() {
			return formattedEndDate;
		},
		get availableViews() {
			return availableViews;
		},
		get graphView() {
			return graphView;
		},
		/** The picker binds to this; any view the caller did not offer is refused. */
		set graphView(view: GraphView) {
			if (views.includes(view)) graphView = view;
		},
		get previousGraph() {
			return previousGraph;
		},
		get nextGraph() {
			return nextGraph;
		},
		get weekSeries() {
			return weekSeries;
		},
		get goalSeries() {
			return goalSeries;
		},
		get gap() {
			return gap;
		},
		get raceDay() {
			return raceDay;
		},
		get plan() {
			return plan;
		},
		get raceForecast() {
			return raceForecast;
		},
		get projectedSeconds() {
			return projectedSeconds;
		},
		get forecastBasis() {
			return forecastBasis;
		},
		get onGoalPace() {
			return onGoalPace;
		},
		get shortfallNote() {
			return shortfallNote;
		},
		get chartLines() {
			return chartLines;
		},
		get chartLoad() {
			return chartLoad;
		},
		get goalReference() {
			return goalReference;
		},
		get noForecastReason() {
			return noForecastReason;
		},
		get splitHistory() {
			return splitHistory;
		},
		get otherGoalNote() {
			return otherGoalNote;
		},
		get trend() {
			return trend;
		},
		get trendNote() {
			return trendNote;
		},
		get predictedPace() {
			return predictedPace;
		},
		get startDate() {
			return startDate;
		},
		get endDate() {
			return endDate;
		},
		stepGraph,
		whyNoRecentTrend
	};
}

export type GoalCardModel = ReturnType<typeof createGoalCardModel>;
