import { describe, it, expect } from 'vitest';
import { leftToRight, nearest, plotX, step } from './chart-scrub';

describe('plotX', () => {
	it('reads the pointer in viewBox units from the plot’s edge', () => {
		expect(plotX(150, { left: 100, width: 200 }, 400, 40)).toBe(60);
	});

	it('reads 1:1 when the box has not been laid out yet', () => {
		expect(plotX(150, { left: 100, width: 0 }, 400, 40)).toBe(10);
	});
});

describe('nearest', () => {
	it('picks the stop closest to the pointer', () => {
		expect(nearest([0, 50, 100], 70)).toBe(1);
		expect(nearest([0, 50, 100], 90)).toBe(2);
	});

	it('keeps the earlier of two stops in the same place', () => {
		expect(nearest([0, 100, 100], 100)).toBe(1);
	});

	it('has nothing to pick on an empty chart', () => {
		expect(nearest([], 10)).toBeNull();
	});
});

describe('step', () => {
	const order = [2, 0, 1];

	it('starts at the first stop from nothing, and walks left to right', () => {
		expect(step(null, 'ArrowRight', order)).toBe(2);
		expect(step(2, 'ArrowRight', order)).toBe(0);
		expect(step(0, 'ArrowRight', order)).toBe(1);
	});

	it('stops at either end rather than wrapping', () => {
		expect(step(1, 'ArrowRight', order)).toBe(1);
		expect(step(2, 'ArrowLeft', order)).toBe(2);
	});

	it('jumps with Home and End, and puts the tooltip away with Escape', () => {
		expect(step(0, 'Home', order)).toBe(2);
		expect(step(0, 'End', order)).toBe(1);
		expect(step(0, 'Escape', order)).toBeNull();
	});

	it('leaves any other key, and an empty chart, to the page', () => {
		expect(step(0, 'Tab', order)).toBeUndefined();
		expect(step(null, 'ArrowRight', [])).toBeUndefined();
	});
});

describe('leftToRight', () => {
	it('orders stops by position, a tie by the order given', () => {
		expect(leftToRight([30, 10, 20, 10])).toEqual([1, 3, 2, 0]);
	});
});
