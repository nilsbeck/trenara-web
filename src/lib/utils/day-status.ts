import type { TrainingStatus } from '#lib/stores/calendar.svelte.js';

/**
 * A calendar day's dots, in words.
 *
 * The dots tell their states apart by colour — green done, red missed, violet
 * an activity nothing planned — and a strength dot by being split with white.
 * None of that reaches a screen reader, and colour alone does not reach
 * everyone who can see the screen either. Each day carries this as its
 * accessible description (`calendar-cell.svelte`), so the button is still
 * named "Select day 24" and is then described: "Training done. Strength
 * missed."
 */
const RUN: Record<Exclude<TrainingStatus, 'none'>, string> = {
	scheduled: 'Training planned',
	completed: 'Training done',
	missed: 'Training missed',
	unplanned: 'An activity with nothing planned'
};

const STRENGTH: Record<Exclude<TrainingStatus, 'none'>, string> = {
	scheduled: 'Strength planned',
	completed: 'Strength done',
	missed: 'Strength missed',
	unplanned: 'Strength with nothing planned'
};

export function describeDayStatus(run: TrainingStatus, strength: TrainingStatus): string {
	const parts = [
		run === 'none' ? null : RUN[run],
		strength === 'none' ? null : STRENGTH[strength]
	].filter((part): part is string => part !== null);
	return parts.length === 0 ? 'Nothing planned' : `${parts.join('. ')}.`;
}
