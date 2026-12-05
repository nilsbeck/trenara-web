<script lang="ts">
	import type { ScheduledTraining, Entry } from '#lib/server/trenara/types.js';
	import { Loader2, Repeat, Trash2 } from '@lucide/svelte';
	import GiveFeedbackModal from '#lib/components/modals/give-feedback-modal.svelte';
	import ChangeDateModal from '#lib/components/modals/change-date-modal.svelte';
	import RaceTargetModal from '#lib/components/modals/race-target-modal.svelte';
	import TreadmillMode from '#lib/components/training/treadmill-mode.svelte';
	import type { SessionDetailStore } from '#lib/stores/session-detail.svelte.js';
	import type { SessionCardModel } from '#lib/stores/session-card.svelte.js';
	import type { RaceTargetStore } from '#lib/stores/race-target.svelte.js';
	import { sessionDistanceUnit } from '#lib/utils/treadmill-instructions.js';
	import type { SettingKey } from '#lib/utils/session-setup.js';

	/**
	 * The session-level actions beside a session's title: race time, treadmill,
	 * rating, change, move and delete. Each is offered or not by the session
	 * card's model (`#lib/stores/session-card`); this draws them and holds the
	 * one piece of state that is only about drawing — whether the delete is
	 * asking to be confirmed.
	 */
	let {
		card,
		training,
		entry,
		selectedDate,
		detailStore,
		raceTargets,
		onopensetup,
		onScheduleChanged,
		onTrainingChanged,
		onEntryChanged
	}: {
		card: SessionCardModel;
		training: ScheduledTraining | null;
		entry: Entry | null;
		selectedDate: string | null;
		detailStore: SessionDetailStore;
		raceTargets: RaceTargetStore;
		onopensetup: (key: SettingKey) => void;
		onScheduleChanged?: () => void;
		onTrainingChanged?: (training: ScheduledTraining) => void;
		onEntryChanged?: (entry: Entry) => void;
	} = $props();

	let confirmingDelete = $state(false);

	// Reset confirmation state whenever the training changes (user navigates to another day)
	$effect(() => {
		const _t = training?.id;
		confirmingDelete = false;
	});

	async function handleDelete() {
		if (!training) return;
		confirmingDelete = false;
		if (await detailStore.remove(training.id)) onScheduleChanged?.();
		else alert(detailStore.deleteError);
	}
</script>

<div class="flex items-center gap-1.5 shrink-0">
	{#if card.canSetRaceTime && card.raceInit && card.shownTraining}
		{@const raceId = card.shownTraining.id}
		<RaceTargetModal
			init={card.raceInit}
			unit={sessionDistanceUnit(card.shownTraining)}
			onsave={(seconds) => raceTargets.save(raceId, seconds)}
			onreset={() => raceTargets.reset()}
		/>
	{/if}
	{#if card.canUseTreadmillMode && card.drawnTraining}
		<TreadmillMode training={card.drawnTraining} />
	{/if}
	{#if entry && training}
		<GiveFeedbackModal {training} {entry} onRated={onEntryChanged} readonly={card.ratingSettled} />
	{/if}
	{#if card.canChangeSession}
		<!--
			Moved off the title and in with the other session-level actions —
			delete, change date — rather than living as a control hidden inside
			the heading text.
		-->
		<button
			type="button"
			onclick={() => onopensetup('session')}
			class="rounded-md p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
			aria-label="Change session"
		>
			<Repeat class="h-5 w-5" />
		</button>
	{/if}
	{#if card.canMove && training}
		<ChangeDateModal
			{training}
			{selectedDate}
			onMoved={(trainings) => {
				// Seat the save's own answer before the background refetch
				// planChanged() below kicks off — that refetch goes back to the
				// same upstream the write just landed on, and cannot be trusted
				// to already reflect it. This is what fixes the moved session's
				// old day without waiting on that read to catch up.
				for (const updated of trainings) {
					onTrainingChanged?.(updated);
				}
				onScheduleChanged?.();
			}}
		/>
	{/if}
	{#if card.canDelete}
		{#if confirmingDelete}
			<!-- Inline confirmation -->
			<div class="flex items-center gap-1">
				<span class="text-xs text-muted-foreground pr-1">Remove?</span>
				<button
					type="button"
					onclick={handleDelete}
					disabled={detailStore.deleting}
					class="rounded-md px-2 py-1 text-xs font-medium bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 transition-colors"
				>
					{#if detailStore.deleting}
						<Loader2 class="h-3 w-3 animate-spin" />
					{:else}
						Yes
					{/if}
				</button>
				<button
					type="button"
					onclick={() => (confirmingDelete = false)}
					class="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted transition-colors"
				>
					No
				</button>
			</div>
		{:else}
			<button
				type="button"
				onclick={() => (confirmingDelete = true)}
				class="rounded-md p-2.5 text-muted-foreground hover:bg-muted hover:text-destructive transition-colors"
				aria-label="Delete training"
			>
				<Trash2 class="h-5 w-5" />
			</button>
		{/if}
	{/if}
</div>
