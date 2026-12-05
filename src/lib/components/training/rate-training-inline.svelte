<script lang="ts">
	import type { Entry } from '#lib/server/trenara/types.js';
	import { Loader2, Star } from '@lucide/svelte';
	import RpeSlider from '#lib/components/training/rpe-slider.svelte';
	import { rpeColors } from '#lib/components/training/rpe.js';
	import { RatingStore } from '#lib/stores/rating.svelte.js';

	/**
	 * `onRated` carries the entry the server answered with, so the week can
	 * hold the server's copy rather than the one this component patched.
	 */
	let {
		entry,
		onRated
	}: {
		entry: Entry;
		onRated?: (updated: Entry) => void;
	} = $props();

	const rating = new RatingStore();

	const currentColor = $derived(rpeColors[rating.value - 1]);

	async function handleSubmit() {
		const rated = await rating.submit(entry.id);
		if (!rated) return;
		entry.rpe = rated.rpe;
		if (rated.updated) onRated?.(rated.updated);
	}
</script>

<div class="rounded-lg border border-border bg-card p-4">
	<div class="flex items-center gap-2 mb-3">
		<Star class="h-4 w-4 text-amber-500" />
		<h4 class="text-sm font-semibold text-foreground">How did this training feel?</h4>
	</div>

	<RpeSlider bind:value={rating.value} />

	{#if rating.error}
		<p class="mt-3 text-sm text-destructive">{rating.error}</p>
	{/if}

	<!-- Submit -->
	<button
		type="button"
		disabled={rating.submitting}
		onclick={handleSubmit}
		class="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 transition-all duration-200"
		style="background-color: {currentColor};"
	>
		{#if rating.submitting}
			<Loader2 class="h-4 w-4 animate-spin" />
			Saving...
		{:else}
			Rate training
		{/if}
	</button>
</div>
