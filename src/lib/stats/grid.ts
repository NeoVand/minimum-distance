/* Grids: the t-axis the metric lives on, and the x-axis the densities live on.
 *
 * The metric D²(f̂_Y, f̃_Y) is an integral over all of ℝ in Fourier space, so it
 * has to be truncated. The paper derives the cut point by bounding the integrand
 * with Cauchy-Schwarz (§2.2.2):
 *
 *   I(t) ≤ 4 exp{ −min(h, σ_min)² t² }
 *
 * and choosing t_max so the tail past it contributes less than 0.001:
 *
 *   t_max = 1/(√2 min(h,σ_min)) · Φ⁻¹( 1 − 0.001·min(h,σ_min)/(8√π) )       (2.9)
 *
 * That is implemented literally below. It matters: the whole method's stability
 * comes from *not* looking at frequencies where there is nothing left to see.
 */

import { normQuantile } from './special';

export interface TGrid {
	/** Equally spaced points on [−t_max, t_max]. */
	readonly t: Float64Array;
	readonly dt: number;
	readonly tmax: number;
}

/** Dissertation Eq. (2.9). */
export function tMax(h: number, sigmaMin: number): number {
	const m = Math.min(h, sigmaMin);
	return (1 / (Math.SQRT2 * m)) * normQuantile(1 - (0.001 * m) / (8 * Math.sqrt(Math.PI)));
}

export function tGrid(tmax: number, m: number): TGrid {
	const t = new Float64Array(m);
	const dt = (2 * tmax) / (m - 1);
	for (let i = 0; i < m; i++) t[i] = -tmax + i * dt;
	return { t, dt, tmax };
}

/** Uniform x-grid, used for every density evaluation and every ISE integral. */
export function xGrid(lo: number, hi: number, n: number): { x: Float64Array; dx: number } {
	const x = new Float64Array(n);
	const dx = (hi - lo) / (n - 1);
	for (let i = 0; i < n; i++) x[i] = lo + i * dx;
	return { x, dx };
}

/**
 * Support for the mixture means, dissertation Eq. (2.10):
 *
 *   M_min = min(y) − Q_Z(1 − 1/2n),   M_max = max(y) − Q_Z(1/2n)
 *
 * The reasoning is that the smallest observation is plausibly the smallest X
 * plus the largest Z one would expect in n draws. Deliberately conservative —
 * "there is no penalty in the algorithm for doing this", because components
 * placed too far out simply receive zero mixing weight.
 */
export function mixtureSupport(
	y: ArrayLike<number>,
	quantileZ: (p: number) => number
): [number, number] {
	let lo = Infinity;
	let hi = -Infinity;
	for (let i = 0; i < y.length; i++) {
		if (y[i] < lo) lo = y[i];
		if (y[i] > hi) hi = y[i];
	}
	const n = y.length;
	return [lo - quantileZ(1 - 1 / (2 * n)), hi - quantileZ(1 / (2 * n))];
}

/**
 * Component locations, Eq. (2.11): L equally spaced means strictly inside
 * (M_min, M_max).
 */
export function componentMeans(lo: number, hi: number, L: number): Float64Array {
	const mu = new Float64Array(L);
	const step = (hi - lo) / (L + 1);
	for (let j = 0; j < L; j++) mu[j] = lo + (j + 1) * step;
	return mu;
}

/**
 * Component locations for the LRE model, Eq. (3.8): symmetric about 0 on
 * [−M, M], with M from Chebyshev's inequality given SD(Z) = 1. The paper uses
 * M = 5, so P(|Z| > 5) ≤ 1/25.
 *
 * Only odd L is used, "since when L is even there is no component centred at 0",
 * which the algorithm otherwise compensates for by inflating L (§3.3.4).
 */
export function componentMeansSym(M: number, L: number): Float64Array {
	return componentMeans(-M, M, L);
}
