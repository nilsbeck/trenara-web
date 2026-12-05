<script lang="ts">
	import { Minus, Plus, X } from '@lucide/svelte';
	import { RaceTargetDraft, type RaceTargetDraftInit } from '#lib/stores/race-target.svelte.js';
	import { formatSignedDuration } from '#lib/utils/format.js';
	import { trenaraClock, trenaraPace } from '#lib/utils/race-target.js';

	let {
		init,
		unit,
		onsave,
		onreset
	}: {
		/** What the dialog opens on; read again on every `open()`. */
		init: RaceTargetDraftInit;
		/** The session's distance unit, so the pace is labelled as the card labels it. */
		unit: string;
		onsave: (seconds: number) => void;
		onreset: () => void;
	} = $props();

	let dialogEl: HTMLDialogElement | undefined = $state();

	/**
	 * A fresh draft per opening, so a dialog closed half-edited does not open
	 * again on what was typed and never saved.
	 */
	// svelte-ignore state_referenced_locally
	let draft = $state(new RaceTargetDraft(init));

	// Called by `race-target-modal.svelte`, which owns the button and imports
	// this file on the first tap, so it stays out of the dashboard's own chunk.
	export function open() {
		draft = new RaceTargetDraft(init);
		dialogEl?.showModal();
	}

	function close() {
		dialogEl?.close();
	}

	function save() {
		if (!draft.valid || draft.seconds === null) return;
		onsave(draft.seconds);
		close();
	}

	function reset() {
		onreset();
		close();
	}

	const presetClass =
		'flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors';
	const fieldClass =
		'w-full rounded-md border border-border bg-background px-2 py-2 text-center text-lg tabular-nums text-foreground focus:border-primary focus:outline-none';
	const nudgeClass =
		'grid h-9 w-9 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:border-primary hover:text-foreground';
</script>

<dialog
	bind:this={dialogEl}
	aria-labelledby="race-target-title"
	class="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-sm rounded-lg border border-border bg-card p-0 shadow-xl backdrop:bg-black/50"
	onclick={(e) => {
		if (e.target === dialogEl) close();
	}}
>
	<form
		class="flex flex-col gap-4 p-6"
		onsubmit={(e) => {
			e.preventDefault();
			save();
		}}
	>
		<div class="flex items-center justify-between">
			<h2 id="race-target-title" class="text-lg font-semibold text-card-foreground">
				Race time goal
			</h2>
			<button
				type="button"
				onclick={close}
				aria-label="Close"
				class="rounded-md p-1 text-muted-foreground hover:text-card-foreground"
			>
				<X class="h-5 w-5" />
			</button>
		</div>

		<p class="text-sm text-muted-foreground">
			The race plan's splits are redrawn for this finish time, keeping the pacing plan's shape. It
			is kept on this device only; your goal in Trenara does not change.
		</p>

		<div class="grid grid-cols-2 gap-2">
			{#if init.forecastSeconds !== null}
				<button
					type="button"
					onclick={() => draft.use(init.forecastSeconds!)}
					aria-pressed={draft.is(init.forecastSeconds)}
					class="{presetClass} {draft.is(init.forecastSeconds)
						? 'border-primary bg-primary/10'
						: 'border-border hover:border-primary'}"
				>
					<span class="text-xs text-muted-foreground">Current forecast</span>
					<span class="text-sm font-medium tabular-nums text-foreground">
						{trenaraClock(init.forecastSeconds)}
					</span>
				</button>
			{/if}
			<button
				type="button"
				onclick={() => draft.use(init.plannedSeconds)}
				aria-pressed={draft.is(init.plannedSeconds)}
				class="{presetClass} {draft.is(init.plannedSeconds)
					? 'border-primary bg-primary/10'
					: 'border-border hover:border-primary'}"
			>
				<span class="text-xs text-muted-foreground">Trenara plan</span>
				<span class="text-sm font-medium tabular-nums text-foreground">
					{trenaraClock(init.plannedSeconds)}
				</span>
			</button>
		</div>

		<fieldset class="flex flex-col gap-1.5">
			<legend class="mb-1.5 text-sm font-medium text-foreground">Finish time</legend>
			<div class="flex items-center gap-1.5">
				<label class="flex-1">
					<span class="sr-only">Hours</span>
					<input
						type="number"
						inputmode="numeric"
						min="0"
						max="23"
						step="1"
						bind:value={draft.h}
						class={fieldClass}
						data-testid="race-target-h"
					/>
				</label>
				<span class="text-lg text-muted-foreground" aria-hidden="true">:</span>
				<label class="flex-1">
					<span class="sr-only">Minutes</span>
					<input
						type="number"
						inputmode="numeric"
						min="0"
						max="59"
						step="1"
						bind:value={draft.m}
						class={fieldClass}
						data-testid="race-target-m"
					/>
				</label>
				<span class="text-lg text-muted-foreground" aria-hidden="true">:</span>
				<label class="flex-1">
					<span class="sr-only">Seconds</span>
					<input
						type="number"
						inputmode="numeric"
						min="0"
						max="59"
						step="1"
						bind:value={draft.s}
						class={fieldClass}
						data-testid="race-target-s"
					/>
				</label>
			</div>
		</fieldset>

		<div class="flex items-center justify-between gap-2">
			<button
				type="button"
				onclick={() => draft.nudge(-1)}
				class={nudgeClass}
				aria-label="1 second per {unit} faster"
			>
				<Minus class="h-4 w-4" />
			</button>
			<div class="text-center">
				<p class="text-sm font-medium tabular-nums text-foreground" data-testid="race-target-pace">
					{draft.pace === null ? '–' : `${trenaraPace(draft.pace)} /${unit}`}
				</p>
				<p class="text-xs tabular-nums text-muted-foreground">
					{#if draft.difference === null}
						average pace
					{:else if draft.difference === 0}
						same as Trenara's plan
					{:else}
						{formatSignedDuration(draft.difference)} against Trenara's plan
					{/if}
				</p>
			</div>
			<button
				type="button"
				onclick={() => draft.nudge(1)}
				class={nudgeClass}
				aria-label="1 second per {unit} slower"
			>
				<Plus class="h-4 w-4" />
			</button>
		</div>

		{#if !draft.valid}
			<p class="text-sm text-destructive" role="alert" data-testid="race-target-invalid">
				{draft.seconds === null
					? 'Enter hours, minutes (0–59) and seconds (0–59).'
					: 'Pick a time between half and double Trenara’s plan.'}
			</p>
		{/if}

		<div class="flex items-center justify-between gap-3">
			{#if init.currentSeconds !== null}
				<button
					type="button"
					onclick={reset}
					class="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-card-foreground"
				>
					Reset to plan
				</button>
			{:else}
				<span></span>
			{/if}
			<div class="flex items-center gap-2">
				<button
					type="button"
					onclick={close}
					class="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-card-foreground"
				>
					Cancel
				</button>
				<button
					type="submit"
					disabled={!draft.valid}
					class="rounded-md bg-primary-fill px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-fill/90 disabled:opacity-50"
				>
					Save
				</button>
			</div>
		</div>
	</form>
</dialog>
