<script lang="ts">
	import type { ScheduledTraining } from '#lib/server/trenara/types.js';
	import { Loader2 } from '@lucide/svelte';
	import type { SessionDetailStore } from '#lib/stores/session-detail.svelte.js';
	import { TerrainDraft } from '#lib/stores/setup-sheet.svelte.js';
	import { HEIGHT_DIFFERENCES, SURFACES } from '#lib/utils/session-setup.js';

	/** The terrain editor: surface, elevation and climb, staged and applied in one call. */
	let {
		training,
		store,
		oncommit
	}: {
		training: ScheduledTraining;
		store: SessionDetailStore;
		/** Runs the write, and closes the sheet if it landed. */
		oncommit: (run: () => Promise<boolean>) => void;
	} = $props();

	const draft = new TerrainDraft(() => training);

	// Seated from the session as it stands whenever this editor is showing it —
	// the draft is state the runner edits, so it cannot be a `$derived`, and a
	// fresh copy of the session (a background refresh) re-seats it.
	$effect(() => {
		draft.seat();
	});
</script>

<p class="mb-3 text-xs leading-relaxed text-muted-foreground">
	Where you are running today. All of it goes up in one call, so the sheet stays open until you
	apply it.
</p>

<p class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Surface</p>
<div class="grid grid-cols-3 gap-1.5">
	{#each SURFACES as surface (surface.value)}
		<button
			type="button"
			onclick={() => (draft.surface = surface.value)}
			aria-pressed={draft.surface === surface.value}
			class="rounded-lg border px-1 py-2.5 text-[11px] transition-colors {draft.surface ===
			surface.value
				? 'border-primary bg-primary/10 text-foreground'
				: 'border-border bg-muted text-muted-foreground hover:text-foreground'}"
		>
			{surface.label}
		</button>
	{/each}
</div>

<p class="mb-2 mt-4 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
	Elevation
</p>
<div class="grid grid-cols-2 gap-1.5">
	{#each HEIGHT_DIFFERENCES as height (height.value)}
		<button
			type="button"
			onclick={() => (draft.height = height.value)}
			aria-pressed={draft.height === height.value}
			class="rounded-lg border px-2 py-2 text-[11px] transition-colors {draft.height ===
			height.value
				? 'border-primary bg-primary/10 text-foreground'
				: 'border-border bg-muted text-muted-foreground hover:text-foreground'}"
		>
			{height.label}
			<!-- The scale is only useful if it says what it measures. These are
			     the thresholds the app publishes beside these same options. -->
			<span class="mt-0.5 block text-[10px] opacity-70">{height.detail}</span>
		</button>
	{/each}
</div>

<label class="mt-4 block">
	<span class="mb-2 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
		Altitude
	</span>
	<span class="flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2">
		<input
			type="number"
			inputmode="numeric"
			min="0"
			max="30000"
			step="10"
			bind:value={draft.climb}
			placeholder="0"
			class="w-full min-w-0 bg-transparent text-sm text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
		/>
		<span class="shrink-0 text-xs text-muted-foreground">m</span>
	</span>
	<span class="mt-1.5 block text-[11px] text-muted-foreground">
		{#if !draft.valid}
			<span class="text-destructive">Enter the altitude in metres, 0 or more.</span>
		{:else if draft.perKm != null}
			{Math.round(draft.perKm)} m D+ per km over this session{#if draft.bandDiffers}
				&nbsp;— that reads as <span class="text-foreground">{draft.bandLabel}</span>{/if}.
		{:else}
			Metres of ascent, if you know it. Leave at 0 if you don’t.
		{/if}
	</span>
</label>

<div class="mt-4 flex justify-end">
	<button
		type="button"
		disabled={store.pending === 'terrain' || !draft.valid}
		onclick={() => oncommit(() => store.setTerrain(draft.surface, draft.height, draft.metres))}
		class="inline-flex items-center gap-2 rounded-lg bg-primary-fill px-3 py-2 text-xs font-semibold text-primary-foreground transition-opacity disabled:opacity-60"
	>
		{#if store.pending === 'terrain'}
			<Loader2 class="h-3 w-3 animate-spin" />
		{/if}
		Apply
	</button>
</div>
