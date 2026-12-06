import { describe, it, expect, vi, beforeEach } from 'vitest';
import { load as rawLoad } from './+page.server';
import type { ChartDataPoint } from '#lib/stores/prediction-chart.svelte.js';

/** `PageServerLoad` admits `void`; this load never returns it. */
async function load(...args: Parameters<typeof rawLoad>) {
	const data = await rawLoad(...args);
	if (!data) throw new Error('load returned void');
	return data;
}

const mockGetGoal = vi.fn();
const mockGetUserStats = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	trainingApi: { getGoal: (...args: unknown[]) => mockGetGoal(...args) },
	userApi: { getUserStats: (...args: unknown[]) => mockGetUserStats(...args) }
}));

const mockKeepHistory = vi.fn();
const mockReadRaceResult = vi.fn();
vi.mock('#lib/server/history/record.js', () => ({
	keepHistory: (...args: unknown[]) => mockKeepHistory(...args),
	readRaceResult: (...args: unknown[]) => mockReadRaceResult(...args)
}));

const mockAfterResponse = vi.fn();
vi.mock('#lib/server/after-response.js', () => ({
	afterResponse: (...args: unknown[]) => mockAfterResponse(...args)
}));

const mockGetUserPredictionHistory = vi.fn();
vi.mock('#lib/server/db/prediction-history.js', () => ({
	predictionHistoryDAO: {
		getUserPredictionHistory: (...args: unknown[]) => mockGetUserPredictionHistory(...args)
	}
}));

const mockListLive = vi.fn();
vi.mock('#lib/server/db/goal-share.js', () => ({
	goalShareDAO: { listLive: (...args: unknown[]) => mockListLive(...args) }
}));

function makeEvent() {
	return {
		cookies: { get: () => undefined },
		locals: { user: { id: 42, email: '' } }
	} as unknown as Parameters<typeof rawLoad>[0];
}

describe('goal load', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetGoal.mockResolvedValue({ id: 7, start_date: '2026-01-06' });
		mockGetUserStats.mockResolvedValue({
			best_times: { time_for_goal: '3:35:00', pace_for_goal: '5:06 min/km' }
		});
		mockGetUserPredictionHistory.mockResolvedValue([]);
		mockListLive.mockResolvedValue([{ goal_id: 7, token: 't'.repeat(43), title: 'Race day' }]);
		mockReadRaceResult.mockResolvedValue(null);
	});

	it('hands the card the race result, read for the goal it has', async () => {
		const result = { time: '3:27:44', pace: '04:54 min/km', distance: '42.38km' };
		mockReadRaceResult.mockResolvedValue(result);
		const data = await load(makeEvent());
		expect(await data.raceResult).toEqual(result);
		expect(mockReadRaceResult.mock.calls[0][1]).toMatchObject({ id: 7 });
	});

	it('reads no result without a goal, and fails soft when the read does', async () => {
		mockGetGoal.mockRejectedValue(Object.assign(new Error('No result found'), { status: 404 }));
		expect(await (await load(makeEvent())).raceResult).toBeNull();
		expect(mockReadRaceResult).not.toHaveBeenCalled();

		mockGetGoal.mockResolvedValue({ id: 7, start_date: '2026-01-06' });
		mockReadRaceResult.mockRejectedValue(new Error('down'));
		expect(await (await load(makeEvent())).raceResult).toBeNull();
	});

	it('settles the chart and share without waiting for the history write', async () => {
		// A write that never finishes: the chart used to wait for it.
		const pending = new Promise<void>(() => {});
		mockKeepHistory.mockReturnValue(pending);

		const data = await load(makeEvent());

		const [history, share] = await Promise.all([data.history, data.share]);
		expect(history.records.map((p: ChartDataPoint) => p.formattedTime)).toEqual(['3:35:00']);
		expect(share).toEqual({ token: 't'.repeat(43), title: 'Race day' });
		expect(mockAfterResponse).toHaveBeenCalledWith(pending);
	});
});
