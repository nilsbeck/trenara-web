import { leftToRight, nearest, plotX, step } from '#lib/utils/chart-scrub.js';
import { secondsToTimeString, secondsToPaceString, formatDateShort } from '#lib/utils/format.js';
import { paceRatio, summarise } from '#lib/utils/prediction-graph.js';

/**
 * One vertex of a projected line — where it goes, and what put it there.
 *
 * `detail` is written by the caller rather than derived here: the chart knows
 * seconds and dates, and nothing about the kilometres a forecast is priced
 * from. Handing it finished lines keeps the units in the one place that
 * understands them.
 */
export interface ProjectionPoint {
	date: string;
	seconds: number;
	/** Extra tooltip lines for this point, in order. */
	detail?: string[];
}

export interface ProjectionSeries {
	label: string;
	colour: string;
	/** Dates with a predicted time in seconds, in order. */
	points: ProjectionPoint[];
}

/** A stretch of planned training, drawn under the projection it explains. */
export interface LoadBar {
	from: Date;
	to: Date;
	km: number;
}

export interface ChartDataPoint {
	date: string;
	predictedTime: number;
	predictedPace: number;
	formattedTime: string;
	formattedPace: string;
}

/** What the chart is drawn from: its props, and the width it measured. */
export interface PredictionChartInput {
	data: ChartDataPoint[];
	/**
	 * Push the x axis out to this date, past the last reading.
	 *
	 * For anything that has to be drawn beyond the recorded history — a race
	 * date, a forecast — so the extension lives in the caller rather than
	 * here.
	 */
	domainEnd: Date | null;
	/**
	 * Lines drawn past the recorded history, dashed, and named in the caption
	 * beside the series they extend.
	 *
	 * Time series only: with pace a second labelling of the same axis, a
	 * projected pace would be the same claim twice.
	 */
	projections: ProjectionSeries[];
	/** A horizontal line to read the series against — the goal's own time. */
	reference: { seconds: number; label: string } | null;
	/**
	 * The training still to come, as faint bars along the foot of the plot.
	 *
	 * A forecast built on volume already bends with it — that is what makes it
	 * flatten through a taper — but on an axis this tightly bunched the bend is
	 * a few pixels and reads as a straight line. The bars are the reason the
	 * line does what it does, drawn where it can be seen.
	 *
	 * Deliberately unscaled and unlabelled: they are a shape to compare
	 * against, not a second series to read numbers off. The tooltip carries the
	 * kilometres for anyone who wants them.
	 */
	load: LoadBar[];
	/** The plot's measured width in pixels. */
	width: number;
}
// Shared with the distance charts this sits beside in the picker, so the
// card keeps its height when the view changes.
//
// Taller than the distance graphs used to be because this one is asked to
// hold more: the goal reference and the forecast both stretch the vertical
// range well past the readings themselves, and at the old height that
// squeezed a block's worth of progress into a band a few pixels deep.
export const HEIGHT = 260;
export const PAD = { top: 14, right: 46, bottom: 44, left: 54 };
export const LINE = '#a855f7';
export const TOOLTIP_LINE_H = 15;
const DAY_MS = 86_400_000;
/** Wide enough for the longest line it is given, never narrower than this. */
const TOOLTIP_MIN_W = 150;

/**
 * The prediction chart's geometry and its scrub: scales, paths, ticks, the
 * load bars, and which point a pointer or a key is on.
 *
 * It lived in `prediction-chart.svelte`, which had grown to nearly eight
 * hundred lines with the markup; the view now draws what this returns and
 * forwards its pointer and key events here (agents.md §4).
 */
export function createPredictionChartModel(input: () => PredictionChartInput) {
	const data = $derived(input().data);
	const domainEnd = $derived(input().domainEnd);
	const projections = $derived(input().projections);
	const reference = $derived(input().reference);
	const load = $derived(input().load);
	const width = $derived(input().width);

	const ch = HEIGHT - PAD.top - PAD.bottom;

	const cw = $derived(Math.max(0, width - PAD.left - PAD.right));

	/**
	 * One scale, in seconds of predicted time.
	 *
	 * Pace is not a second series: for a fixed distance it is the same number
	 * divided by that distance, so the old two-line, two-axis chart was drawing
	 * one trend twice and inviting the reader to compare it with itself. It is
	 * a second *labelling* of this axis now — see `ratio` below.
	 */
	const extent = $derived.by(() => {
		if (data.length === 0) return { min: 0, max: 1 };
		// Everything drawn, or a forecast leaves the frame without saying so.
		const vals = [
			...data.map((d) => d.predictedTime),
			...projections.flatMap((p) => p.points.map((pt) => pt.seconds)),
			...(reference ? [reference.seconds] : [])
		];
		const min = Math.min(...vals);
		const max = Math.max(...vals);
		// Predictions move by fractions of a percent, so a zero baseline would
		// flatten the trend to a straight line. The window is the data plus a
		// margin, and the axis says as much by never showing a zero.
		const pad = (max - min) * 0.18 || 60;
		return { min: min - pad, max: max + pad };
	});

	/** Null when the series spans distances, which is when pace stops converting. */
	const ratio = $derived(paceRatio(data));

	const summary = $derived(summarise(data));

	/**
	 * x is a time scale, not a sample index.
	 *
	 * Readings are only recorded when the prediction changes, so by index three
	 * days and five weeks are the same gap — which draws a straight line through
	 * a quiet month and, more to the point, leaves no position at all for a date
	 * past the last reading. Race day has to be placeable for the forecast to
	 * reach it.
	 */
	const stamps = $derived(data.map((d) => new Date(d.date).getTime()));

	const xDomain = $derived.by(() => {
		if (stamps.length === 0) return { min: 0, max: 1 };
		const min = Math.min(...stamps);
		const last = Math.max(...stamps);
		const max = Math.max(last, domainEnd?.getTime() ?? -Infinity);
		// One reading, or several on the same day: give the axis a day of width
		// so the point lands mid-chart rather than dividing by zero.
		return max > min ? { min, max } : { min: min - DAY_MS / 2, max: min + DAY_MS / 2 };
	});

	function xAt(stamp: number): number {
		const { min, max } = xDomain;
		return ((stamp - min) / (max - min)) * cw;
	}

	function xPos(i: number): number {
		return xAt(stamps[i] ?? xDomain.min);
	}

	function yPos(v: number): number {
		const range = extent.max - extent.min;
		if (range === 0) return ch / 2;
		return ch - ((v - extent.min) / range) * ch;
	}

	const linePath = $derived(
		data.map((d, i) => `${i === 0 ? 'M' : 'L'}${xPos(i)},${yPos(d.predictedTime)}`).join(' ')
	);

	const areaPath = $derived.by(() => {
		if (data.length === 0) return '';
		const last = data.length - 1;
		return `${linePath} L${xPos(last)},${ch} L${xPos(0)},${ch} Z`;
	});

	/** Closest two y-axis labels are allowed to land without overlapping. */
	const Y_TICK_MIN_SPACING = 14;

	/**
	 * The fastest and slowest predictions in view, plus the latest.
	 *
	 * Three labels rather than an even ladder, matching the distance charts: on
	 * a series this tightly bunched the numbers worth reading off the axis are
	 * the best, the worst, and where it stands now.
	 *
	 * Candidates are kept in that priority order and dropped by *pixel*
	 * distance rather than by how far apart their values are: the y extent
	 * usually stretches well past the readings themselves (a goal line, a
	 * forecast), so a cluster of readings close in time can be seconds apart
	 * in value but only a couple of pixels apart on the axis — close enough
	 * for their labels to overlap even though the values differ.
	 */
	const yTicks = $derived.by(() => {
		if (data.length === 0) return [];
		const vals = data.map((d) => d.predictedTime);
		const best = Math.min(...vals);
		const worst = Math.max(...vals);
		const latest = vals[vals.length - 1];
		const candidates = [...new Set([worst, best, latest])];
		const kept: number[] = [];
		for (const v of candidates) {
			if (kept.every((k) => Math.abs(yPos(k) - yPos(v)) >= Y_TICK_MIN_SPACING)) {
				kept.push(v);
			}
		}
		return kept;
	});

	const MIN_LABEL_SPACING = 56;

	/**
	 * Date labels, chosen by how far apart they land rather than by how many
	 * readings sit between them.
	 *
	 * On a time axis an every-nth-reading rule bunches labels wherever the
	 * recording bunched. Walking back from the most recent instead keeps the
	 * latest reading labelled — the one the read-out below is about — and lets
	 * the rest fall in behind it at a spacing that stays legible.
	 */
	const xLabels = $derived.by(() => {
		if (data.length === 0) return [];
		const picked: { x: number; label: string; date: string; isLatest: boolean }[] = [];
		const endX = domainEnd ? xAt(domainEnd.getTime()) : null;

		for (let i = data.length - 1; i >= 0; i--) {
			const x = xPos(i);
			// Race day owns its end of the axis: a reading crowded against it
			// loses its label rather than printing over the date the chart is
			// counting down to.
			if (endX !== null && endX - x < MIN_LABEL_SPACING) continue;
			if (picked.length > 0 && picked[picked.length - 1].x - x < MIN_LABEL_SPACING) continue;
			// Keyed by the reading's date, not the printed label: the label has no
			// year, so a history longer than a year prints the same day twice
			// ("Nov 13" in 2025 and in 2026) and the duplicate key took the page down.
			picked.push({
				x,
				label: formatDateShort(data[i].date),
				date: data[i].date,
				isLatest: i === data.length - 1
			});
		}

		return picked.reverse();
	});

	/** Race day's own label, when the axis has been pushed out to it. */
	const endLabel = $derived(
		domainEnd
			? { x: xAt(domainEnd.getTime()), label: formatDateShort(domainEnd.toISOString()) }
			: null
	);

	function projectionPath(series: ProjectionSeries): string {
		return series.points
			.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(new Date(p.date).getTime())},${yPos(p.seconds)}`)
			.join(' ');
	}

	// ── Load bars ──────────────────────────────────────────────────
	//
	// Scaled to their own tallest bar and confined to a band at the foot of the
	// plot, so they never compete with the series for vertical room. There is no
	// axis for them on purpose: the question they answer is "does the line ease
	// off where the training does", which is a question about shape.

	/** Share of the plot height the tallest week of training is allowed. */
	const LOAD_BAND = 0.22;

	const loadPeak = $derived(load.length === 0 ? 0 : Math.max(...load.map((b) => b.km)));

	const loadBars = $derived.by(() => {
		if (!(loadPeak > 0)) return [];
		return load
			.map((bar) => {
				const x0 = xAt(bar.from.getTime());
				const x1 = xAt(bar.to.getTime());
				const h = (bar.km / loadPeak) * ch * LOAD_BAND;
				// A hairline of daylight between weeks, so a run of similar weeks
				// still reads as weeks rather than as one long block.
				return { x: x0 + 0.5, width: Math.max(0, x1 - x0 - 1), y: ch - h, height: h };
			})
			.filter((bar) => bar.width > 0 && bar.height > 0);
	});

	// ── Hover ──────────────────────────────────────────────────────
	//
	// Held as indices rather than as the resolved point, because a resize moves
	// every x: a snapshot taken on the last mousemove would keep drawing the
	// crosshair where the point used to be.
	//
	// `series` is -1 for the recorded readings and 0-up into `projections`.
	let hover = $state<{ series: number; point: number } | null>(null);

	interface Hovered {
		x: number;
		y: number;
		title: string;
		lines: string[];
	}

	const hovered = $derived.by<Hovered | null>(() => {
		if (!hover) return null;

		if (hover.series === -1) {
			const d = data[hover.point];
			if (!d) return null;
			return {
				x: xPos(hover.point),
				y: yPos(d.predictedTime),
				title: formatDateShort(d.date),
				lines: [`Time ${d.formattedTime}`, `Pace ${d.formattedPace}`]
			};
		}

		const series = projections[hover.series];
		const point = series?.points[hover.point];
		if (!point) return null;

		const lines = [`${series.label} ${secondsToTimeString(Math.round(point.seconds))}`];
		// Same axis, so the same conversion the gridlines use — a projected pace
		// is a relabelling of the projected time, not a second claim.
		if (ratio !== null) lines.push(`Pace ${secondsToPaceString(point.seconds * ratio)}`);
		lines.push(...(point.detail ?? []));

		return {
			x: xAt(new Date(point.date).getTime()),
			y: yPos(point.seconds),
			title: formatDateShort(point.date),
			lines
		};
	});

	/**
	 * Every point a pointer or a key can land on: the readings first, then
	 * each projection's vertices. With a time axis nothing is evenly spaced,
	 * so there is no segment width to divide by — the nearest stop wins — and
	 * the forecast has to be reachable by the same means, or the half of the
	 * chart past today goes dead. Readings come first so that, where a
	 * forecast starts on top of the last reading, the recorded number wins
	 * (`nearest` keeps the earlier of a tie): that one is measured, the other
	 * is arithmetic. Pointer and keys alike, through `#lib/utils/chart-scrub`.
	 */
	const stops = $derived([
		...data.map((_, i) => ({ x: xPos(i), pick: { series: -1, point: i } })),
		...projections.flatMap((series, si) =>
			series.points.map((point, pi) => ({
				x: xAt(new Date(point.date).getTime()),
				pick: { series: si, point: pi }
			}))
		)
	]);
	const order = $derived(leftToRight(stops.map((s) => s.x)));
	const hoverStop = $derived(
		hover === null
			? null
			: stops.findIndex((s) => s.pick.series === hover!.series && s.pick.point === hover!.point)
	);

	/** Picks the stop nearest a pointer at `clientX` over a plot drawn in `rect`. */
	function pointAt(clientX: number, rect: DOMRect) {
		if (data.length === 0) return;
		const at = nearest(
			stops.map((s) => s.x),
			plotX(clientX, rect, width, PAD.left)
		);
		hover = at === null ? null : stops[at].pick;
	}

	/** A mouse leaving takes the tooltip with it; a lifted finger leaves it to be read. */
	function leave(pointerType: string) {
		if (pointerType === 'mouse') hover = null;
	}

	/** Steps along the stops for a key; false when the key is not one it uses. */
	function key(name: string): boolean {
		const next = step(hoverStop === -1 ? null : hoverStop, name, order);
		if (next === undefined) return false;
		hover = next === null ? null : stops[next].pick;
		return true;
	}

	/** What a screen reader says for the point the keys are on. */
	const valueText = $derived(
		hovered
			? `${hovered.title}: ${hovered.lines.join(', ')}`
			: 'Use the arrow keys to read each point'
	);

	const tooltip = $derived.by(() => {
		if (!hovered) return null;
		const longest = Math.max(hovered.title.length, ...hovered.lines.map((l) => l.length));
		const width = Math.min(
			Math.max(TOOLTIP_MIN_W, longest * 6 + 20),
			// Never wider than the plot, or it cannot be placed inside it.
			Math.max(TOOLTIP_MIN_W, cw)
		);
		return {
			width,
			height: 26 + hovered.lines.length * TOOLTIP_LINE_H,
			x: Math.max(0, Math.min(cw - width, hovered.x - width / 2))
		};
	});

	return {
		ch,
		get cw() {
			return cw;
		},
		get ratio() {
			return ratio;
		},
		get summary() {
			return summary;
		},
		get linePath() {
			return linePath;
		},
		get areaPath() {
			return areaPath;
		},
		get yTicks() {
			return yTicks;
		},
		get xLabels() {
			return xLabels;
		},
		get endLabel() {
			return endLabel;
		},
		get loadBars() {
			return loadBars;
		},
		get hover() {
			return hover;
		},
		get hovered() {
			return hovered;
		},
		get stops() {
			return stops;
		},
		get hoverStop() {
			return hoverStop;
		},
		get valueText() {
			return valueText;
		},
		get tooltip() {
			return tooltip;
		},
		xAt,
		xPos,
		yPos,
		projectionPath,
		pointAt,
		leave,
		key,
		clear() {
			hover = null;
		}
	};
}

export type PredictionChartModel = ReturnType<typeof createPredictionChartModel>;
