<script lang="ts">
	import type { ScheduledTraining } from '#lib/server/trenara/types.js';
	import { Check, ChevronLeft, ChevronRight, Footprints, Loader2, X } from '@lucide/svelte';
	import type { SessionDetailStore } from '#lib/stores/session-detail.svelte.js';
	import {
		activityLabel,
		isRun,
		shoeName,
		shoeTypeLabel,
		type SettingKey
	} from '#lib/utils/session-setup.js';
	import { appConfig } from '#lib/stores/app-config.svelte.js';
	import { createSetupSheetModel, shoeWearPercent } from '#lib/stores/setup-sheet.svelte.js';
	import { trainingColor } from '#lib/utils/hex-color.js';
	import SetupSheetIndex from './setup-sheet-index.svelte';
	import SetupTerrainEditor from './setup-terrain-editor.svelte';

	let {
		training,
		store,
		open = $bindable(false),
		section = $bindable<SettingKey | null>(null)
	}: {
		training: ScheduledTraining;
		store: SessionDetailStore;
		open: boolean;
		/** Which editor to show. `null` is the index. */
		section: SettingKey | null;
	} = $props();

	let dialogEl: HTMLDialogElement | undefined = $state();

	// What the sheet shows (`#lib/stores/setup-sheet`).
	const sheet = createSetupSheetModel(() => ({ training, section, store }));

	$effect(() => {
		const el = dialogEl;
		if (!el) return;
		// Only act on an actual change: showModal() on an open dialog throws
		// InvalidStateError, and close() on a closed one is a no-op worth skipping.
		if (open && !el.open) el.showModal();
		else if (!open && el.open) el.close();
	});

	// The card asks for the list as the editor opens, alongside this sheet's
	// chunk (`openSetup` in training-details); asking again here covers a
	// section reached some other way, and joins a request still in flight.
	// Not a load that has already failed, though: that one waits for the
	// runner's own "Try again". Repeated here, a failure the card's request met
	// before this sheet had mounted was retried behind the runner's back and
	// never shown — at the cost of a second request against the budget.
	$effect(() => {
		if (section === 'shoe' && !store.shoesFailed) void store.loadShoes();
		if (section === 'session' && !store.candidatesFailed) void store.loadCandidates();
	});

	function close() {
		open = false;
		section = null;
	}

	async function commitAndClose(run: () => Promise<boolean>) {
		if (await run()) close();
	}
</script>

<dialog
	bind:this={dialogEl}
	onclose={close}
	onclick={(e) => {
		if (e.target === dialogEl) close();
	}}
	class="m-0 mt-auto w-full max-w-lg rounded-t-2xl border border-border bg-card p-0 text-card-foreground backdrop:bg-black/60 sm:mx-auto sm:mb-auto sm:mt-24 sm:rounded-2xl"
>
	<div class="flex items-center gap-2 border-b border-border px-4 py-3">
		{#if section}
			<button
				type="button"
				onclick={() => (section = null)}
				aria-label="Back"
				class="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
			>
				<ChevronLeft class="h-4 w-4" />
			</button>
		{/if}
		<h3 class="flex-1 text-base font-semibold">{sheet.title}</h3>
		<button
			type="button"
			onclick={close}
			aria-label="Close"
			class="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
		>
			<X class="h-4 w-4" />
		</button>
	</div>

	<div class="max-h-[70vh] overflow-y-auto px-4 pb-5 pt-3">
		<!-- Only while the sheet is actually open: a closed dialog still holds its
		     content, and the card shows the same error out there. -->
		{#if store.error && open}
			<p class="mb-3 rounded-lg bg-destructive/15 px-3 py-2 text-xs text-destructive-foreground">
				{store.error}
			</p>
		{/if}

		{#if section === null}
			<SetupSheetIndex {sheet} {training} {store} onpick={(key) => (section = key)} />
		{:else if section === 'terrain'}
			<SetupTerrainEditor {training} {store} oncommit={commitAndClose} />
		{:else if section === 'effort' && sheet.intensityPackage}
			<p class="mb-3 text-xs leading-relaxed text-muted-foreground">
				{sheet.intensityPackage.text}
			</p>
			<div class="flex gap-1.5">
				{#each sheet.intensityPackage.steps as step (step.step)}
					<button
						type="button"
						disabled={store.pending === 'effort'}
						onclick={() => store.setEffort(step.value)}
						aria-pressed={step.selected}
						class="flex-1 rounded-lg border px-1 py-2.5 text-[11px] font-medium transition-colors disabled:opacity-60 {step.selected
							? 'border-primary bg-primary/10 text-foreground'
							: 'border-border bg-muted text-muted-foreground hover:text-foreground'}"
					>
						{step.text}
					</button>
				{/each}
			</div>
			<p class="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
				{#if store.pending === 'effort'}
					<Loader2 class="h-3 w-3 animate-spin" /> Saving…
				{:else}
					Now {training.training.total_distance ?? ''}
					{training.training.total_distance ? '·' : ''}
					{training.training.total_time}
				{/if}
			</p>
		{:else if section === 'volume' && sheet.distancePackage}
			<p class="mb-3 text-xs leading-relaxed text-muted-foreground">{sheet.distancePackage.text}</p>
			<div class="flex gap-1.5">
				{#each sheet.distancePackage.steps as step (step.step)}
					<button
						type="button"
						disabled={store.pending === 'volume'}
						onclick={() => store.setVolume(step.value)}
						aria-pressed={step.selected}
						class="flex-1 rounded-lg border px-1 py-2.5 text-[11px] font-medium transition-colors disabled:opacity-60 {step.selected
							? 'border-primary bg-primary/10 text-foreground'
							: 'border-border bg-muted text-muted-foreground hover:text-foreground'}"
					>
						{step.text}
					</button>
				{/each}
			</div>
			<p class="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
				{#if store.pending === 'volume'}
					<Loader2 class="h-3 w-3 animate-spin" /> Saving…
				{:else}
					Now {training.training.total_distance ?? ''}
					{training.training.total_distance ? '·' : ''}
					{training.training.total_time}
				{/if}
			</p>
		{:else if section === 'shoe'}
			<p class="mb-3 text-xs leading-relaxed text-muted-foreground">
				{sheet.recommendedShoeId
					? 'Trenara’s recommendation for this session sits at the top.'
					: 'No recommendation on this session.'} Wear is under each pair, so a shoe near the end of its
				life is visible before you pick it.
			</p>

			{#if store.shoesFailed}
				<!-- Not "no shoes": the locker could not be read. Said apart from
				     the empty state, with a way to ask again. -->
				<div
					class="flex flex-col items-center gap-2 py-4 text-center text-xs text-muted-foreground"
					data-testid="shoes-failed"
				>
					<p>Your shoes could not be loaded.</p>
					<button
						type="button"
						onclick={() => void store.loadShoes()}
						class="rounded-md border border-border px-3 py-1.5 font-medium text-foreground hover:bg-foreground/5"
					>
						Try again
					</button>
				</div>
			{:else if store.shoes === null}
				<!-- The locker is a separate fetch, made the first time this section
				     opens. A spinner says the list is coming; bare text read as the
				     answer itself. -->
				<p
					class="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground"
					role="status"
				>
					<Loader2 class="h-3.5 w-3.5 animate-spin" />
					Loading your shoes…
				</p>
			{:else if sheet.orderedShoes.length === 0}
				<p class="py-4 text-center text-xs text-muted-foreground">No shoes in your locker yet.</p>
			{:else}
				{#each sheet.orderedShoes as shoe (shoe.id)}
					{@const wear = shoeWearPercent(shoe)}
					<button
						type="button"
						disabled={store.pending === 'shoe'}
						onclick={() => commitAndClose(() => store.setShoe(shoe.id))}
						class="flex w-full items-center gap-2.5 rounded-lg border p-2 text-left transition-colors disabled:opacity-60 {training
							.suggested_shoe?.id === shoe.id
							? 'border-primary/50 bg-primary/5'
							: 'border-transparent hover:bg-foreground/5'}"
					>
						<Footprints class="h-4 w-4 shrink-0 text-muted-foreground" />
						<span class="min-w-0 flex-1">
							<span class="flex flex-wrap items-center gap-1.5 text-sm">
								{shoeName(shoe)}
								<span
									class="rounded bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground"
								>
									{shoeTypeLabel(shoe.type, appConfig.current)}
								</span>
								{#if shoe.id === sheet.recommendedShoeId}
									<span
										class="rounded bg-primary/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-primary-text"
									>
										Recommended
									</span>
								{/if}
							</span>
							<span class="block text-[11px] text-muted-foreground">
								{shoe.distance_done} of {shoe.expected_lifetime_distance} · {wear}%
							</span>
							<span class="mt-1 block h-0.5 overflow-hidden rounded-full bg-muted">
								<span
									class="block h-full"
									class:bg-muted-foreground={wear < 70}
									class:bg-yellow-500={wear >= 70}
									style="width: {wear}%"
								></span>
							</span>
						</span>
						{#if store.pending === 'shoe'}
							<Loader2 class="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
						{:else if training.suggested_shoe?.id === shoe.id}
							<Check class="h-4 w-4 shrink-0 text-primary-text" />
						{/if}
					</button>
				{/each}
			{/if}
		{:else if section === 'pacing' && sheet.pacingPackage}
			<p class="mb-3 text-xs leading-relaxed text-muted-foreground">
				How to run the race itself. Every strategy rewrites the session into a schedule of when to
				run how fast for how far.
			</p>
			<div class="flex flex-col gap-2">
				{#each sheet.pacingPackage as option (option.order)}
					<button
						type="button"
						disabled={store.pending === 'pacing' || option.selected}
						onclick={() => commitAndClose(() => store.setPacingPlan(option.value))}
						aria-pressed={option.selected}
						class="flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:opacity-100 {option.selected
							? 'border-primary bg-primary/10'
							: 'border-border bg-muted hover:bg-foreground/5'}"
					>
						<span
							class="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border {option.selected
								? 'border-primary'
								: 'border-muted-foreground'}"
						>
							{#if option.selected}<span class="h-2 w-2 rounded-full bg-primary"></span>{/if}
						</span>
						<span class="min-w-0 flex-1">
							<span class="block text-sm text-foreground">{option.title}</span>
							<span class="mt-0.5 block text-[11px] text-muted-foreground"
								>{option.description}</span
							>
						</span>
					</button>
				{/each}
			</div>
			{#if store.pending === 'pacing'}
				<p class="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
					<Loader2 class="h-3 w-3 animate-spin" /> Saving…
				</p>
			{/if}
		{:else if section === 'effort' || section === 'volume' || section === 'pacing'}
			<!-- The flag put this setting on the rail; its options come with the
			     detail, which is still on its way. -->
			<p
				class="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground"
				role="status"
			>
				<Loader2 class="h-3.5 w-3.5 animate-spin" />
				Loading the options…
			</p>
		{:else if section === 'session'}
			<p class="mb-3 text-xs leading-relaxed text-muted-foreground">
				Anything else your coach accepts today. All of it rewrites every block, and you can come
				back — nothing here is a one-way door.
			</p>

			{#if training.can_be_exchanged}
				<p
					class="mb-1 mt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
				>
					Another session
				</p>
				{#if store.candidatesFailed}
					<div
						class="flex flex-col items-center gap-2 py-3 text-center text-xs text-muted-foreground"
						data-testid="candidates-failed"
					>
						<p>The alternatives could not be loaded.</p>
						<button
							type="button"
							onclick={() => void store.loadCandidates()}
							class="rounded-md border border-border px-3 py-1.5 font-medium text-foreground hover:bg-foreground/5"
						>
							Try again
						</button>
					</div>
				{:else if store.candidates === null}
					<p
						class="flex items-center justify-center gap-2 py-3 text-xs text-muted-foreground"
						role="status"
					>
						<Loader2 class="h-3.5 w-3.5 animate-spin" />
						Loading alternatives…
					</p>
				{:else if store.candidates.length === 0}
					<p class="py-3 text-center text-xs text-muted-foreground">
						No alternatives offered for this session.
					</p>
				{:else}
					{#each store.candidates as candidate (candidate.id)}
						<button
							type="button"
							disabled={store.pending === 'session'}
							onclick={() => commitAndClose(() => store.exchange(candidate.id))}
							class="flex w-full items-center gap-2.5 rounded-lg border border-transparent p-2 text-left transition-colors hover:bg-foreground/5 disabled:opacity-60"
						>
							<span
								class="h-8 w-1 shrink-0 rounded-full"
								style="background-color: {trainingColor(candidate)}"
							></span>
							<span class="min-w-0 flex-1">
								<span class="block text-sm">{candidate.title}</span>
								<span class="block text-[11px] text-muted-foreground">
									{candidate.training.total_distance ??
										activityLabel(candidate.cross_type, appConfig.current)} · {candidate.training
										.total_time}
								</span>
							</span>
							<ChevronRight class="h-4 w-4 shrink-0 text-border" />
						</button>
					{/each}
				{/if}
			{/if}

			{#if training.can_cross_train}
				<!--
					A different sport rather than a different session: same training
					load, no distance or pace. Grouped by what it is to a runner, not
					by which endpoint answers it — that part is ours to hide.
				-->
				<p
					class="mb-2 mt-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
				>
					{isRun(training) ? 'Cross-train instead' : 'Or go back to running'}
				</p>
				<div class="grid grid-cols-2 gap-1.5">
					{#each sheet.activityChoices as activity (activity.label)}
						{@const active = (training.cross_type ?? null) === activity.crossType}
						<button
							type="button"
							disabled={store.pending === 'session' || active}
							onclick={() => commitAndClose(() => store.crossTrain(activity.crossType))}
							aria-pressed={active}
							class="rounded-lg border px-2 py-3 text-xs transition-colors disabled:opacity-60 {active
								? 'border-primary bg-primary/10 text-foreground'
								: 'border-border bg-muted text-muted-foreground hover:text-foreground'}"
						>
							{activity.label}
						</button>
					{/each}
				</div>
				<p class="mt-2 text-[11px] leading-relaxed text-muted-foreground">
					A cross-trained session has a duration, no distance and no pace, so the terrain and shoe
					go with it — picking Run puts them back.
				</p>
			{/if}

			{#if store.pending === 'session'}
				<p class="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
					<Loader2 class="h-3 w-3 animate-spin" /> Saving…
				</p>
			{/if}
		{/if}
	</div>
</dialog>

<style>
	dialog {
		max-height: 100dvh;
	}
</style>
