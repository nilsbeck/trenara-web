import { z } from 'zod';
import {
	TRAINING_SURFACES,
	TRAINING_HEIGHT_DIFFERENCES,
	PACING_PLANS
} from '#lib/server/trenara/types.js';

export const changeDateSchema = z.object({
	entryId: z.number().int().positive(),
	// The client sends `YYYY-MM-DDT00:00:00.000Z`, 24 characters; the ceiling
	// only stops an arbitrary string being forwarded upstream.
	newDate: z.string().max(32),
	includeFuture: z.boolean().default(false),
	action: z.enum(['test', 'save']).default('save')
});

// ── Session setup ──────────────────────────────────────────────────
//
// Every mutation below is gated server-side by a `can_*` flag on the
// training detail. These schemas only check the shape; whether the change
// is allowed at all is Trenara's call, and its rejection is passed through.

/**
 * Terrain for one training. Surface and elevation post together in a single
 * call, so they validate together.
 *
 * `heightValue` is the numeric elevation the API also accepts alongside the
 * preset. Nothing sends it yet — see the design notes — so it defaults to 0.
 */
export const trainingConditionSchema = z.object({
	surface: z.enum(TRAINING_SURFACES),
	heightDifference: z.enum(TRAINING_HEIGHT_DIFFERENCES),
	// Metres of climb. Capped well above any real session — the point is to stop
	// a mistyped 99999999 reaching Trenara, not to judge anyone's route.
	heightValue: z.number().nonnegative().finite().max(30000).default(0),
	heightUnit: z.string().min(1).max(8).default('m')
});

/**
 * A step from `change_intensity_package` / `change_distance_package`.
 *
 * Both are percentage deltas, not absolute values, and the coach caps the
 * range per training. The bound here is a sanity check only: the authoritative
 * list of steps is the one the server sent with the training.
 */
const changeStepValue = z.number().int().min(-100).max(100);

export const setIntensitySchema = z.object({ intensityValue: changeStepValue });
export const setDistanceSchema = z.object({ distanceValue: changeStepValue });

export const setShoeSchema = z.object({ shoeId: z.number().int().positive() });

/**
 * Whether the training should keep its cool-down.
 *
 * An explicit target rather than a toggle: two taps racing each other would
 * otherwise land on whichever order the server happened to process.
 */
export const setCooldownSchema = z.object({ hasCooldown: z.boolean() });

/**
 * `cross_type` is a plain string on purpose. CROSS_TYPES lists only the values
 * we have observed and the real list is longer — the app offers seven — so
 * refusing an unseen value would break a feature the backend already supports.
 *
 * `null` means "back to a run", which the app offers from the same picker.
 */
export const crossTrainSchema = z.object({
	crossType: z.string().min(1).max(64).nullable()
});

/**
 * A calendar day as the runner sees it, `YYYY-MM-DD`. Not an instant: the
 * server has no time zone for the runner, so the day travels as the day.
 */
const localDay = z
	.string()
	.max(10)
	.regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a day as YYYY-MM-DD');

/**
 * The day `GET /api/v1/nutrition` asks advice for. It used to be forwarded to
 * Trenara as whatever string arrived, unbounded — the one client value that
 * reached the upstream without a schema.
 */
export const nutritionDaySchema = localDay;

/** The day `GET /api/v1/training/new` lists what could be added on. */
export const newTrainingDaySchema = z.object({ date: localDay });

/**
 * Add a session on `date`. `candidateId` is a candidate's id from the GET —
 * a plan template id, not a scheduled training id.
 */
export const addNewTrainingSchema = z.object({
	date: localDay,
	candidateId: z.number().int().positive()
});

/** A candidate id from `GET .../exchange` — a different id space to the training. */
export const exchangeTrainingSchema = z.object({ candidateId: z.number().int().positive() });

/**
 * A `change_pacing_plan_package` option's `value`. Unlike `crossTrainSchema`
 * this enumerates the known values rather than accepting any string: the
 * package that would carry an unseen third strategy is the only source of
 * truth for what to send, and it is captured on one session only (the goal
 * race), so there is nothing to lose by being strict here.
 */
export const setPacingPlanSchema = z.object({
	pacingPlan: z.enum(PACING_PLANS).nullable()
});

/**
 * A training to delete, and which of Trenara's two kinds it is: `entry` is a
 * session already run and filed, `scheduled` one still ahead in the plan. They
 * are deleted through different endpoints, so the kind is not a guess the
 * server can make from the id.
 */
export const deleteTrainingSchema = z.object({
	trainingId: z.number().int().positive(),
	type: z.enum(['entry', 'scheduled']).default('entry')
});
