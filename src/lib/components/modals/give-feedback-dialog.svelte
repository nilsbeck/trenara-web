<script lang="ts">
	import type { ScheduledTraining, Entry } from '#lib/server/trenara/types.js';
	import { X, Loader2 } from '@lucide/svelte';
	import RpeSlider from '#lib/components/training/rpe-slider.svelte';
	import { rpeColors } from '#lib/components/training/rpe.js';
	import { RatingStore } from '#lib/stores/rating.svelte.js';

	/**
	 * `training` is accepted and not read: callers pass the pair, and the RPE
	 * dialog only ever needs the entry that was actually run. Kept in the
	 * signature so the call sites stay honest about what this is rating.
	 *
	 * `onRated` carries the entry the server answered with, so the week can
	 * hold the server's copy rather than the one this component patched.
	 */
	let {
		training: _training,
		entry,
		onRated
	}: {
		training: ScheduledTraining;
		entry: Entry;
		onRated?: (updated: Entry) => void;
	} = $props();

	let dialogEl: HTMLDialogElement | undefined = $state();
	const rating = new RatingStore();

	const currentColor = $derived(rpeColors[rating.value - 1]);

	// Called by `give-feedback-modal.svelte`, which owns the trigger button and imports this file
	// on the first tap so it stays out of the dashboard's own chunk.
	export function open() {
		rating.reset(entry.rpe);
		dialogEl?.showModal();
	}

	function close() {
		dialogEl?.close();
	}

	async function handleSubmit() {
		const rated = await rating.submit(entry.id);
		if (!rated) return;
		entry.rpe = rated.rpe;
		if (rated.updated) onRated?.(rated.updated);
		close();
	}
</script>

<dialog
	bind:this={dialogEl}
	class="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md rounded-lg border border-border bg-card p-0 shadow-xl backdrop:bg-black/50"
	onclick={(e) => {
		if (e.target === dialogEl) close();
	}}
>
	<div class="p-6">
		<div class="flex items-center justify-between mb-4">
			<h2 class="text-lg font-semibold text-card-foreground">Rate Perceived Exertion</h2>
			<button
				type="button"
				onclick={close}
				class="rounded-md p-1 text-muted-foreground hover:text-card-foreground"
			>
				<X class="h-5 w-5" />
			</button>
		</div>

		<div class="mb-6">
			<RpeSlider bind:value={rating.value} />
		</div>

		{#if rating.error}
			<p class="mb-4 text-sm text-destructive">{rating.error}</p>
		{/if}

		<div class="flex items-center justify-end gap-3">
			<button
				type="button"
				onclick={close}
				class="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground hover:text-card-foreground transition-colors"
			>
				Cancel
			</button>
			<button
				type="button"
				disabled={rating.submitting}
				onclick={handleSubmit}
				class="inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 transition-all duration-200"
				style="background-color: {currentColor};"
			>
				{#if rating.submitting}
					<Loader2 class="h-4 w-4 animate-spin" />
					Saving...
				{:else}
					Save
				{/if}
			</button>
		</div>
	</div>
</dialog>
