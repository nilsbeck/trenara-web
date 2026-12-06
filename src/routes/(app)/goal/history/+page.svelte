<script lang="ts">
	import type { PageServerData } from './$types';
	import { ArrowLeft, Archive } from '@lucide/svelte';
	import { addDays, parseLocalDateString } from '#lib/utils/date.js';

	let { data }: { data: PageServerData } = $props();

	/*
		Every date here is a bare `YYYY-MM-DD`, a local day. They used to go
		through `new Date()`, which reads that shape as UTC midnight: two in the
		morning in Berlin, so on race day itself — race still to run — the goal
		already read as Completed, and west of Greenwich every date showed as the
		day before (agents.md §9, Dates).
	*/
	function formatDate(day: string): string {
		const date = parseLocalDateString(day);
		if (!date) return day;
		return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
	}

	function durationWeeks(start: string, end: string): number {
		const from = parseLocalDateString(start);
		const to = parseLocalDateString(end);
		if (!from || !to) return 0;
		return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24 * 7));
	}

	// Goals are archived while they are still running, so the end date is what
	// tells a finished goal from the one currently being trained for. Finished
	// once race day is over, not once it has begun — or as soon as the race has
	// a result, which is the plainer proof. Without that, an afternoon's race
	// with its run synced from the watch, and the dashboard already saying
	// "Goal Completed", still read "In progress" here until midnight.
	function isCompleted(record: PageServerData['records'][number]): boolean {
		if (record.result_time) return true;
		const day = parseLocalDateString(record.end_date);
		return day !== null && addDays(day, 1).getTime() <= Date.now();
	}
</script>

<div class="mx-auto max-w-4xl">
	<div class="mb-6">
		<a
			href="/goal"
			class="inline-flex items-center gap-1.5 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
			aria-label="Back to goal"
		>
			<ArrowLeft class="h-5 w-5" />
		</a>
	</div>

	<div class="rounded-lg border border-border bg-card shadow-sm p-6">
		<div class="flex items-center gap-3 mb-6">
			<Archive class="h-6 w-6 text-primary-text" />
			<h2 class="text-xl font-semibold text-card-foreground">Goal History</h2>
		</div>

		{#if data.records.length === 0}
			<p class="text-sm text-muted-foreground">
				No archived goals yet. Goals are recorded automatically once you visit the goal page.
			</p>
		{:else}
			<div class="overflow-x-auto">
				<table class="w-full text-sm">
					<thead>
						<tr class="border-b border-border bg-muted/50">
							<th class="px-4 py-2.5 text-left font-medium text-muted-foreground">Goal</th>
							<th class="px-4 py-2.5 text-left font-medium text-muted-foreground">Distance</th>
							<th class="px-4 py-2.5 text-left font-medium text-muted-foreground">Target Time</th>
							<th class="px-4 py-2.5 text-left font-medium text-muted-foreground"
								>Final Prediction</th
							>
							<th class="px-4 py-2.5 text-left font-medium text-muted-foreground">Result</th>
							<th class="px-4 py-2.5 text-left font-medium text-muted-foreground">Period</th>
							<th class="px-4 py-2.5 text-left font-medium text-muted-foreground">Duration</th>
							<th class="px-4 py-2.5 text-left font-medium text-muted-foreground">Status</th>
						</tr>
					</thead>
					<tbody>
						{#each data.records as record, i (record.id)}
							<tr class={i < data.records.length - 1 ? 'border-b border-border' : ''}>
								<td class="px-4 py-2.5 font-medium text-card-foreground">{record.goal_name}</td>
								<td class="px-4 py-2.5 text-card-foreground">{record.distance}</td>
								<td class="px-4 py-2.5 text-card-foreground">
									<div>{record.goal_time}</div>
									<div class="text-xs text-muted-foreground">{record.goal_pace}</div>
								</td>
								<td class="px-4 py-2.5 text-card-foreground">
									{#if record.final_predicted_time}
										<div>{record.final_predicted_time}</div>
										<div class="text-xs text-muted-foreground">
											{record.final_predicted_pace ?? ''}
										</div>
									{:else}
										<span class="text-muted-foreground">N/A</span>
									{/if}
								</td>
								<!-- The time the watch recorded, and the distance it measured, which
								     is rarely the race's nominal one: the pace is what compares. -->
								<td class="px-4 py-2.5 text-card-foreground">
									{#if record.result_time}
										<div class="font-medium">{record.result_time}</div>
										<div class="text-xs text-muted-foreground">
											{[record.result_pace, record.result_distance].filter(Boolean).join(' · ')}
										</div>
									{:else}
										<span aria-hidden="true" class="text-muted-foreground">—</span>
										<span class="sr-only">No result recorded</span>
									{/if}
								</td>
								<td class="px-4 py-2.5 text-card-foreground">
									<div>{formatDate(record.start_date)}</div>
									<div class="text-xs text-muted-foreground">{formatDate(record.end_date)}</div>
								</td>
								<td class="px-4 py-2.5 text-card-foreground">
									{durationWeeks(record.start_date, record.end_date)} weeks
								</td>
								<td class="px-4 py-2.5">
									{#if isCompleted(record)}
										<span
											class="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
										>
											Completed
										</span>
									{:else}
										<span
											class="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary-text"
										>
											In progress
										</span>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>
</div>
