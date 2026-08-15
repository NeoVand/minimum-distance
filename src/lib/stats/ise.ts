/* Integrated squared error, and the order statistics the paper reports.
 *
 *   ISE(f̂, f) = ∫ (f̂(x) − f(x))² dx
 *
 * Every table in the dissertation is a *median* ISE with an interquartile range
 * in parentheses, over 100 replications — never a mean. That choice is load
 * bearing. §2.3 says the algorithm's weakness "is evident in the worst 10-20% of
 * the 100 density estimates", so the tail is real and a mean would be dominated
 * by it. Reporting the median and the IQR keeps both facts visible: where the
 * method usually lands, and how far it scatters.
 *
 * The app reports the same two numbers, on the same 100 replications, so its
 * output sits next to the printed tables without translation.
 */

/** ∫(f̂ − f)² dx by the trapezoid rule on a uniform grid. */
export function ise(fhat: ArrayLike<number>, truth: ArrayLike<number>, dx: number): number {
	const n = fhat.length;
	let s = 0;
	for (let i = 0; i < n; i++) {
		const d = fhat[i] - truth[i];
		const w = i === 0 || i === n - 1 ? 0.5 : 1;
		s += w * d * d;
	}
	return s * dx;
}

/** Linear-interpolated quantile of an unsorted sample. */
export function quantile(v: ArrayLike<number>, p: number): number {
	const s = Float64Array.from(v as ArrayLike<number>).sort();
	const idx = (s.length - 1) * p;
	const lo = Math.floor(idx);
	const hi = Math.min(lo + 1, s.length - 1);
	return s[lo] + (idx - lo) * (s[hi] - s[lo]);
}

export interface Summary {
	median: number;
	iqr: number;
	q1: number;
	q3: number;
	n: number;
}

/** Median and interquartile range, the pair every table in the paper prints. */
export function summarize(v: ArrayLike<number>): Summary {
	const q1 = quantile(v, 0.25);
	const q3 = quantile(v, 0.75);
	return { median: quantile(v, 0.5), q1, q3, iqr: q3 - q1, n: v.length };
}

/**
 * Pointwise quartile curves across an ensemble of density estimates — the three
 * lines drawn in Figures 3-10 and 17-24, and the ridges highlighted on the 3D
 * shelf in Act III.
 */
export function pointwiseQuartiles(curves: Float64Array[]): {
	q1: Float64Array;
	median: Float64Array;
	q3: Float64Array;
} {
	const nx = curves[0].length;
	const q1 = new Float64Array(nx);
	const med = new Float64Array(nx);
	const q3 = new Float64Array(nx);
	const col = new Float64Array(curves.length);
	for (let i = 0; i < nx; i++) {
		for (let r = 0; r < curves.length; r++) col[r] = curves[r][i];
		const s = Float64Array.from(col).sort();
		const at = (p: number) => {
			const idx = (s.length - 1) * p;
			const lo = Math.floor(idx);
			const hi = Math.min(lo + 1, s.length - 1);
			return s[lo] + (idx - lo) * (s[hi] - s[lo]);
		};
		q1[i] = at(0.25);
		med[i] = at(0.5);
		q3[i] = at(0.75);
	}
	return { q1, median: med, q3 };
}
