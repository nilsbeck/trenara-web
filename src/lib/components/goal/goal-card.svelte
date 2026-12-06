<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		Trophy,
		Calendar,
		Target,
		ChevronDown,
		TrendingDown,
		TrendingUp,
		Minus
	} from '@lucide/svelte';
	import PredictionStats from './prediction-stats.svelte';
	import GoalCardGraph from './goal-card-graph.svelte';
	import type { ChartDataPoint } from '#lib/stores/prediction-chart.svelte.js';
	import type { RaceResult } from '#lib/utils/race-result.js';
	import {
		createGoalCardModel,
		type GoalCardGoal,
		type GoalCardStats,
		type GraphView
	} from '#lib/stores/goal-card.svelte.js';
	import {
		formatSignedDuration,
		secondsToTimeString,
		secondsToPaceString
	} from '#lib/utils/format.js';

	let {
		goal,
		userStats,
		history,
		historyError = null,
		views = ['prediction', 'week', 'goal'],
		raceResult = null,
		collapsible = false,
		expanded = true,
		ontoggle,
		bodyId = 'goal-card-body',
		headerExtra
	}: {
		goal: GoalCardGoal;
		userStats: GoalCardStats;
		/**
		 * The prediction history to plot. Required — the card does not fetch it.
		 *
		 * This is what makes the card renderable for a visitor with no session:
		 * it used to fetch its own history on mount and fire two best-effort
		 * writes alongside it (record today's prediction, archive the current
		 * goal), and all three of those calls are authenticated and would 401
		 * off-session. Both callers — the dashboard and `/goal` — read this
		 * from their own server load now, which is also where the two writes
		 * moved to (`keepHistory`), and the shared page supplies its own from
		 * the share row's owner. There is no `readOnly` flag: handing every
		 * caller its data the same way is what keeps this one component rather
		 * than two behaviours picked by whether an argument was passed.
		 */
		history: ChartDataPoint[];
		/** Set when the caller could not read the history — shown inline, not as a failed page. */
		historyError?: string | null;
		/**
		 * Which graphs the picker offers. All three by default; the shared page
		 * passes `['prediction']`, and with one view available the picker
		 * collapses to its title and the arrows are not rendered.
		 */
		views?: GraphView[];
		/**
		 * What was run on race day, from the plan. The dashboard and `/goal`
		 * pass it; the shared and offline pages have no plan to read it from,
		 * and their card finishes the goal when race day ends instead.
		 */
		raceResult?: RaceResult | null;
		/**
		 * Whether this card folds down to its head on a phone.
		 *
		 * Off by default, which is what the dedicated `/goal` page wants: it has
		 * nothing to share the screen with, so there is nothing to fold away
		 * from. The dashboard turns it on, where the card is stacked above a
		 * month of calendar.
		 *
		 * Only ever below `sm`. Above it the card is a column of its own beside
		 * the calendar and is always open, so the control and the head's summary
		 * both go — see the class strings below.
		 */
		collapsible?: boolean;
		expanded?: boolean;
		ontoggle?: () => void;
		/** Id of the folding region, for the head's `aria-controls`. */
		bodyId?: string;
		/**
		 * Extra control in the header, beside the trend badge — the share
		 * button on `/goal`. A snippet rather than a boolean so the card itself
		 * carries no knowledge of sharing; the dashboard's copy simply never
		 * passes one.
		 */
		headerExtra?: Snippet;
	} = $props();

	/**
	 * The head's summary and the body take turns, and the animation is the two
	 * of them changing places: one folds to nothing over the same 300ms the
	 * other unfolds. `grid-template-rows` between `0fr` and `1fr` is what makes
	 * a height that has to be measured animatable at all; the inner
	 * `overflow-hidden` is what the row clips against.
	 *
	 * `invisible` rather than a clipped height alone, because a row clipped to
	 * zero still holds focusable controls and still reads aloud — the graph
	 * picker and its arrows would be tabbable through a closed card. It is the
	 * one part `lg` has to put back, or the body is laid out and never shown.
	 */
	const FOLD =
		'grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none';
	const OPEN = 'visible grid-rows-[1fr] opacity-100';
	const SHUT = 'invisible grid-rows-[0fr] opacity-0';

	const bodyClass = $derived(
		collapsible
			? `${FOLD} ${expanded ? OPEN : SHUT} lg:visible lg:grid-rows-[1fr] lg:opacity-100`
			: ''
	);
	const headClass = $derived(
		collapsible ? `${FOLD} ${expanded ? SHUT : OPEN} lg:hidden` : 'hidden'
	);
	const clip = $derived(collapsible ? 'overflow-hidden lg:overflow-visible' : '');

	// Everything the card knows, read through its props (`#lib/stores/goal-card`).
	const card = createGoalCardModel(() => ({
		goal,
		userStats,
		history,
		historyError,
		views,
		raceResult
	}));

	/**
	 * The arrow follows the curve, not the mood.
	 *
	 * Predicted pace falls as a runner gets faster, so improving is a downward
	 * arrow — the same movement they can see in the graph a few lines below.
	 * An upward arrow for improvement would contradict the chart it is
	 * describing. The word and the colour carry the good or bad news instead.
	 */
	const TREND_LOOK = {
		improving: { label: 'Improving', icon: TrendingDown, tone: 'text-primary-text' },
		maintaining: { label: 'Maintaining', icon: Minus, tone: 'text-muted-foreground' },
		detraining: { label: 'Detraining', icon: TrendingUp, tone: 'text-destructive' }
	} as const;
</script>

<div class="rounded-lg border border-border bg-card p-6 shadow-sm">
	<!--
		The head: what this card is, and — while it is closed on a phone — the one
		reading it exists to report. It stays put when the body folds away, so the
		control that opened the card is the control that closes it, and the card
		is seen to grow from its own heading rather than to be replaced.
	-->
	<div class="relative">
		{#if card.isPast}
			<div class="mb-4 flex items-center gap-3">
				<Trophy class="h-6 w-6 shrink-0 text-primary-text" />
				<h2 class="min-w-0 flex-1 text-xl font-semibold text-card-foreground">Goal Completed</h2>
				<!-- Above the fold toggle's `-inset-2` overlay below, which otherwise
				     sits on top of everything in this row and swallows the click. -->
				<div class="relative z-10 shrink-0">{@render headerExtra?.()}</div>
				{@render foldIcon()}
			</div>
			<p class="text-muted-foreground">
				You completed <span class="font-medium text-card-foreground">{goal.name}</span>
				({goal.distance})
				{#if card.raceResult}
					in <span class="font-medium text-card-foreground">{card.raceResult.time}</span>
				{/if}
				on {card.formattedEndDate}.
			</p>
		{:else}
			<div class="mb-4 flex items-center gap-3">
				<Target class="h-6 w-6 shrink-0 text-primary-text" />
				<h2 class="min-w-0 flex-1 truncate text-xl font-semibold text-card-foreground">
					{goal.name}
				</h2>
				{@render trendBadge()}
				<!-- Above the fold toggle's `-inset-2` overlay below, which otherwise
				     sits on top of everything in this row and swallows the click. -->
				<div class="relative z-10 shrink-0">{@render headerExtra?.()}</div>
				{@render foldIcon()}
			</div>

			<!-- Guarded because the API no longer sends a description: an unguarded
			     paragraph was an empty block holding a margin open under the name. -->
			{#if goal.description}
				<p class="mb-4 text-sm text-muted-foreground">{goal.description}</p>
			{/if}

			<!--
				Event info. Wraps rather than overflowing, which is what a phone's
				width needs — and so it carries no pipe separators: a pipe that wraps
				to the end of a line dangles there pointing at nothing. The gap does
				the separating instead.
			-->
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
				<Calendar class="h-4 w-4 shrink-0" />
				<span class="whitespace-nowrap">{card.formattedEndDate}</span>
				<span class="whitespace-nowrap">{goal.distance}</span>
				{#if card.weeksLeft !== null}
					<span class="whitespace-nowrap">{card.weeksLeft} weeks remaining</span>
				{/if}
			</div>
		{/if}

		<!--
			The whole head is the control, laid over it rather than wrapped around
			it: a heading may not live inside a button, and a chevron alone is a
			40px target on a card the thumb is already resting on. The icon above
			carries the state, so this only has to carry the semantics.
		-->
		{#if collapsible}
			<button
				type="button"
				onclick={ontoggle}
				aria-expanded={expanded}
				aria-controls={bodyId}
				class="absolute -inset-2 z-0 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
			>
				<span class="sr-only">{expanded ? 'Hide' : 'Show'} goal details</span>
			</button>
		{/if}
	</div>

	<!-- The closed card's own reading, which the body's table says at length. -->
	<div class={headClass}>
		<div class="overflow-hidden">
			<div class="pt-4">
				<PredictionStats
					time={userStats?.best_times?.time_for_goal || null}
					pace={card.predictedPace}
				/>
			</div>
		</div>
	</div>

	<div id={bodyId} class={bodyClass}>
		<div class={clip}>
			<div class="pt-6">
				{#if card.isPast}
					<!-- Historical chart for completed goals -->
					<GoalCardGraph {card} {historyError} />
				{:else}
					<!-- Pace / Time table -->
					{#if userStats?.best_times}
						<div class="mb-6 overflow-hidden rounded-md border border-border">
							<table class="w-full text-sm">
								<thead>
									<tr class="border-b border-border bg-muted/50">
										<th class="px-4 py-2 text-left font-medium text-muted-foreground"></th>
										<th class="px-4 py-2 text-left font-medium text-muted-foreground">Time</th>
										<th class="px-4 py-2 text-left font-medium text-muted-foreground">Pace</th>
									</tr>
								</thead>
								<tbody>
									<tr class="border-b border-border">
										<td class="px-4 py-2 font-medium text-card-foreground">Goal</td>
										<td class="px-4 py-2 text-card-foreground">{goal.time}</td>
										<td class="px-4 py-2 text-card-foreground">{goal.pace}</td>
									</tr>
									<tr class:border-b={card.gap !== null} class:border-border={card.gap !== null}>
										<td class="px-4 py-2 font-medium text-card-foreground">Current Prediction</td>
										<td class="px-4 py-2 text-card-foreground">
											{userStats.best_times.time_for_goal ?? 'N/A'}
										</td>
										<td class="px-4 py-2 text-card-foreground">
											{userStats.best_times.pace_for_goal ?? 'N/A'}
										</td>
									</tr>
									<!--
								The subtraction nobody was doing: the two rows above have sat
								next to each other saying nothing about the distance between
								them. Ahead of the goal is an ordinary state, so it is coloured
								as good news rather than treated as an anomaly.
							-->
									{#if card.gap}
										<tr
											class:border-b={card.raceForecast !== null}
											class:border-border={card.raceForecast !== null}
										>
											<td class="px-4 py-2 font-medium text-muted-foreground">
												{card.gap.ahead ? 'Ahead by' : 'To find'}
											</td>
											<td class="px-4 py-2 tabular-nums" class:text-primary-text={card.gap.ahead}>
												{formatSignedDuration(card.gap.time)}
											</td>
											<td class="px-4 py-2 tabular-nums text-muted-foreground">
												{card.gap.pace === null ? '' : `${formatSignedDuration(card.gap.pace)} /km`}
											</td>
										</tr>
									{/if}
									<!--
								The number the card exists to give: not where the prediction is
								today, but where the training still left can carry it by race
								day. Highlighted when that reaches the goal, because reaching it
								is the whole point of the plan and worth seeing at a glance.
							-->
									{#if card.raceForecast}
										{@const onGoal = card.onGoalPace}
										<tr>
											<td class="px-4 py-2 font-medium text-card-foreground"
												>Projected on race day</td
											>
											<td
												class="px-4 py-2 font-medium tabular-nums"
												class:text-primary-text={onGoal}
											>
												{secondsToTimeString(
													Math.round(card.projectedSeconds ?? card.raceForecast.endSeconds)
												)}
											</td>
											<td class="px-4 py-2 tabular-nums text-muted-foreground">
												{goal.distance_value
													? `${secondsToPaceString(Math.round((card.projectedSeconds ?? card.raceForecast.endSeconds) / goal.distance_value))} /km`
													: ''}
											</td>
										</tr>
									{/if}
								</tbody>
							</table>
						</div>
					{:else}
						<div class="mb-6 rounded-md border border-border bg-muted/30 px-4 py-3">
							<p class="text-sm text-muted-foreground">
								No prediction data available yet. Complete some training to see your predictions.
							</p>
						</div>
					{/if}

					<!-- Progress bar. Drawn only when the goal's own dates say how long
					     it runs for — a bar with nothing behind it states a position
					     in a plan, which is the one thing it must not invent. -->
					{#if card.progress !== null && card.totalDays !== null && card.daysPassed !== null}
						<div class="mb-6">
							<div class="flex items-center justify-between mb-1.5">
								<span class="text-xs font-medium text-muted-foreground">Training Progress</span>
								<span class="text-xs font-medium text-muted-foreground">
									{Math.round(card.progress)}%
								</span>
							</div>
							<div class="h-2 w-full overflow-hidden rounded-full bg-muted">
								<div
									class="h-full rounded-full bg-primary transition-all duration-300"
									style="width: {card.progress}%"
								></div>
							</div>
							<div class="flex items-center justify-between mt-1.5">
								<span class="text-xs text-muted-foreground">
									Day {Math.min(card.daysPassed, card.totalDays)} of {card.totalDays}
								</span>
							</div>
						</div>
					{/if}

					<!-- Prediction / distance chart -->
					<div>
						<GoalCardGraph {card} {historyError} />
					</div>
				{/if}
			</div>
		</div>
	</div>
</div>

<!--
	The one thing the heading could say that the card never did: which way the
	pace curve under it is pointing. It sits beside the goal's name because it
	is a reading of the goal rather than of a graph, and because a folded card
	on a phone is nothing but this row.

	No loading branch: `history` arrives resolved, so the trend is known from
	the first render and there is nothing here to wait for.
-->
{#snippet trendBadge()}
	{#if card.trend}
		{@const look = TREND_LOOK[card.trend.direction]}
		<span
			class="flex shrink-0 items-center gap-1 text-xs font-medium whitespace-nowrap {look.tone}"
			title={card.trendNote}
		>
			<look.icon class="h-3.5 w-3.5" aria-hidden="true" />
			{look.label}
			<span class="sr-only">. {card.trendNote}</span>
		</span>
	{/if}
{/snippet}

<!--
	The card's own heading, which is also the control that swaps the graph under
	it. One element rather than a title beside a picker: they said the same
	thing, and the native select carries its own affordance.

	The arrows step through the same three graphs without opening anything —
	the quicker move when you just want to see the next one. Each names the
	graph it goes to, so the label is useful rather than "previous".

	They sit at the far edge rather than against the picker: the heading reads
	as a heading that way, and the arrows land where the eye looks for graph
	controls instead of crowding the title.
-->
{#snippet foldIcon()}
	{#if collapsible}
		<ChevronDown
			class="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200 lg:hidden {expanded
				? 'rotate-180'
				: ''}"
			aria-hidden="true"
		/>
	{/if}
{/snippet}
