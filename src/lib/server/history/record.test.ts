import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Cookies } from '@sveltejs/kit';

const mockGetGoal = vi.fn();
const mockGetUserStats = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	trainingApi: { getGoal: (...a: unknown[]) => mockGetGoal(...a) },
	userApi: { getUserStats: (...a: unknown[]) => mockGetUserStats(...a) }
}));
const mockStoreIfChanged = vi.fn();
vi.mock('#lib/server/db/prediction-history.js', () => ({
	predictionHistoryDAO: { storeIfChanged: (...a: unknown[]) => mockStoreIfChanged(...a) }
}));
const mockArchiveGoal = vi.fn();
vi.mock('#lib/server/db/goal-history.js', () => ({
	goalHistoryDAO: { archiveGoal: (...a: unknown[]) => mockArchiveGoal(...a) }
}));
const mockRefreshSnapshot = vi.fn();
const mockRevokeStale = vi.fn();
vi.mock('#lib/server/share/refresh.js', () => ({
	refreshShareSnapshot: (...a: unknown[]) => mockRefreshSnapshot(...a),
	revokeStaleShares: (...a: unknown[]) => mockRevokeStale(...a)
}));

const { recordCurrentPrediction, archiveCurrentGoal, keepHistory } = await import('./record');

const cookies = {} as Cookies;

const stats = {
	best_times: {
		time_for_goal: '3:28:10',
		pace_for_goal: '4:56 min/km',
		time_for_10: '44:30',
		pace_for_10: '4:27 min/km',
		time_for_5: '21:20',
		time_for_half_marathon: '1:38:00',
		time_for_marathon: '3:28:10'
	}
};

const goal = {
	id: 7,
	name: 'Berlin Marathon',
	distance: '42.195 km',
	time: '3:30:00',
	pace: '4:58 min/km',
	start_date: '2026-01-06',
	end_date: '2026-09-27'
};

beforeEach(() => {
	vi.clearAllMocks();
	mockGetGoal.mockResolvedValue(goal);
	mockGetUserStats.mockResolvedValue(stats);
	mockStoreIfChanged.mockResolvedValue({ stored: true });
	mockArchiveGoal.mockResolvedValue({ stored: true });
	mockRefreshSnapshot.mockResolvedValue({ written: false });
	mockRevokeStale.mockResolvedValue(undefined);
});

describe('recordCurrentPrediction', () => {
	it('stores what Trenara reports, paces without their unit', async () => {
		expect(await recordCurrentPrediction(cookies, 42)).toEqual({ stored: true });
		expect(mockStoreIfChanged).toHaveBeenCalledWith(
			42,
			'3:28:10',
			'4:56',
			{ time: '44:30', pace: '4:27' },
			{ time5k: '21:20', timeHalf: '1:38:00', timeMarathon: '3:28:10' }
		);
	});

	it('stores no 10K reading when half of one is missing', async () => {
		mockGetUserStats.mockResolvedValue({
			best_times: { ...stats.best_times, pace_for_10: '' }
		});
		await recordCurrentPrediction(cookies, 42);
		expect(mockStoreIfChanged.mock.calls[0][3]).toBeNull();
	});

	it.each([
		['no stats', null],
		['no goal time', { best_times: { ...stats.best_times, time_for_goal: '' } }],
		['no goal pace', { best_times: { ...stats.best_times, pace_for_goal: ' min/km' } }]
	])('writes nothing with %s', async (_, value) => {
		mockGetUserStats.mockResolvedValue(value);
		expect(await recordCurrentPrediction(cookies, 42)).toEqual({ stored: false });
		expect(mockStoreIfChanged).not.toHaveBeenCalled();
	});

	it('reports the DAO’s answer, not its own guess', async () => {
		mockStoreIfChanged.mockResolvedValue({ stored: false });
		expect(await recordCurrentPrediction(cookies, 42)).toEqual({ stored: false });
	});
});

describe('archiveCurrentGoal', () => {
	it('archives the current goal with today’s prediction beside it', async () => {
		expect(await archiveCurrentGoal(cookies, 42)).toEqual({ stored: true });
		expect(mockArchiveGoal).toHaveBeenCalledWith(42, {
			goal_name: 'Berlin Marathon',
			distance: '42.195 km',
			goal_time: '3:30:00',
			goal_pace: '4:58',
			final_predicted_time: '3:28:10',
			final_predicted_pace: '4:56',
			start_date: '2026-01-06',
			end_date: '2026-09-27'
		});
	});

	it('still archives the goal when the stats fail, with no prediction', async () => {
		mockGetUserStats.mockRejectedValue(new Error('down'));
		await archiveCurrentGoal(cookies, 42);
		expect(mockArchiveGoal.mock.calls[0][1]).toMatchObject({
			final_predicted_time: null,
			final_predicted_pace: null
		});
	});

	it.each(['name', 'start_date', 'end_date', 'time', 'pace'] as const)(
		'writes nothing for a goal with no %s',
		async (field) => {
			mockGetGoal.mockResolvedValue({ ...goal, [field]: '' });
			expect(await archiveCurrentGoal(cookies, 42)).toEqual({ stored: false });
			expect(mockArchiveGoal).not.toHaveBeenCalled();
		}
	);

	it('lets a refused goal read through, for the endpoint to answer with its status', async () => {
		mockGetGoal.mockRejectedValue(new Error('No result found'));
		await expect(archiveCurrentGoal(cookies, 42)).rejects.toThrow('No result found');
	});
});

describe('keepHistory', () => {
	let logged: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		logged = vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => logged.mockRestore());

	it('runs all four writes, handing the share the same goal and stats', async () => {
		await keepHistory(cookies, 42);
		expect(mockStoreIfChanged).toHaveBeenCalled();
		expect(mockArchiveGoal).toHaveBeenCalled();
		expect(mockRefreshSnapshot).toHaveBeenCalledWith(42, goal, stats);
		expect(mockRevokeStale).toHaveBeenCalledWith(42, goal);
		expect(logged).not.toHaveBeenCalled();
	});

	it('never rejects, and logs each failure by name and runner id', async () => {
		mockStoreIfChanged.mockRejectedValue(new Error('schema mismatch'));
		mockRevokeStale.mockRejectedValue(new Error('dead connection'));

		await expect(keepHistory(cookies, 42)).resolves.toBeUndefined();
		expect(mockArchiveGoal).toHaveBeenCalled();
		const lines = logged.mock.calls.map((c: unknown[]) => String(c[0]));
		expect(lines).toEqual([
			'[keepHistory] record prediction failed for user 42:',
			'[keepHistory] revoke stale shares failed for user 42:'
		]);
	});

	it('still reconciles shares when Trenara has no goal at all', async () => {
		mockGetGoal.mockRejectedValue(new Error('No result found'));
		await keepHistory(cookies, 42);
		expect(mockRevokeStale).toHaveBeenCalledWith(42, null);
		expect(mockRefreshSnapshot).toHaveBeenCalledWith(42, null, stats);
	});
});
