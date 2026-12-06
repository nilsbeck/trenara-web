import { supabase } from './client';
import { storageFailed } from './errors';
import type { Database } from './schema';

export interface GoalHistoryRecord {
	id: number;
	user_id: number;
	goal_name: string;
	distance: string;
	goal_time: string;
	goal_pace: string;
	final_predicted_time: string | null;
	final_predicted_pace: string | null;
	start_date: string;
	end_date: string;
	archived_at: string;
	/** What was actually run on race day; null until the activity has synced. */
	result_time: string | null;
	result_pace: string | null;
	result_distance: string | null;
}

/**
 * What one archive write says about the goal.
 *
 * The optional fields are left out of the write when `undefined`, so the row
 * keeps whatever it already holds: an upsert only sets the columns it is
 * given. That is what lets the race result be written once and then not be
 * wiped by the next visit, and the last prediction before the race be kept
 * once Trenara has started predicting from the race itself. `null` is a
 * value and is written.
 */
interface ArchiveGoalData {
	goal_name: string;
	distance: string;
	goal_time: string;
	goal_pace: string;
	final_predicted_time?: string | null;
	final_predicted_pace?: string | null;
	start_date: string;
	end_date: string;
	result_time?: string;
	result_pace?: string | null;
	result_distance?: string | null;
}

/** `{ [key]: value }`, or nothing at all when the value was not given. */
function given<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
	return value === undefined ? {} : ({ [key]: value } as { [P in K]: V });
}

export class GoalHistoryDAO {
	private static instance: GoalHistoryDAO;

	private constructor() {}

	static getInstance(): GoalHistoryDAO {
		if (!GoalHistoryDAO.instance) {
			GoalHistoryDAO.instance = new GoalHistoryDAO();
		}
		return GoalHistoryDAO.instance;
	}

	/**
	 * Everything the runner has archived, newest first.
	 *
	 * This is the whole of the goal history page, so a failure has to be a
	 * failure: returning `[]` told them they had never archived a goal, which
	 * for a page whose entire purpose is remembering is the worst thing it
	 * could say. An empty array now means empty.
	 */
	async getGoalHistory(userId: number): Promise<GoalHistoryRecord[]> {
		const { data, error } = await supabase
			.from('goal_history')
			.select('*')
			.eq('user_id', userId)
			.order('end_date', { ascending: false });

		if (error) storageFailed('goal history read', error);

		return (data ?? []) as GoalHistoryRecord[];
	}

	async archiveGoal(
		userId: number,
		goalData: ArchiveGoalData
	): Promise<{ stored: boolean; record?: GoalHistoryRecord }> {
		const row: Database['public']['Tables']['goal_history']['Insert'] = {
			user_id: userId,
			goal_name: goalData.goal_name,
			distance: goalData.distance,
			goal_time: goalData.goal_time,
			goal_pace: goalData.goal_pace,
			start_date: goalData.start_date,
			end_date: goalData.end_date,
			...given('final_predicted_time', goalData.final_predicted_time),
			...given('final_predicted_pace', goalData.final_predicted_pace),
			...given('result_time', goalData.result_time),
			...given('result_pace', goalData.result_pace),
			...given('result_distance', goalData.result_distance)
		};

		const { data, error } = await supabase
			.from('goal_history')
			.upsert(row, { onConflict: 'user_id,goal_name,end_date' })
			.select()
			.single();

		// `stored: false` was the only thing a failed write said, and it was
		// indistinguishable from a write that had nothing to do — so a goal the
		// runner believed was kept could be gone without a word anywhere.
		if (error) storageFailed('goal archive', error);

		return { stored: true, record: data as GoalHistoryRecord };
	}
}

export const goalHistoryDAO = GoalHistoryDAO.getInstance();
