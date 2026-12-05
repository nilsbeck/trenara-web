<script lang="ts">
	import type { ScheduledTraining } from '#lib/server/trenara/types.js';
	import {
		ChevronRight,
		Flag,
		Footprints,
		Gauge,
		Loader2,
		Mountain,
		MoveHorizontal,
		Repeat
	} from '@lucide/svelte';
	import CooldownIcon from '#lib/components/icons/cooldown-icon.svelte';
	import type { SessionDetailStore } from '#lib/stores/session-detail.svelte.js';
	import type { SetupSheetModel } from '#lib/stores/setup-sheet.svelte.js';
	import type { SettingKey } from '#lib/utils/session-setup.js';

	/** The setup sheet's index: every setting the session offers, each a way into its editor. */
	let {
		sheet,
		training,
		store,
		onpick
	}: {
		sheet: SetupSheetModel;
		training: ScheduledTraining;
		store: SessionDetailStore;
		onpick: (key: SettingKey) => void;
	} = $props();

	const ICONS = {
		terrain: Mountain,
		shoe: Footprints,
		effort: Gauge,
		volume: MoveHorizontal,
		cooldown: Gauge,
		pacing: Flag,
		session: Repeat
	} as const;
</script>

<p class="mb-3 text-xs leading-relaxed text-muted-foreground">
	Everything your coach allows on this session. Options the coach has locked are not listed.
</p>

<div class="flex flex-col">
	{#each sheet.tuneSettings as setting (setting.key)}
		{@const Icon = ICONS[setting.key]}
		<button
			type="button"
			onclick={() => onpick(setting.key)}
			class="flex w-full items-center gap-3 border-b border-border px-1 py-3 text-left text-sm transition-colors last:border-b-0 hover:bg-foreground/5"
		>
			<Icon class="h-4 w-4 shrink-0 text-muted-foreground" />
			<span class="flex-1">{setting.label}</span>
			<span
				class="flex items-center gap-1.5 text-xs"
				class:text-primary-text={setting.changed}
				class:text-muted-foreground={!setting.changed}
			>
				{#if setting.awaiting}
					<Loader2 class="h-3 w-3 animate-spin" />
				{:else}
					{setting.value ?? 'Not set'}
				{/if}
			</span>
			<ChevronRight class="h-4 w-4 shrink-0 text-border" />
		</button>
	{/each}
</div>

{#if sheet.cooldown}
	<!--
		The index is the full inventory of what this session allows, so the
		cool-down is listed here too — but as a switch rather than a
		drill-in, and the control a runner actually reaches for is the one on
		the block itself, where the change can be seen happening.
	-->
	<button
		type="button"
		disabled={store.pending === 'cooldown'}
		onclick={() => store.setCooldown(!training.has_cooldown)}
		class="flex w-full items-center gap-3 border-t border-border px-1 py-3 text-left text-sm disabled:opacity-60"
	>
		<CooldownIcon class="h-4 w-4 shrink-0 text-muted-foreground" />
		<span class="flex-1">
			Cool-down
			<span class="block text-[11px] text-muted-foreground">
				{training.has_cooldown ? 'Part of this session' : 'Removed from this session'}
			</span>
		</span>
		{#if store.pending === 'cooldown'}
			<Loader2 class="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
		{:else}
			<span
				class="relative h-5 w-9 shrink-0 rounded-full border transition-colors {training.has_cooldown
					? 'border-primary bg-primary/30'
					: 'border-border bg-muted'}"
			>
				<span
					class="absolute top-[2px] h-[15px] w-[15px] rounded-full transition-all {training.has_cooldown
						? 'left-[17px] bg-primary'
						: 'left-[2px] bg-muted-foreground'}"
				></span>
			</span>
		{/if}
	</button>
{/if}

{#if sheet.replaceSettings.length > 0}
	<div class="mt-4 border-t border-border pt-3">
		<p class="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
			Replace this session
		</p>
		<div class="flex flex-col">
			{#each sheet.replaceSettings as setting (setting.key)}
				{@const Icon = ICONS[setting.key]}
				<button
					type="button"
					onclick={() => onpick(setting.key)}
					class="flex w-full items-center gap-3 border-b border-border px-1 py-3 text-left text-sm transition-colors last:border-b-0 hover:bg-foreground/5"
				>
					<Icon class="h-4 w-4 shrink-0 text-muted-foreground" />
					<span class="flex-1">{setting.label}</span>
					<span
						class="text-xs"
						class:text-primary-text={setting.changed}
						class:text-muted-foreground={!setting.changed}>{setting.value}</span
					>
					<ChevronRight class="h-4 w-4 shrink-0 text-border" />
				</button>
			{/each}
		</div>
	</div>
{/if}
