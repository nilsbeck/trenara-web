<script lang="ts">
	/*
		The day's activities that no planned session claimed — a second run, a
		swim, a ride on a rest day (`#lib/utils/entry-match`). Read-only by
		design: the offline page draws it too, and nothing here may ever change
		the plan.

		Each is a native <details>, so the cards fold without any state of their
		own: a day with several stays a list of one-line rows until one is opened.
		A day with just one opens it, since there is nothing to save space from.
	*/
	import type { Entry } from '#lib/server/trenara/types.js';
	import {
		Activity,
		Bike,
		ChevronDown,
		Clock,
		Dumbbell,
		Footprints,
		Gauge,
		HeartPulse,
		MessageCircle,
		Mountain,
		Route,
		Star,
		WavesHorizontal
	} from '@lucide/svelte';
	import { entryClockTime, entryKind } from '#lib/utils/entry-match.js';
	import Loading from '#lib/components/shared/loading.svelte';

	let {
		activities,
		isLoading
	}: {
		activities: readonly Entry[];
		isLoading: boolean;
	} = $props();

	/** A figure the upstream sent but that says nothing — a swim's `0km`, an empty pace. */
	function shown(value: string | null | undefined, measured = true): string {
		return value && measured ? value : '-';
	}
</script>

{#if isLoading}
	<Loading />
{:else if activities.length === 0}
	<div class="flex items-center justify-center py-8">
		<p class="text-sm text-muted-foreground">No other activities on this day.</p>
	</div>
{:else}
	<ul class="flex flex-col gap-2" data-testid="activity-list">
		{#each activities as activity (activity.id)}
			{@const kind = entryKind(activity)}
			{@const clock = entryClockTime(activity)}
			<li>
				<details
					class="group rounded-lg border border-border bg-muted/40"
					open={activities.length === 1}
				>
					<summary
						class="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 [&::-webkit-details-marker]:hidden"
					>
						<span
							class="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary-text"
							aria-hidden="true"
						>
							{#if kind === 'run'}
								<Footprints class="h-4 w-4" />
							{:else if kind === 'bike'}
								<Bike class="h-4 w-4" />
							{:else if kind === 'swim'}
								<WavesHorizontal class="h-4 w-4" />
							{:else if kind === 'strength'}
								<Dumbbell class="h-4 w-4" />
							{:else}
								<Activity class="h-4 w-4" />
							{/if}
						</span>
						<span class="min-w-0 flex-1">
							<span class="block truncate text-sm font-medium text-foreground">
								{activity.name}
							</span>
							<span class="block text-xs tabular-nums text-muted-foreground">
								{[clock, activity.distance_value > 0 ? activity.distance : null, activity.time]
									.filter(Boolean)
									.join(' · ')}
							</span>
						</span>
						<ChevronDown
							class="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
							aria-hidden="true"
						/>
					</summary>

					<div class="flex flex-col gap-3 border-t border-border px-3 py-3">
						{#if activity.notification?.content}
							<div class="flex gap-2">
								<MessageCircle
									class="mt-0.5 h-4 w-4 shrink-0 text-primary-text"
									aria-hidden="true"
								/>
								<p class="text-sm leading-relaxed text-foreground">
									{activity.notification.content}
								</p>
							</div>
						{/if}
						<dl class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
							<div class="flex items-center justify-between gap-2">
								<dt class="flex items-center gap-1.5 text-muted-foreground">
									<Route class="h-3.5 w-3.5" aria-hidden="true" />Distance
								</dt>
								<dd class="tabular-nums text-foreground">
									{shown(activity.distance, activity.distance_value > 0)}
								</dd>
							</div>
							<div class="flex items-center justify-between gap-2">
								<dt class="flex items-center gap-1.5 text-muted-foreground">
									<Clock class="h-3.5 w-3.5" aria-hidden="true" />Time
								</dt>
								<dd class="tabular-nums text-foreground">{shown(activity.time)}</dd>
							</div>
							<div class="flex items-center justify-between gap-2">
								<dt class="flex items-center gap-1.5 text-muted-foreground">
									<Gauge class="h-3.5 w-3.5" aria-hidden="true" />Pace
								</dt>
								<dd class="tabular-nums text-foreground">
									{shown(activity.pace, activity.pace_value > 0)}
								</dd>
							</div>
							<div class="flex items-center justify-between gap-2">
								<dt class="flex items-center gap-1.5 text-muted-foreground">
									<HeartPulse class="h-3.5 w-3.5" aria-hidden="true" />Heartrate
								</dt>
								<dd class="tabular-nums text-foreground">{activity.avg_heartbeat ?? '-'}</dd>
							</div>
							<div class="flex items-center justify-between gap-2">
								<dt class="flex items-center gap-1.5 text-muted-foreground">
									<Mountain class="h-3.5 w-3.5" aria-hidden="true" />Elevation
								</dt>
								<dd class="tabular-nums text-foreground">{activity.total_altitude ?? '-'}</dd>
							</div>
							<div class="flex items-center justify-between gap-2">
								<dt class="flex items-center gap-1.5 text-muted-foreground">
									<Star class="h-3.5 w-3.5" aria-hidden="true" />RPE
								</dt>
								<dd class="tabular-nums text-foreground">
									{activity.rpe != null ? `${activity.rpe}/10` : '-'}
								</dd>
							</div>
						</dl>
					</div>
				</details>
			</li>
		{/each}
	</ul>
{/if}
