<script lang="ts">
	import type { ScheduledTraining, Entry } from '#lib/server/trenara/types.js';
	import { Activity, Bike, Footprints, MessageCircle, Check, Loader2 } from '@lucide/svelte';
	import RateTrainingInline from '#lib/components/training/rate-training-inline.svelte';
	import SessionShapeBar from '#lib/components/training/session-shape-bar.svelte';
	import SetupRail from '#lib/components/training/setup-rail.svelte';
	import SetupRailLoading from '#lib/components/training/setup-rail-loading.svelte';
	import AddTraining from '#lib/components/training/add-training.svelte';
	import { loadOnce, reloadOnStaleChunk, whenIdle } from '#lib/utils/load-once.js';
	import { SessionDetailStore } from '#lib/stores/session-detail.svelte.js';
	import { createSessionCardModel } from '#lib/stores/session-card.svelte.js';
	import SessionActions from '#lib/components/training/session-actions.svelte';
	import SessionNotices from '#lib/components/training/session-notices.svelte';
	import SessionMetrics from '#lib/components/training/session-metrics.svelte';
	import SessionBlocks from '#lib/components/training/session-blocks.svelte';
	import IntelligenceNote from '#lib/components/training/intelligence-note.svelte';
	import { trainingColor } from '#lib/utils/hex-color.js';
	import { RaceTargetStore } from '#lib/stores/race-target.svelte.js';
	import { trenaraClock, type RaceTarget } from '#lib/utils/race-target.js';
	import {
		activityIcon,
		setupHeading,
		sessionSummary,
		type SettingKey
	} from '#lib/utils/session-setup.js';

	let {
		selectedDate,
		training,
		entry,
		isLoading,
		onScheduleChanged,
		onTrainingChanged,
		onEntryChanged,
		raceTarget = null,
		raceForecast = null
	}: {
		selectedDate: string | null;
		training: ScheduledTraining | null;
		entry: Entry | null;
		isLoading: boolean;
		onScheduleChanged?: () => void;
		/** A change came back from the server; the week needs the newer copy. */
		onTrainingChanged?: (training: ScheduledTraining) => void;
		/** A rating came back with the whole entry; the week needs that copy. */
		onEntryChanged?: (entry: Entry) => void;
		/**
		 * The race time chosen on this device, as the page's load read it from
		 * its cookie — for the server's render. The browser reads the cookie
		 * itself (`RaceTargetStore`).
		 */
		raceTarget?: RaceTarget | null;
		/** The coach's forecast for the goal, and the distance it is over. */
		raceForecast?: { seconds: number; distance: number | null } | null;
	} = $props();

	// ── Session setup ──────────────────────────────────────────────
	//
	// The week payload carries none of the capability flags, so the setup
	// controls come from a separate detail fetch and appear a moment after the
	// rest of the card. Until then this renders the week's copy unchanged.
	const detailStore = new SessionDetailStore((updated) => onTrainingChanged?.(updated));

	let setupOpen = $state(false);
	let setupSection = $state<SettingKey | null>(null);

	$effect(() => {
		// Only worth fetching for a session the runner can still change.
		detailStore.load(training && entry === null ? training.id : null);
	});

	// svelte-ignore state_referenced_locally
	const raceTargets = new RaceTargetStore(raceTarget);

	// What the session allows and which copy of it to draw (`#lib/stores/session-card`).
	const card = createSessionCardModel(
		() => ({ selectedDate, training, entry, raceForecast }),
		detailStore,
		raceTargets
	);

	function setCooldown(next: boolean) {
		void detailStore.setCooldown(next);
	}

	// The offer expires: an Undo still sitting there ten minutes later is not
	// about the tap that produced it any more.
	$effect(() => {
		if (!detailStore.undoable) return;
		const timer = setTimeout(() => detailStore.dismissUndo(), 8000);
		return () => clearTimeout(timer);
	});

	// Always onto a specific editor now. Nothing opens the bare index any more:
	// every setting has a chip, and the two that do not are reached from the
	// card itself — the cool-down on its block, the session from its own
	// change button among the other actions.
	function openSetup(key: SettingKey) {
		setupSection = key;
		setupOpen = true;
		// The list the editor shows is asked for now, alongside the sheet's own
		// chunk, rather than by the sheet once that chunk has arrived and mounted
		// — which put the two one after the other on every first open. The sheet
		// still asks when it mounts, and joins this request rather than repeating it.
		if (key === 'shoe') void detailStore.loadShoes();
		if (key === 'session') void detailStore.loadCandidates();
		loadSetupSheet().then((module) => (SessionSetupSheet = module.default), reloadOnStaleChunk);
	}

	/**
	 * The setup sheet, fetched rather than shipped with the dashboard.
	 *
	 * It is the largest thing on this card — every editor for every setting —
	 * and it was mounted, closed, for every session on screen, although most
	 * visits never open it. Now its chunk is warmed once the page is idle and
	 * the sheet is mounted on the first open. It mounts with `open` already
	 * true and its own effect calls `showModal()`, so it behaves as it did; once
	 * mounted it stays, exactly as before.
	 */
	const loadSetupSheet = loadOnce(
		() => import('#lib/components/training/session-setup-sheet.svelte')
	);
	let SessionSetupSheet = $state<
		typeof import('#lib/components/training/session-setup-sheet.svelte').default | null
	>(null);

	// Warming a chunk is syncing with the network, not deriving state.
	$effect(() => {
		if (!card.setupTraining) return;
		return whenIdle(() => void loadSetupSheet().catch(() => {}));
	});
</script>

{#if isLoading}
	<div class="flex items-center justify-center gap-2 py-8 text-muted-foreground" role="status">
		<Loader2 class="h-4 w-4 animate-spin" />
		<p class="text-sm">Loading…</p>
	</div>
{:else if !training && !entry}
	<div
		class="flex items-center justify-center {selectedDate && card.isTodayOrFuture ? '' : 'py-8'}"
	>
		{#if selectedDate && card.isTodayOrFuture}
			<!--
				A free day still ahead can take an extra session. Keyed by day so the
				picker — and its store — start over when another day is chosen.
			-->
			{#key selectedDate}
				<div class="w-full">
					<AddTraining date={selectedDate} onAdded={() => onScheduleChanged?.()} />
				</div>
			{/key}
		{:else if selectedDate}
			<p class="text-sm text-muted-foreground">No training scheduled for this day.</p>
		{:else}
			<p class="text-sm text-muted-foreground">Select a date to see training details.</p>
		{/if}
	</div>
{:else}
	<div class="flex flex-col gap-4">
		{#if card.intelligence}
			<IntelligenceNote paragraphs={card.intelligence} />
		{/if}

		<!-- Title + action buttons -->
		<div class="flex items-start justify-between gap-2">
			<!--
				`flex-1` so this group fills the row up to the action buttons. Without
				it the group shrinks to its content, and the shape bar inside — the one
				thing here that wants the full width — ends wherever the title or the
				distance happens to, which is nothing to do with the session.
			-->
			<div class="flex min-w-0 flex-1 items-stretch gap-2">
				{#if entry}
					<Check class="mt-0.5 h-5 w-5 shrink-0 text-green-500" />
				{:else if card.shownTraining}
					{@const colour = trainingColor(card.shownTraining)}
					<!--
						hex_training is already per-workout-type and is the same value the
						mobile app paints, so the colour coding comes from the server. It
						is never used as text colour: several of those hues fail contrast
						on the charcoal ground — the rail and an 18% tint behind the icon
						carry it instead. It is checked as a hex colour on the way in
						(`trainingColor`), because it lands inside a style attribute.
					-->
					<span
						class="w-[3px] shrink-0 self-stretch rounded-full"
						style="background-color: {colour}"
					></span>
					{#if !entry}
						{@const kind = activityIcon(card.shownTraining.cross_type)}
						<span
							class="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg"
							style="background-color: color-mix(in srgb, {colour} 18%, transparent); color: {colour}"
						>
							{#if kind === 'bike'}
								<Bike class="h-4 w-4" />
							{:else if kind === 'run'}
								<Footprints class="h-4 w-4" />
							{:else}
								<Activity class="h-4 w-4" />
							{/if}
						</span>
					{/if}
				{/if}
				<div class="min-w-0 flex-1">
					<div class="flex min-w-0 flex-wrap items-baseline gap-1.5">
						<h3 class="text-base font-semibold text-foreground">
							{#if entry && !training}
								{entry.name}
							{:else if card.shownTraining}
								{card.shownTraining.title}
							{/if}
						</h3>
					</div>
					{#if card.shownTraining}
						<!--
							On its own line rather than crammed into the title at 10px in
							brackets. It is the first thing a runner checks about a session.
						-->
						<p class="mt-0.5 text-xs tabular-nums text-muted-foreground">
							{sessionSummary(card.drawnTraining ?? card.shownTraining)}
						</p>
					{/if}
					{#if card.raceSeconds !== null && card.shownTraining?.training}
						<p class="mt-0.5 text-xs text-primary-text" data-testid="race-target-note">
							Your race time goal · Trenara planned {trenaraClock(
								card.shownTraining.training.total_time_in_sec
							)}
						</p>
					{/if}
					{#if card.drawnTraining && !entry}
						<SessionShapeBar training={card.drawnTraining} />
					{/if}
				</div>
			</div>

			<SessionActions
				{card}
				{training}
				{entry}
				{selectedDate}
				{detailStore}
				{raceTargets}
				onopensetup={openSetup}
				{onScheduleChanged}
				{onTrainingChanged}
				{onEntryChanged}
			/>
		</div>

		<!--
			Session setup: what is applied, and the way to change it.

			The chips are given a panel of their own rather than floating between
			the identity strip and the coach's message. They are one thing — the
			parts of this session the coach left to the runner — and without a
			surface around them they read as loose decoration on the card. The
			panel is recessed rather than outlined: the chips carry borders
			already, and a box around them would stack one border on another.

			The heading names them by what makes them a group. “How you’ll run it”
			sits as a peer of "Training details" further down the card, and the two
			carry the whole split this screen is built on: the plan is the coach's,
			how you run it is yours. See `setupHeading` for the cross-trained case,
			which cannot borrow the verb.
		-->
		{#if card.setupLoading}
			<div class="mt-3 rounded-lg bg-background/60 p-3">
				<h4 class="mb-2 text-sm font-medium text-foreground">
					{training ? setupHeading(training) : 'How you’ll run it'}
				</h4>
				<SetupRailLoading />
			</div>
		{:else if card.canShowSetup && card.setupTraining}
			{#if card.railChips.length > 0}
				<div class="mt-3 rounded-lg bg-background/60 p-3">
					<h4 class="mb-2 text-sm font-medium text-foreground">
						{setupHeading(card.setupTraining)}
					</h4>
					<SetupRail
						training={card.setupTraining}
						pending={detailStore.pending}
						onopen={openSetup}
					/>
				</div>
			{/if}

			{#if !setupOpen}
				<SessionNotices {detailStore} />
			{/if}
			{#if SessionSetupSheet}
				<SessionSetupSheet
					training={card.setupTraining}
					store={detailStore}
					bind:open={setupOpen}
					bind:section={setupSection}
				/>
			{/if}
		{/if}

		<!-- Inline rating prompt (shown when training is completed but not yet rated) -->
		{#if card.needsRating && entry && training}
			<RateTrainingInline {entry} onRated={onEntryChanged} />
		{/if}

		<!-- Training detail content — blurred when rating is pending -->
		<div
			class="flex flex-col gap-4 transition-all duration-500"
			class:details-blurred={card.needsRating}
		>
			<!-- Coach message bubble -->
			{#if card.shownTraining?.description}
				<div class="flex gap-2">
					<div class="mt-0.5 flex-shrink-0">
						<MessageCircle class="h-4 w-4 text-primary-text" />
					</div>
					<div class="rounded-xl rounded-tl-none bg-muted px-3 py-2">
						<p class="text-sm text-foreground leading-relaxed">{card.shownTraining.description}</p>
					</div>
				</div>
			{/if}

			<!-- Entry notification (coach feedback after completion) -->
			{#if entry?.notification?.content}
				<div class="flex gap-2">
					<div class="mt-0.5 flex-shrink-0">
						<MessageCircle class="h-4 w-4 text-primary-text" />
					</div>
					<div class="rounded-xl rounded-tl-none bg-muted px-3 py-2">
						<p class="text-sm text-foreground leading-relaxed">{entry.notification.content}</p>
						<!--
							The numbers the message is chosen from, which arrive in the same
							object and were being dropped. They say what the sentence only
							implies: whether the day's training load was met.
						-->
						{#if card.load}
							<div class="mt-2">
								<div class="flex items-baseline justify-between text-[11px] text-muted-foreground">
									<span>Training load</span>
									<span class="tabular-nums">{card.load.done} of {card.load.goal}</span>
								</div>
								<div
									class="mt-1 h-1 w-full overflow-hidden rounded-full bg-border"
									role="img"
									aria-label="Training load {card.load.done} of {card.load.goal} planned"
								>
									<!-- Capped at full: over target is a normal day, not an overflow. -->
									<div
										class="h-full rounded-full bg-primary"
										style="width: {Math.min(card.load.ratio, 1) * 100}%"
									></div>
								</div>
							</div>
						{/if}
					</div>
				</div>
			{/if}

			<!-- Training blocks -->
			{#if card.drawnTraining?.training?.blocks && card.drawnTraining.training.blocks.length > 0}
				<SessionBlocks
					blocks={card.drawnTraining.training.blocks}
					cooldownIndex={card.cooldownIndex}
					cooldownNeedsOwnRow={card.cooldownNeedsOwnRow}
					cooldownRemoved={card.cooldownRemoved}
					cooldownPending={detailStore.pending === 'cooldown'}
					onCooldownChange={setCooldown}
					turnaround={card.turnaround}
				/>
			{/if}

			<!-- Plan vs Actual metrics table -->
			{#if card.shownTraining || entry}
				<SessionMetrics rows={card.metricRows} />
			{/if}
		</div>
	</div>
{/if}

<style>
	.details-blurred {
		filter: blur(4px);
		opacity: 0.5;
		pointer-events: none;
		user-select: none;
	}
</style>
