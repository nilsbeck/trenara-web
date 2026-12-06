<script lang="ts">
	import { TriangleAlert, X } from '@lucide/svelte';
	import type { SessionDetailStore } from '#lib/stores/session-detail.svelte.js';

	/**
	 * What the last setup change said: an offer to undo it, or why it was
	 * refused. Drawn on the card only while the setup sheet is shut — the sheet
	 * shows its own errors while it is open. The cool-down control sits on its
	 * block, outside the sheet, so without this a refused change looked exactly
	 * like a button doing nothing.
	 */
	let { detailStore }: { detailStore: SessionDetailStore } = $props();
</script>

{#if detailStore.undoable}
	<!--
		Replacing a session rewrites every block, which is a lot for one
		tap — but it is reversible, so this stands in for a confirm dialog
		rather than making every deliberate swap answer one.
	-->
	<div class="mt-2 flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs" role="status">
		<span class="flex-1 text-foreground">{detailStore.undoable.message}</span>
		<button
			type="button"
			onclick={() => detailStore.undo()}
			class="shrink-0 rounded-full border border-border px-2.5 py-0.5 font-medium text-foreground transition-colors hover:border-primary hover:text-primary-text"
		>
			Undo
		</button>
		<button
			type="button"
			onclick={() => detailStore.dismissUndo()}
			aria-label="Dismiss"
			class="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
		>
			<X class="h-3.5 w-3.5" />
		</button>
	</div>
{/if}

{#if detailStore.error}
	<div
		class="mt-2 flex items-start gap-2 rounded-lg bg-destructive/15 px-3 py-2 text-xs text-foreground"
		role="status"
	>
		<TriangleAlert class="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
		<span class="flex-1">{detailStore.error}</span>
		<button
			type="button"
			onclick={() => detailStore.dismissError()}
			aria-label="Dismiss"
			class="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
		>
			<X class="h-3.5 w-3.5" />
		</button>
	</div>
{/if}
