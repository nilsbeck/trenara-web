import { describe, it, expect, vi } from 'vitest';
import { createErrorReporter, describeThrown, MAX_REPORTS_PER_PAGE } from './client-error';

type Send = (url: string, body: Blob) => boolean;

async function bodies(send: { mock: { calls: Parameters<Send>[] } }) {
	return Promise.all(send.mock.calls.map(async ([, blob]) => JSON.parse(await blob.text())));
}

describe('describeThrown', () => {
	it('reads an Error, a string and anything else', () => {
		const e = new TypeError('x is undefined');
		expect(describeThrown(e)).toEqual({ message: 'x is undefined', stack: e.stack });
		expect(describeThrown('plain')).toEqual({ message: 'plain', stack: null });
		expect(describeThrown({ code: 7 })).toEqual({ message: '{"code":7}', stack: null });
		const circular: Record<string, unknown> = {};
		circular.self = circular;
		expect(describeThrown(circular).message).toBe('[object Object]');
	});
});

describe('createErrorReporter', () => {
	it('posts the report as JSON to the endpoint, with the route id and build', async () => {
		const send = vi.fn<Send>(() => true);
		const report = createErrorReporter({ send, version: 'build-1' });

		expect(report('error', new Error('boom'), '/(app)/dashboard')).toBe(true);

		expect(send.mock.calls[0][0]).toBe('/api/v1/client-error');
		expect(send.mock.calls[0][1].type).toBe('application/json');
		expect(await bodies(send)).toEqual([
			expect.objectContaining({
				source: 'error',
				message: 'boom',
				route: '/(app)/dashboard',
				version: 'build-1'
			})
		]);
	});

	it('reports one failure once, however many listeners catch it', () => {
		const send = vi.fn<Send>(() => true);
		const report = createErrorReporter({ send, version: null });
		const e = new Error('boom');
		report('handleError', e, '/');
		report('error', e, '/');
		expect(send).toHaveBeenCalledTimes(1);
	});

	it(`stops after ${MAX_REPORTS_PER_PAGE} reports, so a render loop is not a request loop`, () => {
		const send = vi.fn<Send>(() => true);
		const report = createErrorReporter({ send, version: null });
		for (let i = 0; i < 20; i++) report('error', new Error(`boom ${i}`), '/');
		expect(send).toHaveBeenCalledTimes(MAX_REPORTS_PER_PAGE);
	});

	it('cuts a long message and stack to what the endpoint accepts', async () => {
		const send = vi.fn<Send>(() => true);
		const report = createErrorReporter({ send, version: null });
		const e = new Error('m'.repeat(900));
		e.stack = 's'.repeat(9000);
		report('error', e, null);
		const [body] = await bodies(send);
		expect(body.message).toHaveLength(500);
		expect(body.stack).toHaveLength(4000);
	});

	it('never throws into the page, even when sending does', () => {
		const report = createErrorReporter({
			send: () => {
				throw new Error('no beacon');
			},
			version: null
		});
		expect(report('error', new Error('boom'), '/')).toBe(false);
	});
});
