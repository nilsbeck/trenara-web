<script module lang="ts">
	import { loadOnce } from '#lib/utils/load-once.js';

	/**
	 * The two charts, fetched rather than shipped with the page.
	 *
	 * They are the heaviest drawing on the dashboard — an SVG of every reading
	 * and every planned week, with its axes, ticks and hover layer — and the
	 * card shows only one at a time, below its head. On a phone the card opens
	 * folded, so neither is on screen at all until the runner unfolds it. Both
	 * had to be downloaded, parsed and hydrated before the page answered a tap.
	 * The head of the card, which carries the prediction itself, still renders
	 * on the server; the graph below it holds its place and arrives as soon as
	 * its own chunk has.
	 *
	 * One chunk each, loaded side by side rather than as a pair: only one graph
	 * is on screen at a time, and the one in view should not wait for the other.
	 */
	const loadPredictionChart = loadOnce(
		() => import('#lib/components/charts/prediction-chart.svelte')
	);
	const loadDistanceChart = loadOnce(() => import('#lib/components/charts/distance-chart.svelte'));
</script>

<script lang="ts">
	import { ChevronLeft, ChevronRight, Loader2 } from '@lucide/svelte';
	import { browser } from '$app/env';
	import { reloadOnStaleChunk } from '#lib/utils/load-once.js';
	import { isRecentTrend } from '#lib/utils/forecast.js';
	import { ALL_GRAPH_VIEWS, type GoalCardModel } from '#lib/stores/goal-card.svelte.js';

	/**
	 * The goal card's graph: the picker that says which one is on show, the
	 * chart itself once its chunk has landed, and the lines of words under the
	 * prediction. Drawn from the card's model, which its owner hands down
	 * (agents.md §4, props down).
	 */
	let { card, historyError = null }: { card: GoalCardModel; historyError?: string | null } =
		$props();

	// No fetch and no on-mount write happens here any more. `history` arrives
	// resolved, and the two writes that used to follow it — recording today's
	// prediction, archiving the current goal — moved to the server loads that
	// supply it (`keepHistory`, in `#lib/server/history/record.ts`), which is
	// also where §5 of `agents.md` says they belonged: no `onMount` for data a
	// `load` can already hold.

	/** Each chart once its chunk has arrived; `null` until then. */
	let PredictionChart = $state<
		typeof import('#lib/components/charts/prediction-chart.svelte').default | null
	>(null);
	let DistanceChart = $state<
		typeof import('#lib/components/charts/distance-chart.svelte').default | null
	>(null);
	let predictionFailed = $state(false);
	let distanceFailed = $state(false);

	/*
		Asked for while the card is being set up in the browser, not from an
		effect once the page has mounted.

		Effects run only after the whole page has hydrated, so the graph used to
		start downloading at the very end — page code, then hydration, then the
		graph, one after the other. Started here, the request leaves while the
		rest of the dashboard is still hydrating, and the two overlap: the
		network fetches the graph while the main thread builds the calendar.
		On the server there is nothing to fetch: the placeholder is what renders,
		and the browser hydrates the same placeholder before either chunk lands.
	*/
	if (browser) {
		loadPredictionChart().then(
			(module) => (PredictionChart = module.default),
			() => (predictionFailed = true)
		);
		loadDistanceChart().then(
			(module) => (DistanceChart = module.default),
			() => (distanceFailed = true)
		);
	}
</script>

{@render graphPicker()}
{@render graph()}

{#snippet graphPicker()}
	{#if card.availableViews.length <= 1}
		<!--
			One view offered — the shared page's case — so there is nowhere to
			pick or step to. The title still says what the graph below is, just
			as a static heading rather than as a control that would only ever do
			nothing.
		-->
		<div class="mb-2 text-sm font-medium text-muted-foreground">
			{card.availableViews[0]?.label ??
				ALL_GRAPH_VIEWS.find((v) => v.value === card.graphView)?.label}
		</div>
	{:else}
		<div class="mb-2 flex items-center justify-between gap-2">
			<label>
				<span class="sr-only">Which graph to show</span>
				<select
					bind:value={card.graphView}
					class="-ml-1 cursor-pointer rounded-md border-0 bg-transparent py-0.5 pl-1 pr-6 text-sm font-medium text-muted-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
				>
					{#each card.availableViews as view (view.value)}
						<option value={view.value}>{view.label}</option>
					{/each}
				</select>
			</label>
			<div class="flex shrink-0 items-center gap-1">
				<button
					type="button"
					onclick={() => card.stepGraph(card.previousGraph)}
					aria-label="Show {card.previousGraph.label}"
					class="rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
				>
					<ChevronLeft class="h-4 w-4" />
				</button>
				<button
					type="button"
					onclick={() => card.stepGraph(card.nextGraph)}
					aria-label="Show {card.nextGraph.label}"
					class="rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
				>
					<ChevronRight class="h-4 w-4" />
				</button>
			</div>
		</div>
	{/if}
{/snippet}

{#snippet chartPending(failed: boolean)}
	{#if failed}
		<!--
			Almost always a deploy that has taken the old chunk away. A reload
			lands on the new build, where the graph loads; it is offered rather
			than forced, because the card's head is still worth reading.
		-->
		<div
			class="flex h-[19.75rem] flex-col items-center justify-center gap-2 text-center"
			data-testid="goal-chart-failed"
		>
			<p class="text-sm text-muted-foreground">The graph could not be loaded.</p>
			<button
				type="button"
				onclick={() => reloadOnStaleChunk(new Error('goal card charts'))}
				class="rounded-md px-3 py-1.5 text-sm font-medium text-primary-text hover:bg-muted"
			>
				Reload
			</button>
		</div>
	{:else}
		<!--
			The graph's own footprint — legend, plot and read-out — so it arrives
			in place rather than pushing the forecast note down.
		-->
		<div
			class="flex h-[19.75rem] items-center justify-center"
			role="status"
			data-testid="goal-chart-loading"
		>
			<Loader2 class="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
			<span class="sr-only">Loading the graph</span>
		</div>
	{/if}
{/snippet}

{#snippet graph()}
	{#if card.graphView === 'week'}
		{#if DistanceChart}
			<DistanceChart series={card.weekSeries} emptyMessage="No distance planned for this week" />
		{:else}
			{@render chartPending(distanceFailed)}
		{/if}
	{:else if card.graphView === 'goal'}
		{#if DistanceChart}
			<DistanceChart
				series={card.goalSeries}
				emptyMessage="No weekly distances for this goal yet"
			/>
		{:else}
			{@render chartPending(distanceFailed)}
		{/if}
	{:else if PredictionChart}
		<PredictionChart
			data={card.splitHistory.forGoal}
			loading={false}
			error={historyError}
			domainEnd={card.raceDay}
			projections={card.chartLines}
			reference={card.goalReference}
			load={card.chartLoad}
		/>
	{:else}
		{@render chartPending(predictionFailed)}
	{/if}

	<!--
		The forecast note reads only under the prediction graph — the distance
		graphs answer a different question, and a race-day time sitting under a
		chart of kilometres would read as a caption for it.

		Its room is kept under all three. Letting it appear and vanish resized the
		card every time the picker moved, which is the jump this box exists to
		absorb.
	-->
	<div class="min-h-[3.75rem]">
		{#if card.graphView === 'prediction'}
			{#if card.raceForecast}
				<p class="mt-2 text-xs leading-relaxed text-card-foreground">{card.shortfallNote}</p>
				<p class="mt-1 text-xs leading-relaxed text-muted-foreground">{card.forecastBasis}</p>
				{#if !isRecentTrend(card.raceForecast.recent)}
					<p
						class="mt-1 text-xs leading-relaxed text-muted-foreground"
						data-testid="no-recent-line"
					>
						No trend line: {card.whyNoRecentTrend(card.raceForecast.recent)}
					</p>
				{/if}
			{:else if card.noForecastReason}
				<p class="mt-2 text-xs leading-relaxed text-muted-foreground">{card.noForecastReason}</p>
			{/if}
			{#if card.otherGoalNote}
				<p class="mt-1 text-xs leading-relaxed text-muted-foreground">{card.otherGoalNote}</p>
			{/if}
		{/if}
	</div>
{/snippet}
