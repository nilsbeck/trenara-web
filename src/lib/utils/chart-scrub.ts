/**
 * Reading a chart point by point, by any means a runner has: a mouse, a
 * finger, a pen, or the arrow keys.
 *
 * The three charts used to track `mousemove` on a transparent rectangle, with
 * the a11y lint for it switched off. On a phone that is one synthetic move per
 * tap and nothing while a finger slides, so the tooltip could be poked but not
 * dragged; and with no focus and no keys, a keyboard or a screen reader got
 * nothing past the chart's one-line label. Each chart now draws inside a
 * `role="slider"` that takes pointer events of every kind and the arrow keys,
 * and says what the point under it is through `aria-valuetext`.
 *
 * The logic is here, without Svelte, so it tests without mounting a chart.
 */

/**
 * Where a pointer is along the plot, in viewBox units from the plot's left
 * edge. The viewBox can lag the drawn width by a frame after a resize, so the
 * pointer is scaled into it rather than read 1:1.
 */
export function plotX(
	clientX: number,
	box: { left: number; width: number },
	viewBoxWidth: number,
	padLeft: number
): number {
	const scale = box.width > 0 ? Math.max(1, viewBoxWidth) / box.width : 1;
	return (clientX - box.left) * scale - padLeft;
}

/**
 * The index of the stop nearest `x`, or null with none. Strictly nearer wins,
 * so of two stops at the same place the earlier in `xs` is kept — which is how
 * a reading beats the forecast drawn on top of it.
 */
export function nearest(xs: readonly number[], x: number): number | null {
	let best = Infinity;
	let pick: number | null = null;
	xs.forEach((stop, i) => {
		const distance = Math.abs(stop - x);
		if (distance < best) {
			best = distance;
			pick = i;
		}
	});
	return pick;
}

/**
 * Where a key moves the selection along `order` — stop indices from left to
 * right. `undefined` for a key that is not ours, so the page keeps it (Tab
 * still leaves the chart). `null` for Escape, which puts the tooltip away.
 */
export function step(
	current: number | null,
	key: string,
	order: readonly number[]
): number | null | undefined {
	if (order.length === 0) return undefined;
	const at = current === null ? -1 : order.indexOf(current);
	switch (key) {
		case 'ArrowRight':
		case 'ArrowUp':
			return order[Math.min(order.length - 1, at + 1)];
		case 'ArrowLeft':
		case 'ArrowDown':
			return order[at <= 0 ? 0 : at - 1];
		case 'Home':
			return order[0];
		case 'End':
			return order[order.length - 1];
		case 'Escape':
			return null;
		default:
			return undefined;
	}
}

/** Stop indices from left to right; a tie keeps the order the stops were given in. */
export function leftToRight(xs: readonly number[]): number[] {
	return xs
		.map((x, i) => ({ x, i }))
		.sort((a, b) => a.x - b.x || a.i - b.i)
		.map(({ i }) => i);
}
