<script lang="ts">
	import type { ScheduledTraining } from '#lib/server/trenara/types.js';

	/**
	 * The day's sessions as a row of choices, on a day that has more than one.
	 * Without it the panel drew the first and the second could not be reached
	 * (`selectedTraining` in the calendar store says how that happened).
	 */
	let {
		sessions,
		selected,
		onselect
	}: {
		sessions: Pick<ScheduledTraining, 'id' | 'title'>[];
		selected: number;
		onselect: (index: number) => void;
	} = $props();
</script>

{#if sessions.length > 1}
	<div class="mb-3 flex gap-2" role="group" aria-label="Sessions on this day">
		{#each sessions as session, i (session.id)}
			<button
				type="button"
				class="min-w-0 flex-1 truncate rounded-md border px-3 py-1.5 text-sm transition-colors"
				class:border-primary={i === selected}
				class:text-foreground={i === selected}
				class:border-border={i !== selected}
				class:text-muted-foreground={i !== selected}
				class:hover:text-foreground={i !== selected}
				aria-pressed={i === selected}
				onclick={() => onselect(i)}
				data-testid="session-choice"
			>
				{session.title || `Session ${i + 1}`}
			</button>
		{/each}
	</div>
{/if}
