<script lang="ts">
	import { Clock, Gauge, Route, Star } from '@lucide/svelte';
	import type { MetricRow } from '#lib/stores/session-card.svelte.js';

	/**
	 * The plan beside what was run, one row per measure. A column appears only
	 * when there is something to put in it: the plan when the day had a
	 * session, the actual when something was recorded.
	 */
	let { rows }: { rows: MetricRow[] } = $props();

	const ICON = {
		distance: Route,
		core: Route,
		time: Clock,
		heartrate: Gauge,
		elevation: Gauge,
		rpe: Star
	} as const;

	const hasPlan = $derived(rows.some((row) => row.plan !== null));
	const hasActual = $derived(rows.some((row) => row.key !== 'rpe' && row.actual !== null));
</script>

<div>
	<h4 class="mb-2 text-sm font-medium text-foreground">Metrics</h4>
	<div class="overflow-hidden rounded-lg border border-border">
		<table class="w-full text-sm">
			<thead>
				<tr class="bg-muted">
					<th class="px-3 py-2 text-left font-medium text-muted-foreground">Metric</th>
					{#if hasPlan}
						<th class="px-3 py-2 text-right font-medium text-muted-foreground">Plan</th>
					{/if}
					{#if hasActual}
						<th class="px-3 py-2 text-right font-medium text-muted-foreground">Actual</th>
					{/if}
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.key)}
					{@const Icon = ICON[row.key]}
					<tr class="border-t border-border">
						<td class="px-3 py-2 text-muted-foreground">
							<div class="flex items-center gap-1.5">
								<Icon class="h-3.5 w-3.5" />
								{row.label}
							</div>
						</td>
						{#if hasPlan}
							<td class="px-3 py-2 text-right text-foreground">{row.plan}</td>
						{/if}
						{#if hasActual}
							{#if row.key === 'rpe'}
								<td class="px-3 py-2 text-right">
									{#if row.actual != null}
										<span class="font-medium text-foreground">{row.actual}</span>
										<span class="text-xs text-muted-foreground">/10</span>
									{:else}
										<span class="text-muted-foreground">-</span>
									{/if}
								</td>
							{:else}
								<td class="px-3 py-2 text-right text-foreground">{row.actual}</td>
							{/if}
						{/if}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>
