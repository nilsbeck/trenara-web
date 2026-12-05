<script lang="ts">
	import { browser } from '$app/env';
	import { getCalendarStore } from '#lib/stores/calendar.svelte.js';
	import { Tab } from '#lib/stores/calendar.svelte.js';
	import { NutritionStore } from '#lib/stores/nutrition.svelte.js';
	import TrainingDetails from './training-details.svelte';
	import StrengthDetails from './strength-details.svelte';
	import NutritionDetails from './nutrition-details.svelte';
	import ActivityList from './activity-list.svelte';
	import SessionSwitcher from './session-switcher.svelte';
	import type { RaceTarget } from '#lib/utils/race-target.js';

	let {
		raceTarget = null,
		raceForecast = null
	}: {
		/** Handed through to the race card; see `training-details.svelte`. */
		raceTarget?: RaceTarget | null;
		raceForecast?: { seconds: number; distance: number | null } | null;
	} = $props();

	const store = getCalendarStore();

	let activeTab = $state<Tab>(Tab.Training);

	// The tab's advice, fetched lazily (`#lib/stores/nutrition`).
	const nutrition = new NutritionStore();

	function retryNutrition() {
		if (store.selectedDateString) {
			void nutrition.load(store.selectedDateString, store.scheduleRevision);
		}
	}

	// ── Derived helpers ────────────────────────────────────────────
	const hasTraining = $derived(store.filteredTrainings.length > 0);
	const hasStrength = $derived(store.filteredStrengthTrainings.length > 0);
	// What the runner did that no session claimed: an extra run, a swim, a ride
	// on a rest day. The tab only exists on a day that has some.
	const hasActivities = $derived(store.selectedActivities.length > 0);

	// Show Nutrition tab whenever there's a training — nutrition data is fetched
	// lazily from the API (the nutritional_advice field on the training object is
	// always empty; actual data comes from /api/v1/nutrition).
	const hasNutrition = $derived(store.filteredTrainings.length > 0);

	const availableTabs = $derived.by(() => {
		const tabs: Tab[] = [];
		if (hasTraining) tabs.push(Tab.Training);
		if (hasStrength) tabs.push(Tab.Strength);
		if (hasActivities) tabs.push(Tab.Activities);
		if (hasNutrition) tabs.push(Tab.Nutrition);
		return tabs;
	});

	// Auto-select tab when selected date changes
	$effect(() => {
		const _ = store.selectedDateString;
		// Drop the advice held, so it re-fetches for the new date
		nutrition.forget();

		if (hasTraining) {
			activeTab = Tab.Training;
		} else if (hasStrength) {
			activeTab = Tab.Strength;
		} else if (hasActivities) {
			activeTab = Tab.Activities;
		} else if (hasNutrition) {
			activeTab = Tab.Nutrition;
		} else {
			activeTab = Tab.Training;
		}
	});

	// Fetch nutrition data when the Nutrition tab becomes active (browser-only),
	// and again if the plan it is advice for has changed since.
	$effect(() => {
		const revision = store.scheduleRevision;
		if (browser && activeTab === Tab.Nutrition && store.selectedDateString) {
			void nutrition.load(store.selectedDateString, revision);
		}
	});

	const TAB_LABELS: Record<Tab, string> = {
		[Tab.Training]: 'Training',
		[Tab.Strength]: 'Strength',
		[Tab.Nutrition]: 'Nutrition',
		[Tab.Activities]: 'Activities'
	};

	// The day's first session unless the runner picked another (`SessionSwitcher`).
	const selectedTraining = $derived(store.selectedTraining);
	// Paired by `#lib/utils/entry-match`, so a session swapped to a ride finds
	// the ride — not only a run, as when this took the day's first `run` entry.
	const selectedEntry = $derived(store.selectedEntry);
	const selectedStrength = $derived(
		store.filteredStrengthTrainings.length > 0 ? store.filteredStrengthTrainings[0] : null
	);

	const nutritionDate = $derived.by(() => {
		return selectedTraining?.day_long ?? null;
	});
</script>

{#if store.selectedDate}
	<div class="rounded-xl bg-card shadow-lg border border-border overflow-hidden">
		{#if availableTabs.length > 0}
			<div class="flex border-b border-border">
				{#each availableTabs as tab (tab)}
					<button
						type="button"
						class="flex-1 px-4 py-2.5 text-sm font-medium transition-colors"
						class:text-foreground={activeTab === tab}
						class:border-b-2={activeTab === tab}
						class:border-primary={activeTab === tab}
						class:text-muted-foreground={activeTab !== tab}
						class:hover:text-foreground={activeTab !== tab}
						onclick={() => (activeTab = tab)}>{TAB_LABELS[tab]}</button
					>
				{/each}
			</div>
		{/if}

		<div class="p-4">
			{#if activeTab === Tab.Training}
				<SessionSwitcher
					sessions={store.filteredTrainings}
					selected={store.selectedSessionIndex}
					onselect={(i) => store.selectSession(i)}
				/>
				<TrainingDetails
					selectedDate={store.selectedDateString}
					training={selectedTraining}
					entry={selectedEntry}
					isLoading={store.isLoading}
					onScheduleChanged={() => {
						// planChanged() re-runs the page load too, so the cards beside
						// the calendar move with it — no second refreshAll needed —
						// and it marks the months the refresh itself cannot see, so a
						// session moved into next month is not still sitting on its old
						// day when the runner pages over to it.
						store.planChanged();
					}}
					onTrainingChanged={(updated) => store.replaceTraining(updated)}
					onEntryChanged={(updated) => store.replaceEntry(updated)}
					{raceTarget}
					{raceForecast}
				/>
			{:else if activeTab === Tab.Strength}
				<StrengthDetails
					selectedDate={store.selectedDateString}
					strengthData={selectedStrength}
					isLoading={store.isLoading}
				/>
			{:else if activeTab === Tab.Activities}
				<ActivityList activities={store.selectedActivities} isLoading={store.isLoading} />
			{:else if activeTab === Tab.Nutrition}
				<NutritionDetails
					selectedDate={store.selectedDateString}
					{nutritionDate}
					nutritionData={nutrition.data}
					error={nutrition.error}
					onRetry={retryNutrition}
					isLoading={nutrition.loading || store.isLoading}
				/>
			{/if}
		</div>
	</div>
{/if}
