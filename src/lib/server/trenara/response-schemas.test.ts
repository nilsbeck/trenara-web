import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MalformedResponseError } from './client';
import { expectGoal, expectSchedule, expectUserStats } from './response-schemas';
import { activityWeek } from '../../../test-utils/activity-week.js';

const docs = readFileSync(join(process.cwd(), 'docs', 'backend-api.md'), 'utf8');

/** The `n`th JSON sample under `## <heading>` in the API reference: real, redacted traffic. */
function captured(heading: string, n = 0): Record<string, unknown> {
	const section = docs.split(/\n(?=## )/).find((s) => s.startsWith(`## ${heading}`))!;
	const blocks = [...section.matchAll(/```jsonc?\n([\s\S]*?)```/g)].map((m) => m[1]);
	return JSON.parse(blocks[n]);
}

/** What the check refused with, or null when it let the value through. */
function refusal(run: () => unknown): string | null {
	try {
		run();
		return null;
	} catch (e) {
		if (e instanceof MalformedResponseError) return e.message;
		throw e;
	}
}

describe('the captures in docs/backend-api.md pass', () => {
	it('GET /api/goal', () => {
		const goal = captured('GET /api/goal');
		expect(expectGoal(goal)).toBe(goal);
	});

	it('GET /api/me/stats', () => {
		const stats = captured('GET /api/me/stats/');
		expect(expectUserStats(stats)).toBe(stats);
	});

	it('GET /api/schedule/week/, and a week holding the captured entry', () => {
		const week = captured('GET /api/schedule/week/?timestamp=');
		expect(expectSchedule(week)).toBe(week);
		// The captured week holds no entries; the fullest captured one is the RPE answer.
		const entry = captured('PUT /api/entries/{id}/rpe', 1);
		expect(refusal(() => expectSchedule({ ...week, entries: [entry] }))).toBeNull();
	});

	it('the mock week every calendar test uses', () => {
		expect(refusal(() => expectSchedule(activityWeek()))).toBeNull();
	});
});

describe('what the app could not read is refused, by endpoint and field', () => {
	it('a goal whose distance arrived as text', () => {
		const goal = { ...captured('GET /api/goal'), distance_value: '15' };
		expect(refusal(() => expectGoal(goal))).toBe(
			'/api/goal answered with distance_value: Invalid input: expected number, received string'
		);
	});

	it('a week whose session lost its id', () => {
		const week = captured('GET /api/schedule/week/?timestamp=');
		const [first, ...rest] = week.trainings as Record<string, unknown>[];
		const { id: _id, ...noId } = first;
		expect(refusal(() => expectSchedule({ ...week, trainings: [noId, ...rest] }))).toMatch(
			/^\/api\/schedule\/week\/ answered with trainings\.0\.id:/
		);
	});

	it('stats whose goal totals are not numbers', () => {
		const stats = captured('GET /api/me/stats/') as {
			graph_stats: { goal: Record<string, unknown> };
		};
		const broken = {
			...stats,
			graph_stats: { ...stats.graph_stats, goal: { ...stats.graph_stats.goal, todo_value: null } }
		};
		expect(refusal(() => expectUserStats(broken))).toMatch(/graph_stats\.goal\.todo_value/);
	});

	it('a bare null, where an object was expected', () => {
		expect(refusal(() => expectGoal(null))).toMatch(/^\/api\/goal answered with \(root\)/);
	});
});

describe('what the schemas leave alone', () => {
	it('a field Trenara adds', () => {
		const goal = { ...captured('GET /api/goal'), brand_new_field: { anything: true } };
		expect(expectGoal(goal)).toBe(goal);
	});

	it('a week with no lists at all, which reads as an empty week', () => {
		expect(refusal(() => expectSchedule({ id: 1 }))).toBeNull();
	});

	it('stats with no predictions yet', () => {
		expect(refusal(() => expectUserStats({ best_times: null, graph_stats: null }))).toBeNull();
	});
});
