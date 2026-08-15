/* Hall & Yao (2003): explicit characteristic function inversion — the method
 * Chapter III measures itself against.
 *
 * With two replicates of the same random effect, X_1 = α + Z_1 and X_2 = α + Z_2,
 * Kotlarski's identity writes both unknown characteristic functions in closed
 * form from the joint law of the pair:
 *
 *   ψ_α(t) = exp ∫_0^t  E[i X_1 e^{iuX_2}] / E[e^{iuX_2}]  du
 *   ψ_Z(t) = ψ_{X_2}(t) / ψ_α(t)
 *
 * and then f_Z comes from inverting a truncated ψ̂_Z. It is exact, explicit and
 * assumption-light, which is what makes it attractive. It also has a ratio of
 * two estimated characteristic functions *inside an integral of a ratio*, and
 * the sample version of that accumulates error the moment |ψ̂_X| gets small.
 * §3.4.1's verdict: "there can be substantial oscillations in the estimated
 * density function itself... in some cases these effects can result in a density
 * estimate that takes negative values."
 *
 * Both of those are visible in Act IV, and neither is a strawman: the estimator
 * is implemented with pair-averaging over all ordered pairs (so it uses all the
 * data at n = 3), and with a choice of two truncation rules including an oracle
 * that no practitioner could actually apply.
 */

import type { Cpx } from './densities';

export type Truncation = { kind: 'auto' } | { kind: 'fixed'; T: number };

export interface HallYaoFit {
	/** f̂_Z on the supplied grid. Goes negative — that is the finding. */
	f: Float64Array;
	/** Where ψ̂_Z was cut off. */
	T: number;
	/** |ψ̂_Z(t)| on the working grid, for the diagnostic plot. */
	psiMag: Float64Array;
	tGrid: Float64Array;
}

/**
 * Estimate f_Z from p groups of n replicates.
 *
 * The empirical characteristic functions are averaged over all ordered pairs
 * (j, k), j ≠ k, within each group: at n = 3 that is six pairs per group rather
 * than one, which is the fair way to run the method against a competitor that
 * uses every residual.
 */
export function fitHallYao(
	X: Float64Array,
	p: number,
	n: number,
	x: ArrayLike<number>,
	trunc: Truncation = { kind: 'auto' },
	tPoints = 512,
	tCeiling = 12
): HallYaoFit {
	const dt = tCeiling / tPoints;
	const tg = new Float64Array(tPoints + 1);
	for (let i = 0; i <= tPoints; i++) tg[i] = i * dt;

	// ψ̂_X(t) = mean over pairs of e^{itX_k};  φ̂(t) = mean of i·X_j·e^{itX_k}
	const psiX: Cpx[] = new Array(tPoints + 1);
	const phi: Cpx[] = new Array(tPoints + 1);
	const pairs = n * (n - 1);
	for (let i = 0; i <= tPoints; i++) {
		const t = tg[i];
		let pr = 0,
			pi = 0,
			fr = 0,
			fi = 0;
		for (let gI = 0; gI < p; gI++) {
			const base = gI * n;
			for (let j = 0; j < n; j++) {
				for (let k = 0; k < n; k++) {
					if (j === k) continue;
					const xk = X[base + k];
					const xj = X[base + j];
					const c = Math.cos(t * xk);
					const s = Math.sin(t * xk);
					pr += c;
					pi += s;
					// i·x_j·e^{itx_k} = x_j·(−sin + i·cos)
					fr += -xj * s;
					fi += xj * c;
				}
			}
		}
		const m = p * pairs;
		psiX[i] = { re: pr / m, im: pi / m };
		phi[i] = { re: fr / m, im: fi / m };
	}

	// ψ̂_α(t) = exp ∫_0^t φ̂/ψ̂_X  — accumulate the integral by the trapezoid rule,
	// with a ridge on the denominator so a near-zero ψ̂_X cannot produce infinities
	const psiZ: Cpx[] = new Array(tPoints + 1);
	const psiMag = new Float64Array(tPoints + 1);
	const ridge = Math.pow(p, -0.5);
	let accRe = 0;
	let accIm = 0;
	const d0 = psiX[0].re * psiX[0].re + psiX[0].im * psiX[0].im + ridge * ridge;
	let prevRe = (phi[0].re * psiX[0].re + phi[0].im * psiX[0].im) / d0;
	let prevIm = (phi[0].im * psiX[0].re - phi[0].re * psiX[0].im) / d0;
	for (let i = 0; i <= tPoints; i++) {
		if (i > 0) {
			const d = psiX[i].re * psiX[i].re + psiX[i].im * psiX[i].im + ridge * ridge;
			const qr = (phi[i].re * psiX[i].re + phi[i].im * psiX[i].im) / d;
			const qi = (phi[i].im * psiX[i].re - phi[i].re * psiX[i].im) / d;
			accRe += 0.5 * dt * (prevRe + qr);
			accIm += 0.5 * dt * (prevIm + qi);
			prevRe = qr;
			prevIm = qi;
		}
		// ψ_α = exp(accRe + i·accIm); ψ_Z = ψ_X / ψ_α = ψ_X · exp(−acc)
		const mag = Math.exp(-accRe);
		const ca = Math.cos(accIm),
			sa = Math.sin(accIm);
		// e^{−i·accIm} = ca − i·sa
		const zr = mag * (psiX[i].re * ca + psiX[i].im * sa);
		const zi = mag * (psiX[i].im * ca - psiX[i].re * sa);
		psiZ[i] = { re: zr, im: zi };
		psiMag[i] = Math.hypot(zr, zi);
	}

	// truncation: cut where the empirical transform has sunk into its own noise,
	// |ψ̂_X(t)| < p^{−1/2}, the standard empirical-CF rule
	let T = tCeiling;
	if (trunc.kind === 'fixed') {
		T = trunc.T;
	} else {
		for (let i = 1; i <= tPoints; i++) {
			if (Math.hypot(psiX[i].re, psiX[i].im) < ridge) {
				T = tg[i];
				break;
			}
		}
	}

	// f̂(z) = 1/π ∫_0^T Re[e^{−itz} ψ̂_Z(t)] dt — no kernel, no damping. The sharp
	// cut is the source of the ringing.
	const f = new Float64Array(x.length);
	const iMax = Math.min(tPoints, Math.round(T / dt));
	for (let j = 0; j < x.length; j++) {
		let acc = 0;
		for (let i = 0; i <= iMax; i++) {
			const w = i === 0 || i === iMax ? 0.5 : 1;
			const t = tg[i];
			acc += w * (psiZ[i].re * Math.cos(t * x[j]) + psiZ[i].im * Math.sin(t * x[j]));
		}
		f[j] = (acc * dt) / Math.PI;
	}
	return { f, T, psiMag, tGrid: tg };
}

/**
 * The truncation minimising true ISE. Not an estimator — the best this method
 * could do if it were told the answer, shown so the comparison cannot be
 * accused of hobbling it.
 */
export function oracleTruncation(
	X: Float64Array,
	p: number,
	n: number,
	x: Float64Array,
	dx: number,
	truth: Float64Array,
	tCeiling = 12
): number {
	let best = 1;
	let bestIse = Infinity;
	for (let k = 1; k <= 40; k++) {
		const T = (k / 40) * tCeiling;
		const { f } = fitHallYao(X, p, n, x, { kind: 'fixed', T }, 512, tCeiling);
		let s = 0;
		for (let i = 0; i < f.length; i++) s += (f[i] - truth[i]) ** 2;
		s *= dx;
		if (s < bestIse) {
			bestIse = s;
			best = T;
		}
	}
	return best;
}
