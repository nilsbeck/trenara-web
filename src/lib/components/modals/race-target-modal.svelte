<script module lang="ts">
	import { loadOnce } from '#lib/utils/load-once.js';

	/**
	 * The dialog itself, fetched rather than shipped with the dashboard.
	 *
	 * It is on one session a plan has — the goal race — and is opened, if at
	 * all, a handful of times in race week. The button is drawn with the card;
	 * the dialog is warmed once the page is idle and mounted on the first tap,
	 * as `change-date-modal.svelte` does for its picker.
	 */
	const loadDialog = loadOnce(() => import('./race-target-dialog.svelte'));
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { Timer } from '@lucide/svelte';
	import type { RaceTargetDraftInit } from '#lib/stores/race-target.svelte.js';
	import { reloadOnStaleChunk, whenIdle } from '#lib/utils/load-once.js';

	let {
		init,
		unit,
		onsave,
		onreset
	}: {
		init: RaceTargetDraftInit;
		unit: string;
		onsave: (seconds: number) => void;
		onreset: () => void;
	} = $props();

	let Dialog = $state<typeof import('./race-target-dialog.svelte').default | null>(null);
	let dialog = $state<{ open: () => void }>();

	// Warming a chunk is syncing with the network, not deriving state.
	$effect(() => whenIdle(() => void loadDialog().catch(() => {})));

	async function open() {
		try {
			Dialog = (await loadDialog()).default;
		} catch (error) {
			reloadOnStaleChunk(error);
			return;
		}
		await tick();
		dialog?.open();
	}
</script>

<button
	type="button"
	onclick={open}
	class="rounded-md p-2.5 transition-colors hover:bg-muted hover:text-foreground {init.currentSeconds !==
	null
		? 'text-primary-text'
		: 'text-muted-foreground'}"
	aria-label="Set race time goal"
	data-testid="race-target-button"
>
	<Timer class="h-5 w-5" />
</button>

{#if Dialog}
	<Dialog bind:this={dialog} {init} {unit} {onsave} {onreset} />
{/if}
