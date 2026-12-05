import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HttpError } from '#lib/server/trenara/client.js';
import { apiEvent, cookies, refusal } from '../../../test-utils/endpoint.js';
import { load } from './+page.server';

const mockGetNews = vi.fn();
vi.mock('#lib/server/trenara/index.js', () => ({
	newsApi: { getNews: (...a: unknown[]) => mockGetNews(...a) }
}));
const mockGetMark = vi.fn();
const mockAdvance = vi.fn();
vi.mock('#lib/server/db/news-read-state.js', () => ({
	newsReadStateDAO: {
		getMark: (...a: unknown[]) => mockGetMark(...a),
		advanceMark: (...a: unknown[]) => mockAdvance(...a)
	}
}));

beforeEach(() => {
	vi.clearAllMocks();
	mockGetNews.mockResolvedValue({ data: [{ id: 3 }] });
	mockGetMark.mockResolvedValue({ id: 2, createdAt: 1_780_000_000 });
});

describe('/news load', () => {
	it('reads the first page and the runner’s mark together', async () => {
		expect(await load(apiEvent())).toEqual({
			news: { data: [{ id: 3 }] },
			mark: { id: 2, createdAt: 1_780_000_000 }
		});
		expect(mockGetNews).toHaveBeenCalledWith(cookies, 1);
		expect(mockGetMark).toHaveBeenCalledWith(42);
	});

	it('does not mark anything read: the feed does that once it has rendered', async () => {
		await load(apiEvent());
		expect(mockAdvance).not.toHaveBeenCalled();
	});

	it('passes Trenara’s refusal through with its status', async () => {
		mockGetNews.mockRejectedValue(new HttpError('Unavailable', 503, {}));
		expect((await refusal(load(apiEvent()))).status).toBe(503);
	});
});
