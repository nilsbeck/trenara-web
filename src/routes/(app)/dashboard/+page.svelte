<script lang="ts">
	import type { PageServerData } from './$types';
	import { DashboardCardsStore } from '#lib/stores/dashboard-cards.svelte.js';
	import Calendar from '#lib/components/calendar/calendar.svelte';
	import GoalCardShare from '#lib/components/goal/goal-card-share.svelte';
	import DashboardColumns from '#lib/components/dashboard/dashboard-columns.svelte';
	import DashboardCards from '#lib/components/dashboard/dashboard-cards.svelte';
	import { saveOfflineCards } from '#lib/utils/offline-plan.js';
	import { timeStringToSeconds } from '#lib/utils/format.js';

	let { data }: { data: PageServerData } = $props();

	// What a background refresh brought back, read through to the load's own
	// data (`#lib/stores/dashboard-cards`).
	const cardsStore = new DashboardCardsStore();

	const goal = $derived(cardsStore.refreshed?.goal ?? data.goal);
	const userStats = $derived(cardsStore.refreshed?.userStats ?? data.userStats);

	// Not part of `refreshed`: the manual refresh button only ever re-fetched
	// goal and stats, never the chart, and this keeps that unchanged rather
	// than reaching for a third endpoint response to widen it.
	const history = $derived(data.history);

	// What the race-time dialog offers as the forecast: the coach's prediction
	// over the goal's distance, which the dialog carries to the race's own.
	const raceForecast = $derived.by(() => {
		const seconds = timeStringToSeconds(userStats?.best_times?.time_for_goal);
		return seconds > 0 ? { seconds, distance: goal?.distance_value ?? null } : null;
	});

	// What the cards draw, kept on the device for the offline page
	// (`#lib/utils/offline-plan`); the calendar keeps the months itself.
	// Storage is outside Svelte, which is what an effect is for. Again after a
	// background refresh, since that is newer than what the load read.
	$effect(() => {
		saveOfflineCards({ savedAt: Date.now(), goal, userStats, history: history.records });
	});

	const refreshPageData = () => cardsStore.refresh();
</script>

<DashboardColumns>
	{#snippet cards()}
		<DashboardCards
			{goal}
			{userStats}
			history={history.records}
			historyError={history.error}
			raceResult={data.raceResult}
		>
			{#snippet headerExtra()}
				{#if goal}
					<GoalCardShare share={data.share} goalName={goal.name} />
				{/if}
			{/snippet}
		</DashboardCards>
	{/snippet}

	{#snippet calendar()}
		<Calendar
			today={new Date()}
			schedule={data.schedule}
			openingView={data.openingView}
			raceTarget={data.raceTarget}
			{raceForecast}
			{refreshPageData}
		/>
	{/snippet}
</DashboardColumns>
