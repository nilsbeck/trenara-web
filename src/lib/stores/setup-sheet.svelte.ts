import type {
	ScheduledTraining,
	Shoe,
	TrainingHeightDifference,
	TrainingSurface
} from '#lib/server/trenara/types.js';
import type { SessionDetailStore } from './session-detail.svelte';
import { appConfig } from './app-config.svelte';
import {
	activities,
	HEIGHT_DIFFERENCES,
	SURFACES,
	conditionClimb,
	elevationBand,
	metresPerKm,
	sessionSettings,
	setupHeading,
	type SettingKey
} from '#lib/utils/session-setup.js';

/** What the setup sheet is handed: its props, read through a getter so they stay live. */
export interface SetupSheetInput {
	training: ScheduledTraining;
	/** Which editor is showing. `null` is the index. */
	section: SettingKey | null;
	/** The session's detail store, which holds the shoe locker. */
	store: SessionDetailStore;
}

const TITLES: Record<SettingKey, string> = {
	terrain: 'Terrain',
	shoe: 'Shoe',
	effort: 'Fine-tune intensity',
	volume: 'Fine-tune distance',
	cooldown: 'Cool-down',
	pacing: 'Pacing plan',
	session: 'Change this session'
};

/**
 * What the setup sheet shows: which settings the session offers and where
 * each sits, the change packages, the sheet's title, and the shoe locker in
 * the order it is drawn.
 *
 * It lived in `session-setup-sheet.svelte`, which had grown past seven
 * hundred lines with every editor's markup; the sheet now draws what this
 * returns (agents.md §4, View and view-model).
 */
export function createSetupSheetModel(input: () => SetupSheetInput) {
	const training = $derived(input().training);
	const section = $derived(input().section);

	// The served activity list when the config arrived, ours when it did not.
	const activityChoices = $derived(activities(appConfig.current));

	const settings = $derived(sessionSettings(training));
	const tuneSettings = $derived(settings.filter((s) => !s.replace && !s.inline));
	const replaceSettings = $derived(settings.filter((s) => s.replace));
	const cooldown = $derived(settings.find((s) => s.key === 'cooldown') ?? null);

	const intensityPackage = $derived(training.change_intensity_package ?? null);
	const distancePackage = $derived(training.change_distance_package ?? null);
	const pacingPackage = $derived(training.change_pacing_plan_package ?? null);

	const title = $derived.by(() => {
		// The same name the card's panel carries — backing out of an editor
		// should land somewhere the runner recognises, not on a synonym.
		if (!section) return setupHeading(training);
		// The package carries the coach's own wording, which differs per session:
		// a distance package calls itself "Fine-tune intervals" on an interval
		// session. Prefer it over anything we would hardcode.
		if (section === 'effort' && intensityPackage?.title) return intensityPackage.title;
		if (section === 'volume' && distancePackage?.title) return distancePackage.title;
		return TITLES[section];
	});

	/** The shoe Trenara recommended, pinned to the top of the picker. */
	const recommendedShoeId = $derived(training.suggested_shoe?.id ?? null);

	const orderedShoes = $derived.by(() => {
		const shoes = (input().store.shoes ?? []).filter((s) => !s.retired_at);
		const recommended = shoes.filter((s) => s.id === recommendedShoeId);
		const rest = shoes.filter((s) => s.id !== recommendedShoeId);
		// Nothing in the payload says which shoe suits which session, so the rest
		// keep the order the API sent rather than an order we invented.
		return [...recommended, ...rest];
	});

	return {
		get activityChoices() {
			return activityChoices;
		},
		get tuneSettings() {
			return tuneSettings;
		},
		get replaceSettings() {
			return replaceSettings;
		},
		get cooldown() {
			return cooldown;
		},
		get intensityPackage() {
			return intensityPackage;
		},
		get distancePackage() {
			return distancePackage;
		},
		get pacingPackage() {
			return pacingPackage;
		},
		get title() {
			return title;
		},
		get recommendedShoeId() {
			return recommendedShoeId;
		},
		get orderedShoes() {
			return orderedShoes;
		}
	};
}

export type SetupSheetModel = ReturnType<typeof createSetupSheetModel>;

/** How worn a pair is, as a whole percentage, capped at a full bar. */
export function shoeWearPercent(shoe: Shoe): number {
	return Math.min(Math.round(shoe.lifetime_percentage), 100);
}

/**
 * The terrain editor's staged values.
 *
 * Terrain posts surface, elevation and climb in one call, so all three are
 * staged until Apply rather than committing a half-set condition on the
 * first tap.
 */
export class TerrainDraft {
	#training: () => ScheduledTraining;

	surface = $state<TrainingSurface>('road');
	height = $state<TrainingHeightDifference>('flat');
	/**
	 * Bound to a number input, which Svelte coerces for us — so an emptied field
	 * arrives as null rather than an empty string, and that is a field mid-edit
	 * rather than a mistake.
	 */
	climb = $state<number | null>(0);

	constructor(training: () => ScheduledTraining) {
		this.#training = training;
	}

	/** The ascent to post: an emptied field is none. */
	get metres(): number {
		return this.climb ?? 0;
	}

	// What the entered ascent works out to against this session's distance, and
	// which of the four bands that lands in. Shown, never applied: the runner
	// knows their route, and a session can be flat overall with one steep climb.
	get perKm(): number | null {
		return metresPerKm(this.#training(), this.metres);
	}

	get bandLabel(): string | null {
		const perKm = this.perKm;
		if (perKm == null) return null;
		return HEIGHT_DIFFERENCES.find((h) => h.value === elevationBand(perKm))?.label ?? null;
	}

	/** True when the entered band differs from the elevation picked above it. */
	get bandDiffers(): boolean {
		const perKm = this.perKm;
		return perKm != null && this.bandLabel !== null && elevationBand(perKm) !== this.height;
	}

	get valid(): boolean {
		const climb = this.climb;
		return climb === null || (Number.isFinite(climb) && climb >= 0 && climb <= 30000);
	}

	/**
	 * Seats the session's current condition. Reads can carry a value we do not
	 * know — the API can add one at any time — and a write is required to name a
	 * known elevation. So the staged pair falls back rather than casting an
	 * unrecognised label through and having the post rejected for a field the
	 * runner never touched.
	 */
	seat() {
		const training = this.#training();
		const condition = training.training_condition;
		this.surface = SURFACES.some((s) => s.value === condition?.surface)
			? (condition!.surface as TrainingSurface)
			: 'road';
		this.height = HEIGHT_DIFFERENCES.some((h) => h.value === condition?.height_difference)
			? (condition!.height_difference as TrainingHeightDifference)
			: 'flat';
		this.climb = conditionClimb(training);
	}
}
