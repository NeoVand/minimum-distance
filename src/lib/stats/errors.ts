/* The known error laws f_Z of the measurement error model.
 *
 * Following Delaigle & Gijbels (2004), whose simulation design Chapter II
 * mirrors, the paper considers N(0, σ_Z²) and Laplace(0, σ_Z). These are the two
 * sides of the difficulty: the normal is *supersmooth* — its characteristic
 * function decays like e^{−σ²t²/2}, so any estimator that divides by ψ_Z blows
 * up almost immediately — while the Laplace is *ordinary smooth*, decaying only
 * like 1/(1 + b²t²).
 *
 * That single fact is why the paper's Laplace results are uniformly better than
 * its normal results at the same sample size (§2.3), and it is the thing Act I
 * of the app puts on screen.
 *
 * Parametrisation note: `Laplace(0, b)` here has variance 2b², which is the
 * paper's convention — Figure 12 uses Laplace(0, √½) to get unit variance.
 */

import { normPdf, normQuantile } from './special';
import type { Cpx } from './densities';
import type { Rng } from './rng';

export type ErrorKind = 'normal' | 'laplace';

export interface ErrorLaw {
	readonly kind: ErrorKind;
	readonly label: string;
	/** How ψ_Z decays — the whole story of how hard the deconvolution is. */
	readonly smoothness: 'supersmooth' | 'ordinary smooth';
	readonly variance: number;
	pdf(z: number): number;
	/** ψ_Z(t). Real and even for both laws here, but typed complex throughout. */
	cf(t: number): Cpx;
	/** ψ_Z(t) as a real number — both laws are symmetric, so this is exact. */
	cfReal(t: number): number;
	quantile(p: number): number;
	sample(rng: Rng): number;
	/** Scale parameter: σ for the normal, b for the Laplace. */
	readonly scale: number;
}

export function normalError(variance: number): ErrorLaw {
	const sd = Math.sqrt(variance);
	return {
		kind: 'normal',
		label: `N(0, ${fmt(variance)})`,
		smoothness: 'supersmooth',
		variance,
		scale: sd,
		pdf: (z) => normPdf(z / sd) / sd,
		cfReal: (t) => Math.exp(-0.5 * variance * t * t),
		cf: (t) => ({ re: Math.exp(-0.5 * variance * t * t), im: 0 }),
		quantile: (p) => sd * normQuantile(p),
		sample: (r) => sd * r.normal()
	};
}

export function laplaceError(variance: number): ErrorLaw {
	const b = Math.sqrt(variance / 2);
	return {
		kind: 'laplace',
		label: `Laplace(0, ${fmt(b)})`,
		smoothness: 'ordinary smooth',
		variance,
		scale: b,
		pdf: (z) => Math.exp(-Math.abs(z) / b) / (2 * b),
		cfReal: (t) => 1 / (1 + b * b * t * t),
		cf: (t) => ({ re: 1 / (1 + b * b * t * t), im: 0 }),
		quantile: (p) => (p < 0.5 ? b * Math.log(2 * p) : -b * Math.log(2 * (1 - p))),
		sample: (r) => r.laplace(b)
	};
}

export function makeError(kind: ErrorKind, variance: number): ErrorLaw {
	return kind === 'normal' ? normalError(variance) : laplaceError(variance);
}

const fmt = (v: number) =>
	Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(3);
