<script lang="ts">
	import { Calendar, ChevronDown, Loader2, Target, UserCircle } from '@lucide/svelte';
	import AppFrame from '#lib/components/shared/app-frame.svelte';
	import DashboardColumns from '#lib/components/dashboard/dashboard-columns.svelte';

	/** The calendar's own column heads: the same for everyone, so drawn as they will be. */
	const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
</script>

<!--
	The dashboard, before it has arrived.

	A slow connection kept the screen on the splash — or, on iOS, a blank one —
	for the several seconds the dashboard took to come back, with nothing to
	say the app was doing anything. When the dashboard has not answered within
	a moment, the service worker shows this instead, from disk, and holds on to
	the request still in flight.

	It is the app's own frame and cards, drawn from the same components as the
	real page, with nothing of the runner's in them: what it promises is only
	that the plan is on its way. The heights are the real cards' — the goal
	card's head, the calendar's week (below 768px, where the calendar folds to
	a week) or month, and the day below it — measured in Chromium with the real
	dashboard rendered, so that each card arrives where its placeholder was.

	Inside each card, the outline of what will fill it — a skeleton, not an
	empty box. Empty cards around one spinner read as two cards that failed to
	load and one that is trying. The outline says all three are on their way,
	and shows the runner where each thing will be before it is there. Every
	bone shimmers with one sweep across the page rather than each on its own
	beat; still, for anyone who has asked for less motion.
-->

<svelte:head>
	<!--
		The hand-over. This starts a navigation to the dashboard as soon as the
		page has loaded; the service worker answers it with the request already
		in flight rather than asking again, and this page stays on screen until
		that answer arrives. A refresh replaces the history entry rather than
		adding one, so Back never returns here.

		A URL rather than a bare refresh, so that opening `/launch` directly
		ends on the dashboard instead of reloading itself for ever.
	-->
	<meta http-equiv="refresh" content="0; url=/dashboard" />
	<meta name="robots" content="noindex" />
</svelte:head>

<AppFrame>
	{#snippet greeting()}
		<!-- The greeting's line, held open: the name arrives with the page. -->
		&nbsp;
	{/snippet}

	{#snippet menu()}
		<!--
			The account button's footprint, not a button: there is no menu to
			open yet. The fallback face it shows when the account has no picture.
		-->
		<span class="flex items-center gap-2 px-3 py-2" aria-hidden="true">
			<UserCircle class="h-8 w-8 text-muted-foreground" />
			<ChevronDown class="h-4 w-4 text-muted-foreground" />
		</span>
	{/snippet}

	<DashboardColumns>
		{#snippet cards()}
			<!--
				The goal card's head: the icon and the goal's name, the line of
				date, distance and weeks left, and the two predicted figures under
				their rule. Bones where the runner's own words will be, the labels
				that are the same for everyone written out.
			-->
			<div
				class="h-[13.1875rem] overflow-hidden rounded-lg border border-border bg-card p-6 shadow-sm"
				aria-hidden="true"
				data-testid="launch-goal-card"
			>
				<div class="mb-4 flex items-center gap-3">
					<Target class="h-6 w-6 shrink-0 text-primary/40" />
					<span class="bone h-5 w-44 rounded-md"></span>
				</div>
				<span class="bone mb-4 block h-3 w-3/4 rounded"></span>
				<div class="flex h-5 items-center gap-3">
					<Calendar class="h-4 w-4 shrink-0 text-muted-foreground/50" />
					<span class="bone h-3 w-20 rounded"></span>
					<span class="bone h-3 w-14 rounded"></span>
					<span class="bone h-3 w-24 rounded"></span>
				</div>
				<div class="mt-4 border-t border-border pt-3">
					<div class="flex items-stretch text-center">
						<div class="flex flex-1 flex-col items-center">
							<span class="bone h-6 w-20 rounded-md"></span>
							<span class="mt-1.5 text-[11px] leading-tight text-muted-foreground/60"
								>Predicted time</span
							>
						</div>
						<div class="w-px shrink-0 bg-border"></div>
						<div class="flex flex-1 flex-col items-center">
							<span class="bone h-6 w-20 rounded-md"></span>
							<span class="mt-1.5 text-[11px] leading-tight text-muted-foreground/60"
								>Predicted pace</span
							>
						</div>
					</div>
				</div>
			</div>
		{/snippet}

		{#snippet calendar()}
			<div class="relative mx-auto flex w-[28rem] max-w-full flex-col gap-4">
				<!--
					The calendar: its header says what is happening, in the place
					the month's name will be, over the days of the week — which are
					the same for everyone — and a grid of empty days. One row below
					768px, where the calendar opens folded to the week; six above.
				-->
				<div
					class="h-[9.875rem] overflow-hidden rounded-xl border border-border bg-card p-4 shadow-lg md:h-[23.625rem]"
					data-testid="launch-placeholder"
				>
					<div class="mb-4 flex items-center justify-between">
						<div class="flex items-center gap-2 py-1.5" role="status">
							<Loader2 class="h-4 w-4 animate-spin text-primary-text" aria-hidden="true" />
							<span class="text-sm font-medium text-muted-foreground">Loading your plan…</span>
						</div>
						<div class="flex items-center gap-1" aria-hidden="true">
							{#each ['refresh', 'previous', 'next'] as control (control)}
								<span class="bone m-2 h-4 w-4 rounded"></span>
							{/each}
						</div>
					</div>
					<div aria-hidden="true">
						<div class="mb-1 grid grid-cols-7 gap-1">
							{#each DAY_NAMES as dayName (dayName)}
								<div class="py-1 text-center text-xs font-medium text-muted-foreground/60">
									{dayName}
								</div>
							{/each}
						</div>
						<div class="grid grid-cols-7 gap-1">
							<!-- Position is the identity here: a cell is only a slot in the grid. -->
							{#each { length: 42 }, i (i)}
								<span class="bone h-10 rounded-lg {i >= 7 ? 'hidden md:block' : ''}"></span>
							{/each}
						</div>
					</div>
				</div>

				<!--
					The day below it: a session's coloured edge and icon, its
					title and figures, and the shape of its steps.
				-->
				<div
					class="h-96 overflow-hidden rounded-xl border border-border bg-card p-4 shadow-lg"
					aria-hidden="true"
					data-testid="launch-day"
				>
					<div class="flex items-stretch gap-2">
						<span class="bone w-[3px] shrink-0 rounded-full"></span>
						<span class="bone mt-0.5 h-8 w-8 shrink-0 rounded-lg"></span>
						<div class="flex min-w-0 flex-1 flex-col gap-2 pt-1">
							<span class="bone h-4 w-40 rounded-md"></span>
							<span class="bone h-3 w-24 rounded"></span>
						</div>
					</div>
					<span class="bone mt-5 block h-2 w-full rounded-full"></span>
					<div class="mt-5 flex flex-col gap-2.5">
						{#each ['w-3/4', 'w-full', 'w-5/6', 'w-2/3'] as width, i (i)}
							<span class="bone h-3 rounded {width}"></span>
						{/each}
					</div>
					<div class="mt-6 rounded-lg bg-background/60 p-3">
						<span class="bone block h-3.5 w-28 rounded"></span>
						<div class="mt-3 flex flex-col gap-2">
							{#each ['w-1/2', 'w-2/3', 'w-2/5'] as width, i (i)}
								<span class="bone h-3 rounded {width}"></span>
							{/each}
						</div>
					</div>
				</div>
			</div>
		{/snippet}
	</DashboardColumns>
</AppFrame>

<style>
	/*
	 * One highlight travelling across the whole page. `fixed` sizes and places
	 * the gradient against the viewport, so every bone shows its own slice of
	 * the same sweep and they move together. Where `fixed` is not honoured
	 * (iOS Safari), each bone sweeps by itself — still in step, since they
	 * share one animation and start together.
	 */
	/* No `display` of its own: it would outrank `hidden` on the folded rows. */
	.bone {
		background-color: var(--color-muted);
		background-image: linear-gradient(
			100deg,
			var(--color-muted) 40%,
			hsl(220 17% 25%) 50%,
			var(--color-muted) 60%
		);
		background-size: 200% 100%;
		background-attachment: fixed;
		animation: shimmer 1.8s ease-in-out infinite;
	}

	@keyframes shimmer {
		from {
			background-position: 150% 0;
		}
		to {
			background-position: -50% 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bone {
			animation: none;
		}
	}
</style>
