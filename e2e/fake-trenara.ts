/**
 * Trenara and Supabase, faked, for the end-to-end suite (`e2e/`).
 *
 * Trenara's answers are the captures in `docs/backend-api.md` — the contract
 * this app is written against — so the built app is driven with what the
 * real API was seen to send, not with what a mock hoped it would. The week
 * is the hand-built mock week in `src/test-utils/activity-week.ts` (one day
 * of every case the calendar draws), moved onto the week being asked for, so
 * "today" is today wherever the suite runs. Supabase answers every read with
 * no rows and every write with success: the history features fail soft, and
 * this suite is about the page working, not about them.
 *
 * Run by `e2e/global-setup.ts`; `bun e2e/fake-trenara.ts` serves it by hand.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { activityWeek } from '../src/test-utils/activity-week.js';

import { FAKE_PORT } from './ports';

const docs = readFileSync(join(import.meta.dirname, '..', 'docs', 'backend-api.md'), 'utf8');

/** The `n`th JSON sample under the heading `## <heading>` in the API reference. */
function captured(heading: string, n = 0): unknown {
	const section = docs.split(/\n(?=## )/).find((s) => s.startsWith(`## ${heading}`));
	if (!section) throw new Error(`no section "${heading}" in docs/backend-api.md`);
	const blocks = [...section.matchAll(/```jsonc?\n([\s\S]*?)```/g)].map((m) => m[1]);
	if (!blocks[n]) throw new Error(`no sample ${n} under "${heading}"`);
	return JSON.parse(blocks[n]);
}

const DAY_MS = 86_400_000;
const MOCK_MONDAY = new Date(2026, 7, 24);

function mondayOf(date: Date): Date {
	const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
	monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
	return monday;
}

function dayString(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Every `YYYY-MM-DD` in `value`, moved by `days`; the rest left as it is. */
function shiftDates<T>(value: T, days: number): T {
	return JSON.parse(
		JSON.stringify(value).replace(/\d{4}-\d{2}-\d{2}/g, (day) => {
			const [y, m, d] = day.split('-').map(Number);
			return dayString(new Date(y, m - 1, d + days));
		})
	);
}

/** Entries the suite has rated, by id, so a reload sees the rating as Trenara would. */
const rated = new Map<number, number>();

/** The mock week on the current week; an empty week anywhere else. */
function week(timestamp: number) {
	const requested = mondayOf(new Date(timestamp * 1000));
	const thisWeek = mondayOf(new Date());
	const base = activityWeek();
	if (requested.getTime() !== thisWeek.getTime()) {
		return {
			...base,
			start_day_long: dayString(requested),
			trainings: [],
			strength_trainings: [],
			entries: []
		};
	}
	const days = Math.round((requested.getTime() - MOCK_MONDAY.getTime()) / DAY_MS);
	const moved = shiftDates(base, days);
	// The Monday run asks to be rated, as an unrated session does upstream.
	for (const entry of moved.entries) {
		if (entry.id === 101) entry.ask_feedback = !rated.has(101);
		if (rated.has(entry.id)) entry.rpe = rated.get(entry.id)!;
		if (entry.id === 101 && !rated.has(101)) entry.rpe = null;
	}
	return moved;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
	return Response.json(body, { status, headers });
}

async function trenara(request: Request, url: URL): Promise<Response> {
	const path = url.pathname;
	const method = request.method;

	if (path === '/oauth/token' && method === 'POST') {
		const form = new URLSearchParams(await request.text());
		if (form.get('grant_type') === 'password' && form.get('password') !== 'correct horse') {
			return json({ error: 'invalid_grant', message: 'The user credentials were incorrect.' }, 400);
		}
		return json(captured('POST /oauth/token'));
	}

	if (!request.headers.get('authorization')?.startsWith('Bearer ')) {
		return json({ message: 'Unauthenticated.' }, 401);
	}

	if (path === '/api/me' && method === 'GET') return json(captured('GET /api/me'));
	if (path === '/api/me/stats' && method === 'GET') return json(captured('GET /api/me/stats/'));
	if (path === '/api/goal') return json(captured('GET /api/goal'));
	if (path === '/api/config/app') return json(captured('GET /api/config/app'));
	if (path === '/api/schedule/week/') return json(week(Number(url.searchParams.get('timestamp'))));
	if (path === '/api/news/') return json({ current_page: 1, data: [], last_page: 1, total: 0 });
	if (path === '/api/threads/') return json([]);
	if (path === '/api/me/shoes') return json([]);

	const rpe = /^\/api\/entries\/(\d+)\/rpe$/.exec(path);
	if (rpe && method === 'PUT') {
		const id = Number(rpe[1]);
		const { rpe: value } = (await request.json()) as { rpe: number };
		rated.set(id, value);
		const entry = week(Math.floor(Date.now() / 1000)).entries.find((e) => e.id === id);
		if (!entry) return json({ message: 'No result found' }, 404);
		return json({ ...entry, rpe: value, ask_feedback: false });
	}

	return json({ message: 'No result found' }, 404);
}

/** PostgREST, as far as the DAOs ask of it: nothing stored, every write accepted. */
function supabase(request: Request): Response {
	const single = request.headers.get('accept')?.includes('vnd.pgrst.object');
	if (request.method === 'GET' || request.method === 'HEAD') {
		return single
			? json(
					{ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
					406
				)
			: json([], 200, { 'content-range': '*/0' });
	}
	return single ? json({}, 201) : json([], 201);
}

async function handle(request: Request): Promise<Response> {
	const url = new URL(request.url);
	if (url.pathname === '/__reset') {
		rated.clear();
		return new Response(null, { status: 204 });
	}
	if (url.pathname.startsWith('/rest/v1/')) return supabase(request);
	return trenara(request, url);
}

/** `node:http` rather than `Bun.serve`, so it runs, and type-checks, under either. */
export function serveFakeTrenara(port = FAKE_PORT) {
	const server = createServer(async (req, res) => {
		const chunks: Buffer[] = [];
		for await (const chunk of req) chunks.push(chunk as Buffer);
		const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
		const response = await handle(
			new Request(`http://127.0.0.1:${port}${req.url}`, {
				method: req.method,
				headers: req.headers as Record<string, string>,
				body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body
			})
		);
		res.writeHead(response.status, Object.fromEntries(response.headers));
		res.end(Buffer.from(await response.arrayBuffer()));
	});
	server.listen(port, '127.0.0.1');
	return server;
}

if (import.meta.main) {
	serveFakeTrenara();
	console.log(`fake Trenara on http://127.0.0.1:${FAKE_PORT}`);
}
