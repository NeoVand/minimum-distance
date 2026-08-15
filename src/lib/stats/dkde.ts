/* The deconvoluting kernel density estimator — the method Chapter II measures
 * itself against.
 *
 *   f̂_X(x) = 1/2π ∫ e^{−itx} ψ_K(ht) ψ̂(t)/ψ_Z(t) dt      Stefanski & Carroll (1990)
 *
 * It is the natural thing to do: solve for the characteristic function of the
 * unknown density and invert. And there, in the denominator, is the whole
 * difficulty. ψ_Z(t) → 0, so the ratio explodes, so the kernel transform ψ_K(ht)
 * has to cut the integral off before it does. The bandwidth is not smoothing
 * here so much as *censoring* — it decides how much of the Fourier axis you are
 * willing to look at before the noise takes over.
 *
 * Following Delaigle & Gijbels (2004), whose simulation design the paper
 * mirrors, the kernel is the one with ψ_K(t) = (1 − t²)³ on [−1, 1]: a
 * second-order kernel with μ₂(K) = 6 and compactly supported transform, so the
 * integration range is exactly |t| ≤ 1/h.
 *
 * Three bandwidths are offered, and the app shows two of them at once:
 *   'plugin'  normal-reference plug-in — what the estimator can actually know
 *   'oracle'  the h minimising true ISE — impossible in practice; shown to make
 *             the comparison unarguable, since even at its best the estimator
 *             still ripples
 *   'manual'  whatever the reader drags it to
 */

import type { ErrorLaw } from './errors';
import { logspace } from './md';

/** ψ_K(t) = (1 − t²)³ on [−1,1], 0 outside. */
const psiK = (u: number) => {
	if (Math.abs(u) >= 1) return 0;
	const a = 1 - u * u;
	return a * a * a;
};

/** μ₂(K) = −ψ_K''(0) = 6 for this kernel. */
const MU2 = 6;

export interface Dkde {
	/** f̂_X on the supplied x-grid. May go negative — that is the point. */
	f: Float64Array;
	h: number;
}

/**
 * Evaluate the estimator on an x-grid.
 *
 * The integrand at −t is the conjugate of the one at t (ψ_Z is real and even for
 * both laws here), so only the positive half-axis is summed and doubled.
 */
export function dkdeOnGrid(
	x: ArrayLike<number>,
	y: ArrayLike<number>,
	err: ErrorLaw,
	h: number,
	tPoints = 512
): Float64Array {
	const n = y.length;
	const nx = x.length;
	const tmax = 1 / h;
	const dt = tmax / tPoints;

	// ψ̂(t) on the positive half-grid, damped by ψ_K(ht)/ψ_Z(t)
	const wr = new Float64Array(tPoints);
	const wi = new Float64Array(tPoints);
	for (let i = 0; i < tPoints; i++) {
		const t = (i + 0.5) * dt;
		let sr = 0;
		let si = 0;
		for (let k = 0; k < n; k++) {
			const a = t * y[k];
			sr += Math.cos(a);
			si += Math.sin(a);
		}
		const w = psiK(h * t) / (err.cfReal(t) * n);
		wr[i] = sr * w;
		wi[i] = si * w;
	}

	const out = new Float64Array(nx);
	for (let j = 0; j < nx; j++) {
		let acc = 0;
		const xv = x[j];
		for (let i = 0; i < tPoints; i++) {
			const t = (i + 0.5) * dt;
			const c = Math.cos(t * xv);
			const s = Math.sin(t * xv);
			// Re[ e^{−itx} ψ̂(t) ] = cos·Re + sin·Im
			acc += wr[i] * c + wi[i] * s;
		}
		out[j] = (acc * dt) / Math.PI;
	}
	return out;
}

/**
 * Normal-reference plug-in bandwidth: minimise
 *
 *   AMISE(h) = (μ₂² h⁴ / 4)·R(f''_X)  +  1/(2πn) ∫_{|t|≤1/h} ψ_K(ht)²/ψ_Z(t)² dt
 *
 * with R(f''_X) taken from a normal reference, R = 3/(8√π σ_X⁵), and σ_X² from
 * the moment estimate Var(Y) − Var(Z). §1.1.2 notes the honest defect of this
 * selector — the reference makes R(f''_X) inconsistent — which is exactly why
 * the oracle bandwidth is worth showing alongside it.
 */
export function pluginBandwidth(y: ArrayLike<number>, err: ErrorLaw): number {
	const n = y.length;
	let mean = 0;
	for (let i = 0; i < n; i++) mean += y[i];
	mean /= n;
	let vy = 0;
	for (let i = 0; i < n; i++) vy += (y[i] - mean) ** 2;
	vy /= n - 1;
	const sdX = Math.sqrt(Math.max(vy - err.variance, 0.05 * vy));
	const R = 3 / (8 * Math.sqrt(Math.PI) * Math.pow(sdX, 5));

	let best = 1;
	let bestV = Infinity;
	for (const h of logspace(0.02 * sdX, 2 * sdX, 120)) {
		const bias2 = ((MU2 * MU2 * Math.pow(h, 4)) / 4) * R;
		// ∫ over |t| ≤ 1/h, doubled from the positive half
		const M = 400;
		const dt = 1 / h / M;
		let v = 0;
		for (let i = 0; i < M; i++) {
			const t = (i + 0.5) * dt;
			const k = psiK(h * t);
			v += (k * k) / err.cfReal(t) ** 2;
		}
		v = (2 * v * dt) / (2 * Math.PI * n);
		const amise = bias2 + v;
		if (amise < bestV) {
			bestV = amise;
			best = h;
		}
	}
	return best;
}

/**
 * The bandwidth that minimises true ISE against a known target. Not an
 * estimator — an upper bound on how well this family of estimators could
 * possibly do on this sample.
 */
export function oracleBandwidth(
	y: ArrayLike<number>,
	err: ErrorLaw,
	x: Float64Array,
	dx: number,
	truth: Float64Array,
	sdHint: number
): number {
	let best = 1;
	let bestIse = Infinity;
	for (const h of logspace(0.05 * sdHint, 1.5 * sdHint, 40)) {
		const f = dkdeOnGrid(x, y, err, h, 384);
		let s = 0;
		for (let i = 0; i < f.length; i++) s += (f[i] - truth[i]) ** 2;
		s *= dx;
		if (s < bestIse) {
			bestIse = s;
			best = h;
		}
	}
	return best;
}
