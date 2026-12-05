import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockRefreshAll = vi.fn();
vi.mock('$app/navigation', () => ({ refreshAll: () => mockRefreshAll() }));

const { GoalShareStore } = await import('./goal-share.svelte');

const mockFetch = vi.fn();

beforeEach(() => {
	mockFetch.mockReset();
	mockRefreshAll.mockReset().mockResolvedValue(undefined);
	vi.stubGlobal('fetch', mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('GoalShareStore', () => {
	it('starts on the existing title, or the goal’s name for a first link', () => {
		const sharing = new GoalShareStore();
		sharing.start(null, 'Berlin Marathon');
		expect(sharing.title).toBe('Berlin Marathon');
		sharing.start('Road to Berlin', 'Berlin Marathon');
		expect(sharing.title).toBe('Road to Berlin');
	});

	it.each([
		['create', 'POST'],
		['rotate', 'PUT']
	] as const)(
		'%s sends the title by %s and reloads the share from the load',
		async (action, method) => {
			mockFetch.mockResolvedValue(new Response('{}', { status: 200 }));
			const sharing = new GoalShareStore();
			sharing.start(null, 'Berlin');

			expect(await sharing.run(action)).toBe(true);

			const [url, init] = mockFetch.mock.calls[0];
			expect(url).toBe('/api/v1/goal-share');
			expect(init.method).toBe(method);
			expect(JSON.parse(init.body)).toEqual({ title: 'Berlin' });
			expect(mockRefreshAll).toHaveBeenCalledOnce();
			expect(sharing.pending).toBeNull();
		}
	);

	it('revokes with no body', async () => {
		mockFetch.mockResolvedValue(new Response(null, { status: 204 }));
		const sharing = new GoalShareStore();
		await sharing.run('revoke');
		expect(mockFetch.mock.calls[0][1]).toEqual({ method: 'DELETE' });
	});

	it('marks which action is waiting while it is', async () => {
		let answer!: (r: Response) => void;
		mockFetch.mockReturnValue(new Promise((r) => (answer = r)));
		const sharing = new GoalShareStore();
		const running = sharing.run('rotate');
		expect(sharing.pending).toBe('rotate');
		answer(new Response('{}', { status: 200 }));
		await running;
		expect(sharing.pending).toBeNull();
	});

	it('says why a refusal failed, and reloads nothing', async () => {
		mockFetch.mockResolvedValue(
			new Response(JSON.stringify({ message: 'Storage is unavailable', storage: true }), {
				status: 503,
				headers: { 'content-type': 'application/json' }
			})
		);
		const sharing = new GoalShareStore();
		expect(await sharing.run('create')).toBe(false);
		expect(sharing.error).toBeTruthy();
		expect(mockRefreshAll).not.toHaveBeenCalled();
	});
});
