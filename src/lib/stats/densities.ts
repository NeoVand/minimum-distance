/* The paper's catalogue of densities.
 *
 * Chapter II (measurement error) fixes four targets f_X, "of increasing
 * difficulty to estimate in terms of recovering the general features of the
 * density" (Figure 2):
 *
 *   1  N(0,1)
 *   2  χ²(3)
 *   3  ½N(−3,1) + ½N(2,1)
 *   4  ⅖Γ(5,1) + ⅗Γ(13,1)
 *
 * Chapter III (location random effects) fixes four error laws f_Z (Figure 16),
 * densities 2 and 3 shifted to mean 0:
 *
 *   1  N(0,1)
 *   2  χ²(3) − 3
 *   3  exp(1) − 1
 *   4  ½N(−2,1) + ½N(2,1)
 *
 * Each carries its pdf, an exact sampler, its characteristic function, and its
 * first two moments — the moments set the noise level, since the simulations fix
 * Var(Z)/Var(X) rather than Var(Z).
 */

import { lgamma, normPdf } from './special';
import type { Rng } from './rng';

/** A complex number as a pair. No complex dtype anywhere in this project. */
export type Cpx = { re: number; im: number };

export interface Density {
	readonly id: string;
	readonly label: string;
	/** Short tag for the difficulty ordering the paper uses. */
	readonly note: string;
	pdf(x: number): number;
	sample(rng: Rng): number;
	/** Characteristic function ψ(t) = E[e^{itX}]. */
	cf(t: number): Cpx;
	readonly mean: number;
	readonly variance: number;
	/** An x-range holding essentially all the mass, for plotting and ISE. */
	readonly range: readonly [number, number];
}

// ── building blocks ─────────────────────────────────────────────────────────

const gammaPdf = (x: number, shape: number) =>
	x <= 0 ? 0 : Math.exp((shape - 1) * Math.log(x) - x - lgamma(shape));

/** ψ(t) for Gamma(shape, 1) = (1 − it)^{−shape}, taken through polar form. */
function gammaCf(t: number, shape: number): Cpx {
	const r = Math.pow(1 + t * t, -shape / 2);
	const th = shape * Math.atan(t);
	return { re: r * Math.cos(th), im: r * Math.sin(th) };
}

const normalCf = (t: number, mu: number, sd: number): Cpx => {
	const r = Math.exp(-0.5 * sd * sd * t * t);
	return { re: r * Math.cos(mu * t), im: r * Math.sin(mu * t) };
};

const shift = (c: Cpx, by: number, t: number): Cpx => ({
	re: c.re * Math.cos(by * t) - c.im * Math.sin(by * t),
	im: c.re * Math.sin(by * t) + c.im * Math.cos(by * t)
});

// ── Chapter II: the four targets f_X ────────────────────────────────────────

const normal01: Density = {
	id: 'normal',
	label: 'N(0, 1)',
	note: 'the easy case — the mixture can represent it exactly',
	pdf: (x) => normPdf(x),
	sample: (r) => r.normal(),
	cf: (t) => normalCf(t, 0, 1),
	mean: 0,
	variance: 1,
	range: [-5, 5]
};

const chiSq3: Density = {
	id: 'chisq3',
	label: 'χ²(3)',
	note: 'skew, and a boundary at zero',
	pdf: (x) =>
		x <= 0 ? 0 : Math.exp(-0.5 * x + 0.5 * Math.log(x) - 1.5 * Math.log(2) - lgamma(1.5)),
	sample: (r) => r.chiSquare(3),
	cf: (t) => {
		// χ²(3) = Gamma(3/2, 2): ψ(t) = (1 − 2it)^{−3/2}
		const r = Math.pow(1 + 4 * t * t, -0.75);
		const th = 1.5 * Math.atan(2 * t);
		return { re: r * Math.cos(th), im: r * Math.sin(th) };
	},
	mean: 3,
	variance: 6,
	range: [-1, 20]
};

const normalMix: Density = {
	id: 'normalmix',
	label: '½N(−3, 1) + ½N(2, 1)',
	note: 'bimodal — the case the paper wins on',
	pdf: (x) => 0.5 * normPdf(x + 3) + 0.5 * normPdf(x - 2),
	sample: (r) => (r.uniform() < 0.5 ? r.normal() - 3 : r.normal() + 2),
	cf: (t) => {
		const a = normalCf(t, -3, 1);
		const b = normalCf(t, 2, 1);
		return { re: 0.5 * (a.re + b.re), im: 0.5 * (a.im + b.im) };
	},
	mean: -0.5,
	variance: 7.25, // ½(1+9) + ½(1+4) − 0.25
	range: [-8, 7]
};

const gammaMix: Density = {
	id: 'gammamix',
	label: '⅖Γ(5, 1) + ⅗Γ(13, 1)',
	note: 'two modes of unequal size — the subtlest features here',
	pdf: (x) => 0.4 * gammaPdf(x, 5) + 0.6 * gammaPdf(x, 13),
	sample: (r) => (r.uniform() < 0.4 ? r.gamma(5) : r.gamma(13)),
	cf: (t) => {
		const a = gammaCf(t, 5);
		const b = gammaCf(t, 13);
		return { re: 0.4 * a.re + 0.6 * b.re, im: 0.4 * a.im + 0.6 * b.im };
	},
	mean: 9.8,
	variance: 25.16, // E[X²] − (EX)² = 121.2 − 96.04
	range: [-1, 32]
};

/** The four targets of Chapter II, in the paper's difficulty order. */
export const TARGETS: readonly Density[] = [normal01, chiSq3, normalMix, gammaMix];

/**
 * Noise-to-signal ratio Var(Z)/Var(X) used in the simulations: 0.25 for
 * densities 1–3, and 0.10 for density 4, "since density 4 has more subtle
 * features to recover" (§2.3).
 */
export const DEFAULT_NSR: readonly number[] = [0.25, 0.25, 0.25, 0.1];

// ── Chapter III: the four error laws f_Z ────────────────────────────────────

const chiSq3Centered: Density = {
	...chiSq3,
	id: 'chisq3c',
	label: 'χ²(3) − 3',
	pdf: (x) => chiSq3.pdf(x + 3),
	sample: (r) => r.chiSquare(3) - 3,
	cf: (t) => shift(chiSq3.cf(t), -3, t),
	mean: 0,
	range: [-4, 17]
};

const exp1Centered: Density = {
	id: 'exp1c',
	label: 'exp(1) − 1',
	note: 'a jump discontinuity — hardest of the four',
	pdf: (x) => (x < -1 ? 0 : Math.exp(-(x + 1))),
	sample: (r) => r.exponential() - 1,
	cf: (t) => shift(gammaCf(t, 1), -1, t),
	mean: 0,
	variance: 1,
	range: [-2, 7]
};

const normalMix2: Density = {
	id: 'normalmix2',
	label: '½N(−2, 1) + ½N(2, 1)',
	note: 'bimodal and symmetric',
	pdf: (x) => 0.5 * normPdf(x + 2) + 0.5 * normPdf(x - 2),
	sample: (r) => (r.uniform() < 0.5 ? r.normal() - 2 : r.normal() + 2),
	cf: (t) => {
		const a = normalCf(t, -2, 1);
		const b = normalCf(t, 2, 1);
		return { re: 0.5 * (a.re + b.re), im: 0.5 * (a.im + b.im) };
	},
	mean: 0,
	variance: 5,
	range: [-7, 7]
};

/** The four error densities of Chapter III, in the paper's difficulty order. */
export const LRE_ERRORS: readonly Density[] = [normal01, chiSq3Centered, exp1Centered, normalMix2];

/**
 * The three laws of Figure 12 — the ill-posedness picture. All have variance 1,
 * which is the point: at n = 3 their residual densities are nearly identical.
 */
export const FIG12_LAWS: readonly Density[] = [
	normal01,
	{
		id: 'laplace1',
		label: 'Laplace(0, √½)',
		note: 'a cusp at the origin',
		pdf: (x) => (1 / (2 * Math.SQRT1_2)) * Math.exp(-Math.abs(x) / Math.SQRT1_2),
		sample: (r) => r.laplace(Math.SQRT1_2),
		cf: (t) => ({ re: 1 / (1 + 0.5 * t * t), im: 0 }),
		mean: 0,
		variance: 1,
		range: [-5, 5]
	},
	{
		id: 'unif1',
		label: 'Unif(−√3, √3)',
		note: 'two jump discontinuities',
		pdf: (x) => (Math.abs(x) <= Math.sqrt(3) ? 1 / (2 * Math.sqrt(3)) : 0),
		sample: (r) => r.symUniform(Math.sqrt(3)),
		cf: (t) => {
			const a = Math.sqrt(3) * t;
			return { re: a === 0 ? 1 : Math.sin(a) / a, im: 0 };
		},
		mean: 0,
		variance: 1,
		range: [-3, 3]
	}
];

/** Rescale a density to unit variance — Chapter III assumes SD(Z) = 1. */
export function standardize(d: Density): Density {
	const s = Math.sqrt(d.variance);
	if (Math.abs(s - 1) < 1e-12 && Math.abs(d.mean) < 1e-12) return d;
	return {
		...d,
		id: d.id + '-std',
		pdf: (x) => d.pdf(d.mean + s * x) * s,
		sample: (r) => (d.sample(r) - d.mean) / s,
		cf: (t) => shift(d.cf(t / s), -d.mean / s, t),
		mean: 0,
		variance: 1,
		range: [(d.range[0] - d.mean) / s, (d.range[1] - d.mean) / s]
	};
}
