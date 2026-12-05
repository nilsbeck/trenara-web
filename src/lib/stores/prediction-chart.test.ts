import { describe, expect, it } from 'vitest';
import {
	createPredictionChartModel,
	PAD,
	type ChartDataPoint,
	type PredictionChartInput
} from './prediction-chart.svelte';

const KM = 10;

function reading(date: string, seconds: number): ChartDataPoint {
	return {
		date,
		predictedTime: seconds,
		predictedPace: seconds / KM,
		formattedTime: `${seconds}s`,
		formattedPace: `${seconds / KM}s/km`
	};
}

const WIDTH = 500;
const PLOT = WIDTH - PAD.left - PAD.right;

function chart(input: Partial<PredictionChartInput> = {}) {
	return createPredictionChartModel(() => ({
		data: [reading('2026-08-01', 3000), reading('2026-08-11', 2900), reading('2026-08-21', 2950)],
		domainEnd: null,
		projections: [],
		reference: null,
		load: [],
		width: WIDTH,
		...input
	}));
}

describe('createPredictionChartModel', () => {
	it('places readings by date across the plot', () => {
		const c = chart();
		expect(c.cw).toBe(PLOT);
		expect(c.xPos(0)).toBe(0);
		expect(c.xPos(1)).toBeCloseTo(PLOT / 2);
		expect(c.xPos(2)).toBeCloseTo(PLOT);
		// Time runs up the axis: the slower reading sits above the faster.
		expect(c.yPos(3000)).toBeLessThan(c.yPos(2900));
		expect(c.linePath.startsWith('M0,')).toBe(true);
		expect(c.areaPath.endsWith('Z')).toBe(true);
	});

	it('labels the worst, the best and the latest reading on the time axis', () => {
		expect(chart().yTicks).toEqual([3000, 2900, 2950]);
	});

	it('reads pace off the same axis while the distance holds', () => {
		expect(chart().ratio).toBeCloseTo(1 / KM);
		const mixed = chart({
			data: [reading('2026-08-01', 3000), { ...reading('2026-08-11', 2900), predictedPace: 100 }]
		});
		expect(mixed.ratio).toBeNull();
	});

	it('gives a single reading a day of width rather than dividing by zero', () => {
		const one = chart({ data: [reading('2026-08-01', 3000)] });
		expect(one.xPos(0)).toBeCloseTo(PLOT / 2);
	});

	it('pushes the axis out to race day and labels it, clearing readings crowded against it', () => {
		const c = chart({ domainEnd: new Date('2026-09-10T00:00:00Z') });
		expect(c.xPos(2)).toBeLessThan(PLOT);
		expect(c.endLabel?.x).toBeCloseTo(PLOT);
		expect(c.xLabels.every((l) => (c.endLabel?.x ?? 0) - l.x >= 56)).toBe(true);
	});

	it('scales load bars to the tallest week, inside the band at the foot', () => {
		const c = chart({
			load: [
				{ from: new Date('2026-08-01'), to: new Date('2026-08-11'), km: 40 },
				{ from: new Date('2026-08-11'), to: new Date('2026-08-21'), km: 20 },
				{ from: new Date('2026-08-11'), to: new Date('2026-08-21'), km: 0 }
			]
		});
		expect(c.loadBars).toHaveLength(2);
		expect(c.loadBars[0].height).toBeCloseTo(c.ch * 0.22);
		expect(c.loadBars[1].height).toBeCloseTo(c.ch * 0.11);
		expect(c.loadBars[0].y + c.loadBars[0].height).toBeCloseTo(c.ch);
	});

	it('steps through readings and then the forecast with the keys', () => {
		const c = chart({
			domainEnd: new Date('2026-09-10T00:00:00Z'),
			projections: [
				{
					label: 'Forecast',
					colour: '#fff',
					points: [{ date: '2026-09-10T00:00:00Z', seconds: 2800, detail: ['30 km planned'] }]
				}
			]
		});
		expect(c.hovered).toBeNull();
		expect(c.valueText).toMatch(/arrow keys/);
		expect(c.key('Enter')).toBe(false);

		expect(c.key('ArrowRight')).toBe(true);
		expect(c.hover).toEqual({ series: -1, point: 0 });
		expect(c.hovered?.lines).toEqual(['Time 3000s', 'Pace 300s/km']);

		c.key('End');
		expect(c.hover).toEqual({ series: 0, point: 0 });
		expect(c.hovered?.lines).toEqual(['Forecast 0:46:40', 'Pace 4:40', '30 km planned']);
		expect(c.valueText).toContain('Forecast 0:46:40');
		expect(c.tooltip?.height).toBe(26 + 3 * 15);
		expect(c.tooltip!.x + c.tooltip!.width).toBeLessThanOrEqual(c.cw);

		c.clear();
		expect(c.hovered).toBeNull();
	});

	it('follows a pointer to the nearest stop, and lets go only for a mouse', () => {
		const c = chart();
		const rect = { left: 0, width: WIDTH } as DOMRect;
		c.pointAt(PAD.left + PLOT / 2 + 5, rect);
		expect(c.hover).toEqual({ series: -1, point: 1 });
		c.leave('touch');
		expect(c.hover).not.toBeNull();
		c.leave('mouse');
		expect(c.hover).toBeNull();
	});

	it('ignores a pointer over an empty chart', () => {
		const c = chart({ data: [] });
		c.pointAt(100, { left: 0, width: WIDTH } as DOMRect);
		expect(c.hover).toBeNull();
		expect(c.yTicks).toEqual([]);
		expect(c.areaPath).toBe('');
	});
});
