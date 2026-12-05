import { describe, expect, it } from 'vitest';
import type { ScheduledTraining, Shoe } from '#lib/server/trenara/types.js';
import { setupHeading, type SettingKey } from '#lib/utils/session-setup.js';
import { SessionDetailStore } from './session-detail.svelte';
import { createSetupSheetModel, shoeWearPercent, TerrainDraft } from './setup-sheet.svelte';

function run(overrides: Partial<ScheduledTraining> = {}): ScheduledTraining {
	return {
		id: 1,
		title: 'Easy run',
		can_be_edited: true,
		training: {
			blocks: [],
			total_time_in_sec: 3600,
			total_time: '01:00:00',
			total_distance: '10km',
			total_distance_in_km: 10
		},
		...overrides
	} as ScheduledTraining;
}

const shoe = (id: number, overrides: Partial<Shoe> = {}) =>
	({
		id,
		brand: 'Other',
		name: `Pair ${id}`,
		retired_at: null,
		lifetime_percentage: 40,
		...overrides
	}) as Shoe;

function sheet(
	training: ScheduledTraining,
	section: SettingKey | null = null,
	store = new SessionDetailStore()
) {
	return createSetupSheetModel(() => ({ training, section, store }));
}

describe('createSetupSheetModel', () => {
	it('titles the index as the card does, and an editor by its package when it has one', () => {
		const training = run({
			change_intensity_package: { title: 'Fine-tune intervals', text: '', steps: [] }
		});
		expect(sheet(training).title).toBe(setupHeading(training));
		expect(sheet(training, 'effort').title).toBe('Fine-tune intervals');
		expect(sheet(training, 'volume').title).toBe('Fine-tune distance');
		expect(sheet(training, 'shoe').title).toBe('Shoe');
	});

	it('pins the recommended shoe to the top and leaves retired pairs out', () => {
		const store = new SessionDetailStore();
		store.shoes = [shoe(1), shoe(2, { retired_at: '2026-01-01T00:00:00+00:00' }), shoe(3)];
		const model = sheet(run({ suggested_shoe: shoe(3) }), 'shoe', store);
		expect(model.recommendedShoeId).toBe(3);
		expect(model.orderedShoes.map((s) => s.id)).toEqual([3, 1]);
	});

	it('has an empty locker until the shoes arrive', () => {
		expect(sheet(run(), 'shoe').orderedShoes).toEqual([]);
	});

	it('keeps replacing the session apart from tuning it', () => {
		const model = sheet(run({ can_be_exchanged: true, can_change_intensity: true }));
		expect(model.replaceSettings.map((s) => s.key)).toEqual(['session']);
		expect(model.tuneSettings.some((s) => s.key === 'session')).toBe(false);
	});
});

describe('shoeWearPercent', () => {
	it('rounds the float noise away and caps at a full bar', () => {
		expect(shoeWearPercent(shoe(1, { lifetime_percentage: 30.260000000000005 }))).toBe(30);
		expect(shoeWearPercent(shoe(1, { lifetime_percentage: 112.4 }))).toBe(100);
	});
});

describe('TerrainDraft', () => {
	it('seats the session’s condition, falling back on values it does not know', () => {
		const draft = new TerrainDraft(() =>
			run({
				training_condition: {
					id: 1,
					surface: 'moon_dust',
					height_difference: 'strong',
					height: 120,
					height_unit: 'm',
					updated_at: 0
				}
			})
		);
		draft.seat();
		expect(draft.surface).toBe('road');
		expect(draft.height).toBe('strong');
		expect(draft.climb).toBe(120);
	});

	it('works the climb out per kilometre and says when it reads as another band', () => {
		const draft = new TerrainDraft(() => run());
		draft.climb = 150;
		expect(draft.perKm).toBe(15);
		expect(draft.bandLabel).toBe('Very hilly');
		expect(draft.bandDiffers).toBe(true);
		draft.height = 'strong';
		expect(draft.bandDiffers).toBe(false);
	});

	it('treats an emptied field as no climb, and refuses one out of range', () => {
		const draft = new TerrainDraft(() => run());
		draft.climb = null;
		expect(draft.valid).toBe(true);
		expect(draft.metres).toBe(0);
		expect(draft.perKm).toBeNull();
		draft.climb = -5;
		expect(draft.valid).toBe(false);
		draft.climb = 30001;
		expect(draft.valid).toBe(false);
	});
});
