import { describe, it, expect } from 'vitest';
import { describeDayStatus } from './day-status';

describe('describeDayStatus', () => {
	it.each([
		['completed', 'missed', 'Training done. Strength missed.'],
		['scheduled', 'scheduled', 'Training planned. Strength planned.'],
		['unplanned', 'none', 'An activity with nothing planned.'],
		['none', 'unplanned', 'Strength with nothing planned.'],
		['missed', 'none', 'Training missed.'],
		['none', 'completed', 'Strength done.'],
		['none', 'none', 'Nothing planned']
	] as const)('run %s, strength %s → %s', (run, strength, words) => {
		expect(describeDayStatus(run, strength)).toBe(words);
	});
});
