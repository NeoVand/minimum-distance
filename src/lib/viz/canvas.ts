/* A very small canvas toolkit.
 *
 * Not a charting library — just the four things every figure here needs: a
 * high-DPI surface, a linear scale, an axis that knows how to pick round
 * numbers, and a polyline. Everything else is drawn by hand, because every
 * figure in this app means something specific and none of them are "a line
 * chart with options".
 */

export interface Surface {
	ctx: CanvasRenderingContext2D;
	w: number;
	h: number;
	dpr: number;
}

/** Size a canvas to its CSS box at device resolution. Returns null if collapsed. */
export function surface(canvas: HTMLCanvasElement): Surface | null {
	const rect = canvas.getBoundingClientRect();
	if (rect.width < 2 || rect.height < 2) return null;
	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	const w = Math.round(rect.width);
	const h = Math.round(rect.height);
	if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
		canvas.width = w * dpr;
		canvas.height = h * dpr;
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.clearRect(0, 0, w, h);
	return { ctx, w, h, dpr };
}

export interface Scale {
	(v: number): number;
	invert(px: number): number;
	domain: [number, number];
	range: [number, number];
}

export function linear(domain: [number, number], range: [number, number]): Scale {
	const [d0, d1] = domain;
	const [r0, r1] = range;
	const span = d1 - d0 || 1;
	const f = ((v: number) => r0 + ((v - d0) / span) * (r1 - r0)) as Scale;
	f.invert = (px: number) => d0 + ((px - r0) / (r1 - r0 || 1)) * span;
	f.domain = domain;
	f.range = range;
	return f;
}

/** Round tick values at roughly the requested count — the 1/2/5 ladder. */
export function ticks(lo: number, hi: number, count = 6): number[] {
	if (!isFinite(lo) || !isFinite(hi) || hi <= lo) return [];
	const raw = (hi - lo) / count;
	const mag = Math.pow(10, Math.floor(Math.log10(raw)));
	const norm = raw / mag;
	const step = (norm >= 5 ? 5 : norm >= 2 ? 2 : 1) * mag;
	const out: number[] = [];
	for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) {
		out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
	}
	return out;
}

export function fmt(v: number, step = 1): string {
	const dp = Math.max(0, -Math.floor(Math.log10(Math.abs(step) || 1)));
	return v.toFixed(Math.min(dp, 4));
}

export interface Frame {
	x: Scale;
	y: Scale;
	pad: { t: number; r: number; b: number; l: number };
}

/**
 * The house axis: a single baseline and tick labels, and nothing else.
 *
 * There used to be horizontal gridlines here. Every figure on this page is
 * about the *shape* of a curve — where it peaks, whether it dips below zero,
 * how wide its band is — and none of them ask you to read a value off the y
 * axis to four figures. The lines were furniture, and four panels of ruled
 * paper made the page look like a spreadsheet.
 */
export function drawAxes(
	s: Surface,
	f: Frame,
	opts: {
		xLabel?: string;
		yLabel?: string;
		xTickCount?: number;
		yTickCount?: number;
		ink3?: string;
		ink4?: string;
	} = {}
) {
	const { ctx } = s;
	const ink3 = opts.ink3 ?? '#5a6273';
	const ink4 = opts.ink4 ?? '#3a4150';
	const xt = ticks(f.x.domain[0], f.x.domain[1], opts.xTickCount ?? 7);
	const yt = ticks(f.y.domain[0], f.y.domain[1], opts.yTickCount ?? 4);
	const xStep = xt.length > 1 ? xt[1] - xt[0] : 1;
	const yStep = yt.length > 1 ? yt[1] - yt[0] : 1;

	ctx.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
	ctx.fillStyle = ink3;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'top';
	for (const v of xt) {
		const px = f.x(v);
		if (px < f.pad.l - 1 || px > s.w - f.pad.r + 1) continue;
		ctx.fillText(fmt(v, xStep), px, s.h - f.pad.b + 7);
	}

	ctx.textAlign = 'right';
	ctx.textBaseline = 'middle';
	for (const v of yt) {
		if (v === 0) continue;
		ctx.fillText(fmt(v, yStep), f.pad.l - 8, f.y(v));
	}

	// baseline
	ctx.strokeStyle = ink4;
	ctx.lineWidth = 1;
	ctx.beginPath();
	const y0 = Math.round(f.y(Math.max(0, f.y.domain[0]))) + 0.5;
	ctx.moveTo(f.pad.l, y0);
	ctx.lineTo(s.w - f.pad.r, y0);
	ctx.stroke();

	if (opts.xLabel) {
		ctx.fillStyle = ink4;
		ctx.font = '10px "Inter Variable", system-ui, sans-serif';
		ctx.textAlign = 'right';
		ctx.textBaseline = 'bottom';
		ctx.fillText(opts.xLabel, s.w - f.pad.r, s.h - 1);
	}
	if (opts.yLabel) {
		ctx.save();
		ctx.translate(10, f.pad.t);
		ctx.fillStyle = ink4;
		ctx.font = '10px "Inter Variable", system-ui, sans-serif';
		ctx.textAlign = 'left';
		ctx.textBaseline = 'top';
		ctx.fillText(opts.yLabel, 0, 0);
		ctx.restore();
	}
}

/** Trace y = v[i] over x = xs[i], clipped to the frame. */
export function path(
	s: Surface,
	f: Frame,
	xs: ArrayLike<number>,
	vs: ArrayLike<number>,
	style: { color: string; width?: number; glow?: number; dash?: number[]; alpha?: number }
) {
	const { ctx } = s;
	ctx.save();
	ctx.beginPath();
	ctx.rect(f.pad.l, f.pad.t - 4, s.w - f.pad.l - f.pad.r, s.h - f.pad.t - f.pad.b + 4);
	ctx.clip();

	ctx.beginPath();
	let started = false;
	for (let i = 0; i < xs.length; i++) {
		const px = f.x(xs[i]);
		const py = f.y(vs[i]);
		if (!isFinite(py)) {
			started = false;
			continue;
		}
		if (!started) {
			ctx.moveTo(px, py);
			started = true;
		} else ctx.lineTo(px, py);
	}
	ctx.globalAlpha = style.alpha ?? 1;
	ctx.lineJoin = 'round';
	ctx.lineCap = 'round';
	if (style.dash) ctx.setLineDash(style.dash);
	if (style.glow) {
		ctx.shadowColor = style.color;
		ctx.shadowBlur = style.glow;
	}
	ctx.strokeStyle = style.color;
	ctx.lineWidth = style.width ?? 1.75;
	ctx.stroke();
	ctx.restore();
}

/** Fill between a curve and the baseline — used sparingly, for the truth only. */
export function area(
	s: Surface,
	f: Frame,
	xs: ArrayLike<number>,
	vs: ArrayLike<number>,
	color: string,
	alpha = 0.1
) {
	const { ctx } = s;
	ctx.save();
	ctx.beginPath();
	ctx.rect(f.pad.l, f.pad.t - 4, s.w - f.pad.l - f.pad.r, s.h - f.pad.t - f.pad.b + 4);
	ctx.clip();
	ctx.beginPath();
	const base = f.y(0);
	ctx.moveTo(f.x(xs[0]), base);
	for (let i = 0; i < xs.length; i++) ctx.lineTo(f.x(xs[i]), f.y(vs[i]));
	ctx.lineTo(f.x(xs[xs.length - 1]), base);
	ctx.closePath();
	ctx.globalAlpha = alpha;
	ctx.fillStyle = color;
	ctx.fill();
	ctx.restore();
}

/** Peak of an array, for auto-scaling the y axis. */
export function maxOf(...arrays: ArrayLike<number>[]): number {
	let m = 0;
	for (const a of arrays) for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i];
	return m;
}

export function minOf(...arrays: ArrayLike<number>[]): number {
	let m = 0;
	for (const a of arrays) for (let i = 0; i < a.length; i++) if (a[i] < m) m = a[i];
	return m;
}

/** Read a CSS custom property off the document — keeps colours in one place. */
export function token(name: string, fallback = '#fff'): string {
	if (typeof document === 'undefined') return fallback;
	const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	return v || fallback;
}
