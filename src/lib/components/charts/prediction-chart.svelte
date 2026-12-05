<script lang="ts">
	import { Loader2, TrendingDown } from '@lucide/svelte';
	import { secondsToTimeString, secondsToPaceString, formatDateShort } from '#lib/utils/format.js';
	import { formatDelta } from '#lib/utils/prediction-graph.js';
	import {
		createPredictionChartModel,
		HEIGHT,
		LINE,
		PAD,
		TOOLTIP_LINE_H,
		type PredictionChartInput
	} from '#lib/stores/prediction-chart.svelte.js';

	// What each input means is written on `PredictionChartInput`.
	let {
		data = [],
		loading = false,
		error = null,
		timeLabel = 'Predicted Time',
		paceLabel = 'Predicted Pace',
		domainEnd = null,
		projections = [],
		reference = null,
		load = []
	}: Partial<Omit<PredictionChartInput, 'width'>> & {
		data: PredictionChartInput['data'];
		loading?: boolean;
		error?: string | null;
		/** Axis captions — the series differs per chart (goal distance vs. 10K). */
		timeLabel?: string;
		paceLabel?: string;
	} = $props();

	let containerWidth = $state(500);

	// The geometry and the scrub (`#lib/stores/prediction-chart`).
	const chart = createPredictionChartModel(() => ({
		data,
		domainEnd,
		projections,
		reference,
		load,
		width: containerWidth
	}));

	function handlePointer(e: PointerEvent) {
		const svg = (e.currentTarget as HTMLElement).querySelector('svg');
		if (svg) chart.pointAt(e.clientX, svg.getBoundingClientRect());
	}

	function handleKey(e: KeyboardEvent) {
		if (chart.key(e.key)) e.preventDefault();
	}
</script>

<div class="w-full min-w-0" bind:clientWidth={containerWidth}>
	{#if loading}
		<div class="flex items-center justify-center py-12">
			<Loader2 class="h-5 w-5 animate-spin text-muted-foreground" />
			<span class="ml-2 text-sm text-muted-foreground">Loading chart data...</span>
		</div>
	{:else if error}
		<div class="flex flex-col items-center justify-center py-12">
			<p class="text-sm font-medium text-destructive">Chart Error</p>
			<p class="mt-1 text-xs text-muted-foreground">{error}</p>
		</div>
	{:else if data.length === 0}
		<div class="flex flex-col items-center justify-center py-12 text-center">
			<TrendingDown class="mb-3 h-9 w-9 text-muted-foreground/40" />
			<p class="text-sm font-medium text-muted-foreground">No prediction data yet</p>
			<p class="mt-1 text-xs text-muted-foreground">
				Complete training sessions to start tracking your prediction trends
			</p>
		</div>
	{:else}
		<!--
			One series, so no legend box: the axis captions name both readings of
			the line, which a legend of one entry could not do.
		-->
		<!--
			Two lines of room whether or not two are used. The prediction chart
			carries a third entry when a forecast is drawn and wraps; the distance
			charts never do. Letting the row size itself makes the card jump by a
			line every time the picker moves between them.
		-->
		<div class="mb-0.5 flex min-h-[2.25rem] flex-wrap items-center gap-x-4 gap-y-0.5 text-xs">
			<span class="flex items-center gap-2">
				<span class="inline-block h-2.5 w-2.5 rounded-full" style="background:{LINE}"></span>
				<span class="text-muted-foreground">{timeLabel}</span>
			</span>
			{#if chart.ratio !== null}
				<span class="text-muted-foreground">· {paceLabel} on the right</span>
			{/if}
			<!-- A dashed swatch, so the caption says which line is arithmetic. -->
			{#each projections as series (series.label)}
				<span class="flex items-center gap-2">
					<svg width="14" height="2" aria-hidden="true" class="shrink-0">
						<line
							x1="0"
							y1="1"
							x2="14"
							y2="1"
							stroke={series.colour}
							stroke-width="2"
							stroke-dasharray="4,3"
						/>
					</svg>
					<span class="text-muted-foreground">{series.label}</span>
				</span>
			{/each}
			<!--
				Text only, and short: a swatch would promise the bars are a series to
				read, and a longer caption is the line that pushes this row onto a
				third line on a phone.
			-->
			{#if chart.loadBars.length > 0}
				<span class="text-muted-foreground">· bars: km to come</span>
			{/if}
		</div>

		<!--
			The plot is absolutely positioned inside a box of fixed height, so it
			contributes nothing to the card's content width.

			It has to be nothing, not merely "100%": a card sized to its content
			grows to fit whatever intrinsic width the chart claims, and the chart
			then measures that new width and claims it again. Both a pixel `width`
			and a `viewBox` supply such an intrinsic width, which is why setting
			`width="100%"` alone did not stop the card widening on every switch.
			Out of flow, the chart can only ever fit the card.
		-->
		<div
			class="relative w-full touch-pan-y rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			style="height:{HEIGHT}px"
			role="slider"
			tabindex="0"
			aria-label="{timeLabel} over time"
			aria-valuemin={0}
			aria-valuemax={Math.max(0, chart.stops.length - 1)}
			aria-valuenow={chart.hoverStop !== null && chart.hoverStop >= 0 ? chart.hoverStop : 0}
			aria-valuetext={chart.valueText}
			onpointermove={handlePointer}
			onpointerdown={handlePointer}
			onpointerleave={(e) => chart.leave(e.pointerType)}
			onkeydown={handleKey}
			onblur={() => chart.clear()}
		>
			<svg
				viewBox="0 0 {Math.max(1, containerWidth)} {HEIGHT}"
				preserveAspectRatio="xMidYMid meet"
				class="absolute inset-0 h-full w-full select-none"
				aria-hidden="true"
			>
				<defs>
					<linearGradient id="prediction-fill" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0%" stop-color={LINE} stop-opacity="0.28" />
						<stop offset="100%" stop-color={LINE} stop-opacity="0.02" />
					</linearGradient>
				</defs>

				<g transform="translate({PAD.left},{PAD.top})">
					<line x1={0} y1={0} x2={0} y2={chart.ch} stroke="currentColor" class="text-border" />
					<line
						x1={0}
						y1={chart.ch}
						x2={chart.cw}
						y2={chart.ch}
						stroke="currentColor"
						class="text-border"
					/>
					<!--
						The pace axis gets its own rule, on the same terms as the time
						one. Its labels were sitting off the right edge against nothing,
						reading as numbers that had drifted loose rather than as a scale.
						Only when there is a pace to show: without a consistent ratio the
						right-hand labels are dropped, and a rule with nothing beside it
						would just be a line.
					-->
					{#if chart.ratio !== null}
						<line
							x1={chart.cw}
							y1={0}
							x2={chart.cw}
							y2={chart.ch}
							stroke="currentColor"
							class="text-border"
						/>
					{/if}

					<!-- Time on the left, and the very same gridline read as a pace on
				     the right. Two units, one scale — never two scales. -->
					{#each chart.yTicks as tick (tick)}
						{@const y = chart.yPos(tick)}
						<text
							x={-8}
							{y}
							text-anchor="end"
							dominant-baseline="middle"
							class="fill-current text-muted-foreground"
							style="font-size:10px"
						>
							{secondsToTimeString(tick)}
						</text>
						{#if chart.ratio !== null}
							<text
								x={chart.cw + 8}
								{y}
								text-anchor="start"
								dominant-baseline="middle"
								class="fill-current text-muted-foreground"
								style="font-size:10px"
							>
								{secondsToPaceString(tick * chart.ratio)}
							</text>
						{/if}
					{/each}

					<!-- The goal itself, to read the series against. -->
					{#if reference}
						{@const ry = chart.yPos(reference.seconds)}
						<line
							x1={0}
							y1={ry}
							x2={chart.cw}
							y2={ry}
							stroke="currentColor"
							class="text-muted-foreground"
							stroke-dasharray="6,4"
							opacity="0.7"
						/>
						<!--
							Below the line, where the goal is the floor and the space under
							it is empty. Above it is where the prediction lives and where a
							forecast closing on the goal arrives, which is how this label
							came to be printed over the line it was describing. Flipped back
							above only when the goal sits too low for the text to fit.
						-->
						<text
							x={chart.cw}
							y={ry + 11 > chart.ch ? ry - 4 : ry + 11}
							text-anchor="end"
							class="fill-current text-muted-foreground"
							style="font-size:9px"
						>
							{reference.label}
						</text>
					{/if}

					<!--
						The training still to come, under everything else. Faint enough to
						read as ground rather than as a series, but present enough that the
						forecast above it can be seen easing off where the weeks do.
					-->
					{#each chart.loadBars as bar, i (i)}
						<rect
							x={bar.x}
							y={bar.y}
							width={bar.width}
							height={bar.height}
							class="fill-muted-foreground"
							opacity="0.16"
						/>
					{/each}

					<path d={chart.areaPath} fill="url(#prediction-fill)" stroke="none" />

					<!--
						Forecasts, under the recorded line so they never obscure it, and
						never filled: the area under the measured series says "this
						happened", and there is nothing under a projection to shade.
					-->
					{#each projections as series, si (series.label)}
						<path
							d={chart.projectionPath(series)}
							fill="none"
							stroke={series.colour}
							stroke-width="2"
							stroke-dasharray="5,4"
							stroke-linecap="round"
							opacity="0.9"
						/>
						<!--
							A dot on every vertex, which is every week of the plan: the
							places the line changes slope are exactly the places worth
							asking about, and until now the whole projected half of the
							chart had nothing to hover.
						-->
						{#each series.points as point, pi (point.date)}
							<circle
								cx={chart.xAt(new Date(point.date).getTime())}
								cy={chart.yPos(point.seconds)}
								r={chart.hover?.series === si && chart.hover?.point === pi ? 5 : 3}
								fill={series.colour}
								class="stroke-card"
								stroke-width="1.5"
								opacity="0.9"
							/>
						{/each}
					{/each}

					{#if data.length > 1}
						<path
							d={chart.linePath}
							fill="none"
							stroke={LINE}
							stroke-width="2"
							stroke-linejoin="round"
							stroke-linecap="round"
						/>
					{/if}

					{#each data as d, i (d.date)}
						{@const isLatest = i === data.length - 1}
						<circle
							cx={chart.xPos(i)}
							cy={chart.yPos(d.predictedTime)}
							r={(chart.hover?.series === -1 && chart.hover?.point === i) || isLatest ? 5 : 3.5}
							fill={LINE}
							class="stroke-card"
							stroke-width="2"
						/>
					{/each}

					{#each chart.xLabels as { x, label, date, isLatest } (date)}
						<text
							{x}
							y={chart.ch + 17}
							text-anchor="middle"
							class="fill-current"
							class:text-foreground={isLatest}
							class:text-muted-foreground={!isLatest}
							style="font-size:11px;font-weight:{isLatest ? 600 : 400}"
						>
							{label}
						</text>
					{/each}

					{#if chart.endLabel}
						<text
							x={chart.endLabel.x}
							y={chart.ch + 17}
							text-anchor="middle"
							class="fill-current text-muted-foreground"
							style="font-size:11px"
						>
							{chart.endLabel.label}
						</text>
					{/if}

					<text
						x={chart.cw / 2}
						y={chart.ch + 34}
						text-anchor="middle"
						class="fill-current text-muted-foreground"
						style="font-size:11px"
					>
						{domainEnd ? 'Date' : 'Date recorded'}
					</text>

					<!--
						Nothing in here takes the pointer.

						The crosshair and the tooltip are drawn above the surface that
						tracks the mouse, so without this they intercept it: moving onto
						the tooltip fires `mouseleave` on the surface underneath, the
						hover clears, the tooltip vanishes — and since the pointer has
						not moved again, nothing brings it back. The tooltip sits over
						the top of the plot, which is where the readings are, so what
						survived was a band near the bottom that the tooltip never
						covers.
					-->
					{#if chart.hovered && chart.tooltip}
						<g class="pointer-events-none">
							<line
								x1={chart.hovered.x}
								y1={0}
								x2={chart.hovered.x}
								y2={chart.ch}
								stroke="currentColor"
								class="text-muted-foreground"
								stroke-dasharray="2,2"
								opacity="0.5"
							/>
							<rect
								x={chart.tooltip.x}
								y={4}
								width={chart.tooltip.width}
								height={chart.tooltip.height}
								rx="6"
								class="fill-popover stroke-border"
								stroke-width="1"
							/>
							<text
								x={chart.tooltip.x + 10}
								y={21}
								class="fill-current text-popover-foreground"
								style="font-size:11px;font-weight:600"
							>
								{chart.hovered.title}
							</text>
							{#each chart.hovered.lines as line, i (i)}
								<text
									x={chart.tooltip.x + 10}
									y={38 + i * TOOLTIP_LINE_H}
									class="fill-current text-muted-foreground"
									style="font-size:11px"
								>
									{line}
								</text>
							{/each}
						</g>
					{/if}
				</g>
			</svg>
		</div>

		<!--
			Where the prediction stands, and how far it has come — the read-out the
			distance charts carry, answering the question this card exists for.
		-->
		{#if chart.summary}
			<div class="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
				<span class="font-semibold text-foreground">{chart.summary.latest.formattedTime}</span>
				{#if chart.summary.hasTrend && Math.round(chart.summary.gainedSeconds) !== 0}
					<!-- No sign glyph: "faster" and "slower" already carry the
					     direction, and "−8:05 faster" reads as a contradiction. -->
					<span
						class:text-foreground={chart.summary.gainedSeconds > 0}
						class="text-muted-foreground"
					>
						{formatDelta(chart.summary.gainedSeconds)}
						{chart.summary.gainedSeconds > 0 ? 'faster' : 'slower'} since {formatDateShort(
							data[0].date
						)}
					</span>
				{:else}
					<span class="text-muted-foreground">{chart.summary.latest.formattedPace}</span>
				{/if}
			</div>
		{/if}
	{/if}
</div>
