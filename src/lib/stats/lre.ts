/* The location random effects model (Chapter III).
 *
 *   X_ij = α_i + γ Z_ij,     i = 1..p groups,  j = 1..n replicates
 *
 * Now *both* densities are unknown — there is no known error law to lean on —
 * and the interesting regime is many groups with very few replicates each:
 * "in microarray experiments, p can be on the magnitude of thousands or tens of
 * thousands, while n can be very small". The residuals
 *
 *   ε_ij0 = X_ij − X̄_i(j),    X̄_i(j) the mean of group i leaving out j
 *
 * are free of α_i — the random effect cancels — so they identify f_Z alone. But
 * they are not distributed as Z. Their characteristic function is
 *
 *   ψ_ε0(t) = ψ_Z(t) · ψ_Z^{n−1}(−t/(n−1))                              (3.4)
 *
 * and at n = 3 that transformation is close to destroying the information: the
 * residual densities induced by a normal, a Laplace and a uniform error law lie
 * almost exactly on top of one another (Figure 12). This module computes that
 * picture exactly, by Fourier inversion of (3.4), because it is the honest
 * statement of how hard the problem is — and it is what Act IV renders as a
 * waterfall over n.
 */

import type { Cpx, Density } from './densities';

/** Complex multiply. */
const cmul = (a: Cpx, b: Cpx): Cpx => ({
	re: a.re * b.re - a.im * b.im,
	im: a.re * b.im + a.im * b.re
});

/** Complex power by repeated multiplication — the exponent here is n−1 ≤ 30. */
function cpow(a: Cpx, k: number): Cpx {
	let out: Cpx = { re: 1, im: 0 };
	for (let i = 0; i < k; i++) out = cmul(out, a);
	return out;
}

/** ψ_ε0(t) = ψ_Z(t)·ψ_Z^{n−1}(−t/(n−1)), Eq. (3.4). */
export function residualCf(cfZ: (t: number) => Cpx, t: number, n: number): Cpx {
	return cmul(cfZ(t), cpow(cfZ(-t / (n - 1)), n - 1));
}

/**
 * Residual density by Fourier inversion of (3.4). Exact up to quadrature —
 * §3.2.2 notes it "can easily be computed using Fourier inversion or
 * simulation", and inversion is both faster and cleaner.
 */
export function residualDensity(
	cfZ: (t: number) => Cpx,
	x: ArrayLike<number>,
	n: number,
	tMaxOverride?: number
): Float64Array {
	// integrate until the characteristic function has decayed away
	let tmax = tMaxOverride ?? 0;
	if (!tMaxOverride) {
		tmax = 1;
		for (let k = 0; k < 40; k++) {
			const c = residualCf(cfZ, tmax, n);
			if (Math.hypot(c.re, c.im) < 1e-7) break;
			tmax *= 1.3;
		}
	}
	const M = 4096;
	const dt = tmax / M;
	const out = new Float64Array(x.length);
	// f(x) = 1/π ∫_0^∞ Re[e^{−itx} ψ(t)] dt, using ψ(−t) = conj ψ(t)
	const re = new Float64Array(M);
	const im = new Float64Array(M);
	for (let i = 0; i < M; i++) {
		const c = residualCf(cfZ, (i + 0.5) * dt, n);
		re[i] = c.re;
		im[i] = c.im;
	}
	for (let j = 0; j < x.length; j++) {
		let acc = 0;
		for (let i = 0; i < M; i++) {
			const t = (i + 0.5) * dt;
			acc += re[i] * Math.cos(t * x[j]) + im[i] * Math.sin(t * x[j]);
		}
		out[j] = (acc * dt) / Math.PI;
	}
	return out;
}

/** One draw of the whole design: p groups of n replicates. */
export function drawLre(
	errDensity: Density,
	p: number,
	n: number,
	gamma: number,
	rng: { normal(): number },
	sampleErr: () => number
): Float64Array {
	// row-major p × n
	const X = new Float64Array(p * n);
	for (let i = 0; i < p; i++) {
		const a = rng.normal(); // random effects are N(0,1), following Hall & Yao
		for (let j = 0; j < n; j++) X[i * n + j] = a + gamma * sampleErr();
	}
	void errDensity;
	return X;
}

/**
 * Leave-one-out residuals ε_ij0 = X_ij − X̄_i(j). Length p·n, and free of α by
 * construction, which is what makes the method location free.
 */
export function residuals(X: Float64Array, p: number, n: number): Float64Array {
	const out = new Float64Array(p * n);
	for (let i = 0; i < p; i++) {
		let s = 0;
		for (let j = 0; j < n; j++) s += X[i * n + j];
		for (let j = 0; j < n; j++) {
			const xij = X[i * n + j];
			out[i * n + j] = xij - (s - xij) / (n - 1);
		}
	}
	return out;
}

/**
 * SD of ε_ij0 in terms of SD(Z): the residual inflates the scale by
 * √(1 + 1/(n−1)) = √(n/(n−1)). Used to standardise the residuals before fitting
 * and to rescale the estimate afterwards, as §3.4.2 does with γ̂.
 */
export function residualScale(n: number): number {
	return Math.sqrt(n / (n - 1));
}
