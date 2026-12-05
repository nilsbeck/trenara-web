<!--
	The calendar as a phone shows it, in a frame of fixed width, for the visual
	render tests. Nothing here but the frame: the calendar is the real one.
-->
<script lang="ts">
	import Calendar from '#lib/components/calendar/calendar.svelte';
	import type { Schedule } from '#lib/server/trenara/types.js';

	let { schedule, today }: { schedule: Schedule; today: Date } = $props();
</script>

<div class="bg-background p-4" style="width: 420px" data-testid="visual-frame">
	<Calendar {today} {schedule} />
</div>
