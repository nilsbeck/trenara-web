import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/svelte';
import { tick } from 'svelte';
import DistanceChart from './distance-chart.svelte';
import type { DistanceSeries } from '#lib/utils/distance-graph.js';

const WIDTH = 500;
const PAD_LEFT = 34;
const PAD_RIGHT = 16;

// jsdom lays nothing out; the chart reads its width through `bind:clientWidth`,
// which Svelte implements with a ResizeObserver jsdom does not have.
beforeAll(() => {
	globalThis.ResizeObserver ??= class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
	Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
		configurable: true,
		get: () => WIDTH
	});
});
afterEach(() => cleanup());

const week: DistanceSeries = {
	points: [
		{ label: 'Mon', fullLabel: 'Monday', doneKm: 10, todoKm: 10, isCurrent: false },
		{ label: 'Tue', fullLabel: 'Tuesday', doneKm: 0, todoKm: 8, isCurrent: false },
		{ label: 'Wed', fullLabel: 'Wednesday', doneKm: 12.5, todoKm: 12, isCurrent: true }
	],
	totalDoneKm: 22.5,
	totalTodoKm: 30,
	axisLabel: 'Day of week',
	unit: 'km'
};

function mount(series: DistanceSeries = week, emptyMessage?: string) {
	const { container } = render(DistanceChart, { props: { series, emptyMessage } });
	return { container, slider: container.querySelector('[role="slider"]') as HTMLElement | null };
}

async function pointAt(slider: HTMLElement, fraction: number, pointerType = 'mouse') {
	const svg = slider.querySelector('svg') as SVGSVGElement;
	svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: WIDTH, height: 200 }) as DOMRect;
	const event = new MouseEvent('pointermove', {
		bubbles: true,
		clientX: PAD_LEFT + (WIDTH - PAD_LEFT - PAD_RIGHT) * fraction
	});
	Object.defineProperty(event, 'pointerType', { value: pointerType });
	slider.dispatchEvent(event);
	await tick();
}

describe('distance chart', () => {
	it('says there is nothing yet, with no chart to tab into', () => {
		const { container, slider } = mount(
			{ ...week, points: [], totalDoneKm: 0, totalTodoKm: 0 },
			'No runs this week'
		);
		expect(container.textContent).toContain('No runs this week');
		expect(slider).toBeNull();
	});

	it('draws the period’s totals under the chart', () => {
		const { container } = mount();
		expect(container.textContent).toContain('22.5 km');
		expect(container.textContent).toContain('of 30 km');
	});

	it('reads out the column under the pointer', async () => {
		const { container, slider } = mount();
		await pointAt(slider!, 0.5);
		expect(container.textContent).toContain('Tuesday');
		expect(container.textContent).toContain('Done 0 km');
		expect(container.textContent).toContain('To do 8 km');
	});

	it('is a slider a keyboard can walk, saying each column aloud', async () => {
		const { slider } = mount();
		expect(slider!.tabIndex).toBe(0);
		expect(slider!.getAttribute('aria-label')).toBe(
			'Distance done against distance planned, by day of week'
		);
		slider!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
		await tick();
		expect(slider!.getAttribute('aria-valuetext')).toBe('Wednesday: done 12.5 km, to do 12 km');
		expect(slider!.getAttribute('aria-valuenow')).toBe('2');
	});

	it('leaves the tooltip up when a finger lifts, and clears it when focus goes', async () => {
		const { container, slider } = mount();
		await pointAt(slider!, 0, 'touch');
		const leave = new MouseEvent('pointerleave');
		Object.defineProperty(leave, 'pointerType', { value: 'touch' });
		slider!.dispatchEvent(leave);
		await tick();
		expect(container.textContent).toContain('Monday');

		slider!.dispatchEvent(new FocusEvent('blur'));
		await tick();
		expect(container.textContent).not.toContain('Monday');
	});
});
