<!--
	The calendar in a frame of fixed width, for the visual render tests —
	the dashboard's, or the offline page's drawn from a kept plan. Nothing here
	but the frame: the calendars are the real ones.
-->
<script lang="ts">
	import Calendar from '#lib/components/calendar/calendar.svelte';
	import OfflineCalendar from '#lib/components/calendar/offline-calendar.svelte';
	import type { Schedule } from '#lib/server/trenara/types.js';
	import type { OfflinePlan } from '#lib/utils/offline-plan.js';

	let {
		schedule,
		today,
		width = 420,
		offline = false
	}: { schedule: Schedule; today: Date; width?: number; offline?: boolean } = $props();

	// svelte-ignore state_referenced_locally
	const plan: OfflinePlan = {
		version: 2,
		savedAt: today.getTime(),
		months: [{ month: '2026-08', schedule }]
	};
</script>

<div class="bg-background p-4" style="width: {width}px" data-testid="visual-frame">
	{#if offline}
		<OfflineCalendar {plan} {today} />
	{:else}
		<Calendar {today} {schedule} />
	{/if}
</div>
