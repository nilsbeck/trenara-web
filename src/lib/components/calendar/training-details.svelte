<script lang="ts">
	import type { ScheduledTraining, Entry } from '#lib/server/trenara/types.js';
	import {
		Activity,
		Bike,
		Footprints,
		MessageCircle,
		Clock,
		Route,
		Gauge,
		Check,
		Trash2,
		Loader2,
		Star,
		Repeat,
		TriangleAlert,
		X
	} from '@lucide/svelte';
	import GiveFeedbackModal from '#lib/components/modals/give-feedback-modal.svelte';
	import ChangeDateModal from '#lib/components/modals/change-date-modal.svelte';
	import RateTrainingInline from '#lib/components/training/rate-training-inline.svelte';
	import TreadmillMode from '#lib/components/training/treadmill-mode.svelte';
	import SessionShapeBar from '#lib/components/training/session-shape-bar.svelte';
	import SetupRail from '#lib/components/training/setup-rail.svelte';
	import SetupRailLoading from '#lib/components/training/setup-rail-loading.svelte';
	import AddTraining from '#lib/components/training/add-training.svelte';
	import { loadOnce, reloadOnStaleChunk, whenIdle } from '#lib/utils/load-once.js';
	import { trainingLoad } from '#lib/utils/training-load.js';
	import { describeError, describeResponse } from '#lib/utils/network.js';
	import { SessionDetailStore } from '#lib/stores/session-detail.svelte.js';
	import SessionBlocks from '#lib/components/training/session-blocks.svelte';
	import IntelligenceNote from '#lib/components/training/intelligence-note.svelte';
	import { intelligenceParagraphs } from '#lib/utils/intelligence.js';
	import { findTurnaround } from '#lib/utils/turnaround.js';
	import { trainingColor } from '#lib/utils/hex-color.js';
	import RaceTargetModal from '#lib/components/modals/race-target-modal.svelte';
	import { RaceTargetStore } from '#lib/stores/race-target.svelte.js';
	import {
		forecastForRace,
		isGoalRace,
		trenaraClock,
		type RaceTarget
	} from '#lib/utils/race-target.js';
	import { sessionDistanceUnit } from '#lib/utils/treadmill-instructions.js';
	import {
		activityIcon,
		cooldownBlockIndex,
		chipSettings,
		hasSetupFlags,
		setupHeading,
		isRun,
		sessionSettings,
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

	// True when the entry exists but has no RPE rating yet
	const needsRating = $derived(entry != null && entry.rpe == null);

	// Null on anything that is not a training notification — see `trainingLoad`.
	const load = $derived(trainingLoad(entry));

	let deleting = $state(false);
	let confirmingDelete = $state(false);

	// True when selectedDate is today or in the future
	const isTodayOrFuture = $derived.by(() => {
		if (!selectedDate) return false;
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		const [y, m, d] = selectedDate.split('-').map(Number);
		return new Date(y, m - 1, d) >= today;
	});

	// Show delete only for scheduled (unexecuted) trainings on today or future
	// dates that the plan actually allows editing. `can_be_edited` is false on
	// sessions Trenara pins — the goal race, for one — and offering delete there
	// only produces a rejected call. The move-date control beside it
	// (`canMove`) checks the same flag.
	// Move only a session not yet run. `can_be_edited` stays true on a session
	// once it has been run, so on its own it left the move-date button behind
	// after every other control had gone, offering to move a run that already
	// happened. Unlike delete, a missed session in the past can still move.
	// A rating on a day already gone is shown, not reopened. Only a rated one:
	// a past run that was never rated still needs its rating, and the star is
	// one of the two ways to give it.
	const ratingSettled = $derived(entry != null && entry.rpe != null && !isTodayOrFuture);

	const canMove = $derived(training !== null && training.can_be_edited && entry === null);

	const canDelete = $derived(
		training !== null && training.can_be_edited && entry === null && isTodayOrFuture
	);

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

	// The detail once it lands, the week's copy until then.
	const shownTraining = $derived(detailStore.detail ?? training);

	// ── Race time goal ─────────────────────────────────────────────
	//
	// On the goal race only: the finish time the runner has chosen on this
	// device, and the session redrawn for it (`#lib/utils/race-target`).
	// `drawnTraining` is for display — the plan, the summary, the metrics, the
	// treadmill steps. Everything that writes keeps reading `shownTraining` and
	// `setupTraining`, which are Trenara's, so nothing redrawn here can reach a
	// request. Seeded once, during setup, so the server draws the card with it.
	// svelte-ignore state_referenced_locally
	const raceTargets = new RaceTargetStore(raceTarget);

	const drawnTraining = $derived(raceTargets.shown(shownTraining));
	const raceSeconds = $derived(raceTargets.secondsFor(shownTraining));
	const canSetRaceTime = $derived(entry === null && isGoalRace(shownTraining));
	const raceInit = $derived.by(() => {
		const plan = shownTraining?.training;
		if (!plan) return null;
		const distance = plan.total_distance_value ?? plan.total_distance_in_km ?? 0;
		return {
			plannedSeconds: plan.total_time_in_sec,
			forecastSeconds: forecastForRace(
				raceForecast?.seconds,
				raceForecast?.distance,
				distance || null
			),
			currentSeconds: raceSeconds,
			distance
		};
	});

	// Only before the run: the note explains today's adjusted distance and
	// offers to shorten it, which is no longer true of a session already done.
	const intelligence = $derived(entry === null ? intelligenceParagraphs(shownTraining) : null);

	// Which copy the setup controls render from: the detail once it lands, and
	// the week's own copy before that *if* it already carries the capability
	// flags. Nothing in the path would strip them — the API client casts
	// res.json() with no schema, and the schedule route re-serialises each
	// training whole — so this asks rather than assumes. Where the week does
	// carry them the rail is there on the first paint and the fetch only
	// confirms it; where it does not, this is null until the detail arrives.
	const setupTraining = $derived(
		detailStore.detail ?? (training && hasSetupFlags(training) ? training : null)
	);

	// What this session actually offers. Every entry is already gated on the
	// flag that governs it, so the question here is only whether anything came
	// back at all — not `can_be_edited`, which the card used to treat as a
	// master switch over the whole of setup. It is not one: the goal race sends
	// it false while offering both an intensity change and the pacing plan, and
	// reading it as a master switch hid the entire rail on the one session
	// whose pacing plan is the point. It now gates the two settings it really
	// does speak for — terrain and shoe, the ones with no flag of their own —
	// inside `sessionSettings`.
	const settings = $derived(setupTraining ? sessionSettings(setupTraining) : []);

	const canShowSetup = $derived(setupTraining !== null && entry === null && settings.length > 0);

	// The panel is only worth drawing where it would hold something. A session
	// whose every setting lives elsewhere — the cool-down on its block, the
	// workout behind its title — would otherwise get a heading over an empty
	// box, which reads as a section that failed to load.
	const railChips = $derived(setupTraining ? chipSettings(setupTraining) : []);

	// While the fetch is out with nothing to render yet, the rail says so rather
	// than being absent. The week's copy already says whether the plan lets this
	// session be edited, so a session Trenara pins — the goal race — never gets
	// a rail promised to it that then fails to appear.
	const setupLoading = $derived(
		detailStore.loading &&
			setupTraining === null &&
			entry === null &&
			training !== null &&
			training.can_be_edited
	);

	// Treadmill mode is only meaningful for a running session that hasn't been
	// completed yet. A cross-trained session has no pace to hold on a belt, so
	// the button goes with the rest of the running detail — and it goes as soon
	// as the swap lands, which is why this reads the detail rather than the week.
	const canUseTreadmillMode = $derived(
		shownTraining !== null && entry === null && isRun(shownTraining)
	);

	// ── Cool-down ──────────────────────────────────────────────────
	//
	// Only sessions that have a cool-down can drop one, and the API does not
	// flag which block it is, so the control attaches to the block we can
	// identify and falls back to its own row when we cannot.
	// `has_cooldown` decides which way the control reads, and the week's copy
	// carries the flag without it. Without this guard a session whose cool-down
	// is present renders the ghost row that means the runner dropped it.
	const canToggleCooldown = $derived(
		setupTraining !== null &&
			entry === null &&
			!!setupTraining.can_toggle_cooldown &&
			'has_cooldown' in setupTraining
	);

	const cooldownIndex = $derived(
		setupTraining && canToggleCooldown ? cooldownBlockIndex(setupTraining) : -1
	);

	/** True when the cool-down is on but its block could not be pointed at. */
	const cooldownNeedsOwnRow = $derived(
		canToggleCooldown && !!setupTraining?.has_cooldown && cooldownIndex === -1
	);

	/** True when the cool-down has been dropped, so the plan shows what is gone. */
	const cooldownRemoved = $derived(canToggleCooldown && !setupTraining?.has_cooldown);

	// Halfway, for a runner who goes out and back. Read off the shown copy, so
	// it moves as soon as a cool-down change lands; a run already done has no
	// way home left to plan.
	const turnaround = $derived(
		shownTraining && entry === null ? findTurnaround(shownTraining) : null
	);

	function setCooldown(next: boolean) {
		void detailStore.setCooldown(next);
	}

	// Whether the session itself can be replaced, which decides whether the
	// change-session button appears among the other actions.
	const canChangeSession = $derived(
		canShowSetup &&
			!!setupTraining &&
			(!!setupTraining.can_cross_train || !!setupTraining.can_be_exchanged)
	);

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
		if (!setupTraining) return;
		return whenIdle(() => void loadSetupSheet().catch(() => {}));
	});

	// Reset confirmation state whenever the training changes (user navigates to another day)
	$effect(() => {
		const _t = training?.id;
		confirmingDelete = false;
	});

	async function handleDelete() {
		if (!training) return;

		deleting = true;
		confirmingDelete = false;
		try {
			const res = await fetch('/api/v1/training/delete', {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ trainingId: training.id, type: 'scheduled' })
			});

			if (!res.ok) {
				throw new Error(await describeResponse(res, 'Could not delete this session.'));
			}

			onScheduleChanged?.();
		} catch (e) {
			alert(describeError(e, 'Could not delete this session.'));
		} finally {
			deleting = false;
		}
	}
</script>

{#if isLoading}
	<div class="flex items-center justify-center gap-2 py-8 text-muted-foreground" role="status">
		<Loader2 class="h-4 w-4 animate-spin" />
		<p class="text-sm">Loading…</p>
	</div>
{:else if !training && !entry}
	<div class="flex items-center justify-center {selectedDate && isTodayOrFuture ? '' : 'py-8'}">
		{#if selectedDate && isTodayOrFuture}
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
		{#if intelligence}
			<IntelligenceNote paragraphs={intelligence} />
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
				{:else if shownTraining}
					{@const colour = trainingColor(shownTraining)}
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
						{@const kind = activityIcon(shownTraining.cross_type)}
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
							{:else if shownTraining}
								{shownTraining.title}
							{/if}
						</h3>
					</div>
					{#if shownTraining}
						<!--
							On its own line rather than crammed into the title at 10px in
							brackets. It is the first thing a runner checks about a session.
						-->
						<p class="mt-0.5 text-xs tabular-nums text-muted-foreground">
							{sessionSummary(drawnTraining ?? shownTraining)}
						</p>
					{/if}
					{#if raceSeconds !== null && shownTraining?.training}
						<p class="mt-0.5 text-xs text-primary" data-testid="race-target-note">
							Your race time goal · Trenara planned {trenaraClock(
								shownTraining.training.total_time_in_sec
							)}
						</p>
					{/if}
					{#if drawnTraining && !entry}
						<SessionShapeBar training={drawnTraining} />
					{/if}
				</div>
			</div>

			<!-- Action buttons -->
			<div class="flex items-center gap-1.5 shrink-0">
				{#if canSetRaceTime && raceInit && shownTraining}
					{@const raceId = shownTraining.id}
					<RaceTargetModal
						init={raceInit}
						unit={sessionDistanceUnit(shownTraining)}
						onsave={(seconds) => raceTargets.save(raceId, seconds)}
						onreset={() => raceTargets.reset()}
					/>
				{/if}
				{#if canUseTreadmillMode && drawnTraining}
					<TreadmillMode training={drawnTraining} />
				{/if}
				{#if entry && training}
					<GiveFeedbackModal {training} {entry} onRated={onEntryChanged} readonly={ratingSettled} />
				{/if}
				{#if canChangeSession}
					<!--
						Moved off the title and in with the other session-level actions —
						delete, change date — rather than living as a control hidden inside
						the heading text.
					-->
					<button
						type="button"
						onclick={() => openSetup('session')}
						class="rounded-md p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
						aria-label="Change session"
					>
						<Repeat class="h-5 w-5" />
					</button>
				{/if}
				{#if canMove && training}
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
				{#if canDelete}
					{#if confirmingDelete}
						<!-- Inline confirmation -->
						<div class="flex items-center gap-1">
							<span class="text-xs text-muted-foreground pr-1">Remove?</span>
							<button
								type="button"
								onclick={handleDelete}
								disabled={deleting}
								class="rounded-md px-2 py-1 text-xs font-medium bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 transition-colors"
							>
								{#if deleting}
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
		{#if setupLoading}
			<div class="mt-3 rounded-lg bg-background/60 p-3">
				<h4 class="mb-2 text-sm font-medium text-foreground">
					{training ? setupHeading(training) : 'How you’ll run it'}
				</h4>
				<SetupRailLoading />
			</div>
		{:else if canShowSetup && setupTraining}
			{#if railChips.length > 0}
				<div class="mt-3 rounded-lg bg-background/60 p-3">
					<h4 class="mb-2 text-sm font-medium text-foreground">
						{setupHeading(setupTraining)}
					</h4>
					<SetupRail training={setupTraining} pending={detailStore.pending} onopen={openSetup} />
				</div>
			{/if}

			<!--
				Setup errors are shown inside the sheet while it is open. The
				cool-down control sits on the block instead, out here, so without
				this a refused change looked exactly like a button doing nothing.
			-->
			{#if detailStore.undoable && !setupOpen}
				<!--
					Replacing a session rewrites every block, which is a lot for one
					tap — but it is reversible, so this stands in for a confirm dialog
					rather than making every deliberate swap answer one.
				-->
				<div
					class="mt-2 flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs"
					role="status"
				>
					<span class="flex-1 text-foreground">{detailStore.undoable.message}</span>
					<button
						type="button"
						onclick={() => detailStore.undo()}
						class="shrink-0 rounded-full border border-border px-2.5 py-0.5 font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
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

			{#if detailStore.error && !setupOpen}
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
			{#if SessionSetupSheet}
				<SessionSetupSheet
					training={setupTraining}
					store={detailStore}
					bind:open={setupOpen}
					bind:section={setupSection}
				/>
			{/if}
		{/if}

		<!-- Inline rating prompt (shown when training is completed but not yet rated) -->
		{#if needsRating && entry && training}
			<RateTrainingInline {entry} onRated={onEntryChanged} />
		{/if}

		<!-- Training detail content — blurred when rating is pending -->
		<div
			class="flex flex-col gap-4 transition-all duration-500"
			class:details-blurred={needsRating}
		>
			<!-- Coach message bubble -->
			{#if shownTraining?.description}
				<div class="flex gap-2">
					<div class="mt-0.5 flex-shrink-0">
						<MessageCircle class="h-4 w-4 text-primary" />
					</div>
					<div class="rounded-xl rounded-tl-none bg-muted px-3 py-2">
						<p class="text-sm text-foreground leading-relaxed">{shownTraining.description}</p>
					</div>
				</div>
			{/if}

			<!-- Entry notification (coach feedback after completion) -->
			{#if entry?.notification?.content}
				<div class="flex gap-2">
					<div class="mt-0.5 flex-shrink-0">
						<MessageCircle class="h-4 w-4 text-primary" />
					</div>
					<div class="rounded-xl rounded-tl-none bg-muted px-3 py-2">
						<p class="text-sm text-foreground leading-relaxed">{entry.notification.content}</p>
						<!--
							The numbers the message is chosen from, which arrive in the same
							object and were being dropped. They say what the sentence only
							implies: whether the day's training load was met.
						-->
						{#if load}
							<div class="mt-2">
								<div class="flex items-baseline justify-between text-[11px] text-muted-foreground">
									<span>Training load</span>
									<span class="tabular-nums">{load.done} of {load.goal}</span>
								</div>
								<div
									class="mt-1 h-1 w-full overflow-hidden rounded-full bg-border"
									role="img"
									aria-label="Training load {load.done} of {load.goal} planned"
								>
									<!-- Capped at full: over target is a normal day, not an overflow. -->
									<div
										class="h-full rounded-full bg-primary"
										style="width: {Math.min(load.ratio, 1) * 100}%"
									></div>
								</div>
							</div>
						{/if}
					</div>
				</div>
			{/if}

			<!-- Training blocks -->
			{#if drawnTraining?.training?.blocks && drawnTraining.training.blocks.length > 0}
				<SessionBlocks
					blocks={drawnTraining.training.blocks}
					{cooldownIndex}
					{cooldownNeedsOwnRow}
					{cooldownRemoved}
					cooldownPending={detailStore.pending === 'cooldown'}
					onCooldownChange={setCooldown}
					{turnaround}
				/>
			{/if}

			<!-- Plan vs Actual metrics table -->
			{#if shownTraining || entry}
				<div>
					<h4 class="mb-2 text-sm font-medium text-foreground">Metrics</h4>
					<div class="overflow-hidden rounded-lg border border-border">
						<table class="w-full text-sm">
							<thead>
								<tr class="bg-muted">
									<th class="px-3 py-2 text-left font-medium text-muted-foreground">Metric</th>
									{#if training}
										<th class="px-3 py-2 text-right font-medium text-muted-foreground">Plan</th>
									{/if}
									{#if entry}
										<th class="px-3 py-2 text-right font-medium text-muted-foreground">Actual</th>
									{/if}
								</tr>
							</thead>
							<tbody>
								<tr class="border-t border-border">
									<td class="px-3 py-2 text-muted-foreground">
										<div class="flex items-center gap-1.5">
											<Route class="h-3.5 w-3.5" />
											Distance
										</div>
									</td>
									{#if training}
										<td class="px-3 py-2 text-right text-foreground">
											{shownTraining?.training?.total_distance ?? '-'}
										</td>
									{/if}
									{#if entry}
										<td class="px-3 py-2 text-right text-foreground">{entry.distance}</td>
									{/if}
								</tr>
								<tr class="border-t border-border">
									<td class="px-3 py-2 text-muted-foreground">
										<div class="flex items-center gap-1.5">
											<Route class="h-3.5 w-3.5" />
											Core
										</div>
									</td>
									{#if training}
										<td class="px-3 py-2 text-right text-foreground">
											{shownTraining?.training?.core_distance ?? '-'}
										</td>
									{/if}
									{#if entry}
										<td class="px-3 py-2 text-right text-foreground">-</td>
									{/if}
								</tr>
								<tr class="border-t border-border">
									<td class="px-3 py-2 text-muted-foreground">
										<div class="flex items-center gap-1.5">
											<Clock class="h-3.5 w-3.5" />
											Time
										</div>
									</td>
									{#if training}
										<td class="px-3 py-2 text-right text-foreground">
											{drawnTraining?.training?.total_time ?? '-'}
										</td>
									{/if}
									{#if entry}
										<td class="px-3 py-2 text-right text-foreground">{entry.time}</td>
									{/if}
								</tr>
								<tr class="border-t border-border">
									<td class="px-3 py-2 text-muted-foreground">
										<div class="flex items-center gap-1.5">
											<Gauge class="h-3.5 w-3.5" />
											Heartrate
										</div>
									</td>
									{#if training}
										<td class="px-3 py-2 text-right text-foreground">-</td>
									{/if}
									{#if entry}
										<td class="px-3 py-2 text-right text-foreground"
											>{entry.avg_heartbeat ?? '-'}</td
										>
									{/if}
								</tr>
								<tr class="border-t border-border">
									<td class="px-3 py-2 text-muted-foreground">
										<div class="flex items-center gap-1.5">
											<Gauge class="h-3.5 w-3.5" />
											Elevation
										</div>
									</td>
									{#if training}
										<td class="px-3 py-2 text-right text-foreground">-</td>
									{/if}
									{#if entry}
										<td class="px-3 py-2 text-right text-foreground"
											>{entry.total_altitude ?? '-'}</td
										>
									{/if}
								</tr>
								{#if entry}
									<tr class="border-t border-border">
										<td class="px-3 py-2 text-muted-foreground">
											<div class="flex items-center gap-1.5">
												<Star class="h-3.5 w-3.5" />
												RPE
											</div>
										</td>
										{#if training}
											<td class="px-3 py-2 text-right text-foreground">-</td>
										{/if}
										<td class="px-3 py-2 text-right">
											{#if entry.rpe != null}
												<span class="font-medium text-foreground">{entry.rpe}</span>
												<span class="text-xs text-muted-foreground">/10</span>
											{:else}
												<span class="text-muted-foreground">-</span>
											{/if}
										</td>
									</tr>
								{/if}
							</tbody>
						</table>
					</div>
				</div>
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
