/* Minimum distance in the location random effects model (§3.3).
 *
 * Same idea as Chapter II — propose a mixture, push it forward, measure the gap
 * — but the forward map is no longer linear in p. Where the measurement error
 * model multiplies the mixture by a *known* ψ_Z, here the model must reproduce
 * the residual transform (3.4):
 *
 *   ψ̃_ε0(t) = ψ̃_Z(t) · ψ̃_Z^{n−1}(−t/(n−1)),    ψ̃_Z(t) = Σ_j p_j e^{−σ²t²/2} e^{iμ_j t}
 *
 * which is a degree-n polynomial in p. So the tidy convex least-squares of
 * Chapter II becomes a genuinely nonconvex program, and §3.3.3 duly stops
 * naming a QP and says p "is approximated numerically using an optimization
 * routine".
 *
 * That is the honest split this app leans on: two problems, two solvers. The
 * measurement error fit gets accelerated projected gradient on a Gram matrix;
 * this one gets the objective differentiated and descended. The gradient below
 * is analytic — and the GPU path in `$lib/engine` gets the same objective from
 * jax-js autodiff, which is a good way to know both are right.
 *
 * Component means follow Eq. (3.8): L odd, equally spaced on [−M, M] with M = 5
 * from Chebyshev given SD(Z) = 1, so P(|Z| > 5) ≤ 1/25.
 */

import { componentMeansSym } from './grid';
import { projectSimplex, logspace } from './md';
import { residualScale } from './lre';

export interface LreMdOptions {
	tPoints: number;
	tMax: number;
	/** Chebyshev half-width for the component locations (§3.3.4). */
	M: number;
	sigmaGrid: number[];
	/** Odd only — Eq. (3.8) leaves no component at 0 when L is even. */
	lGrid: number[];
	iters: number;
	/** Cheaper iteration budget for the cross-validation sweep. */
	cvIters: number;
	folds: number;
	/** Weight on the (Σ p_j μ_j)² penalty enforcing mean zero. */
	meanPenalty: number;
	elbowTol: number;
}

export const DEFAULT_LRE_OPTIONS: LreMdOptions = {
	tPoints: 192,
	tMax: 8,
	M: 5,
	sigmaGrid: logspace(0.12, 1.1, 10),
	lGrid: [3, 5, 7, 9, 11, 13, 15],
	iters: 600,
	cvIters: 250,
	folds: 5,
	meanPenalty: 4,
	elbowTol: 0.01
};

export interface LreFit {
	p: Float64Array;
	mu: Float64Array;
	sigma: number;
	L: number;
	metric: number;
	/** Scale the residuals were divided by before fitting (§3.4.2). */
	gamma: number;
	elbow: { L: number; metric: number }[];
}

/**
 * The objective and its gradient at one p.
 *
 * Writing A(t) = ψ̃_Z(t) and B(t) = ψ̃_Z(−t/(n−1)), the model is A·B^{n−1} and
 *   ∂/∂p_j [A·B^{n−1}] = a_j·B^{n−1} + (n−1)·A·B^{n−2}·b_j
 * with a_j, b_j the (fixed) per-component transforms. Everything is complex,
 * carried as separate real and imaginary arrays.
 */
function objectiveAndGrad(
	p: Float64Array,
	aRe: Float64Array,
	aIm: Float64Array,
	bRe: Float64Array,
	bIm: Float64Array,
	yRe: Float64Array,
	yIm: Float64Array,
	m: number,
	L: number,
	n: number,
	mu: Float64Array,
	meanPenalty: number,
	grad: Float64Array
): number {
	grad.fill(0);
	let obj = 0;
	for (let i = 0; i < m; i++) {
		const off = i * L;
		let ar = 0,
			ai = 0,
			br = 0,
			bi = 0;
		for (let j = 0; j < L; j++) {
			ar += p[j] * aRe[off + j];
			ai += p[j] * aIm[off + j];
			br += p[j] * bRe[off + j];
			bi += p[j] * bIm[off + j];
		}
		// B^{n−1} and B^{n−2}
		let b1r = 1,
			b1i = 0,
			b2r = 1,
			b2i = 0;
		for (let k = 0; k < n - 1; k++) {
			if (k === n - 2) {
				b2r = b1r;
				b2i = b1i;
			}
			const nr = b1r * br - b1i * bi;
			b1i = b1r * bi + b1i * br;
			b1r = nr;
		}
		// model = A·B^{n−1}
		const mr = ar * b1r - ai * b1i;
		const mi = ar * b1i + ai * b1r;
		const rr = yRe[i] - mr;
		const ri = yIm[i] - mi;
		obj += rr * rr + ri * ri;
		// C = (n−1)·A·B^{n−2}
		const cr = (n - 1) * (ar * b2r - ai * b2i);
		const ci = (n - 1) * (ar * b2i + ai * b2r);
		for (let j = 0; j < L; j++) {
			// d = a_j·B^{n−1} + C·b_j
			const dr = aRe[off + j] * b1r - aIm[off + j] * b1i + cr * bRe[off + j] - ci * bIm[off + j];
			const di = aRe[off + j] * b1i + aIm[off + j] * b1r + cr * bIm[off + j] + ci * bRe[off + j];
			grad[j] += -2 * (rr * dr + ri * di);
		}
	}
	// mean-zero penalty: §3.3.3 enforces Σ p_j μ_j = 0 but not the variance
	// constraint, "since enforcing this variance constraint does not seem to
	// affect the resulting estimator"
	let mean = 0;
	for (let j = 0; j < L; j++) mean += p[j] * mu[j];
	obj += meanPenalty * mean * mean;
	for (let j = 0; j < L; j++) grad[j] += 2 * meanPenalty * mean * mu[j];
	return obj;
}

/**
 * f̃_ε0 for a candidate mixture, as an interpolating closure.
 *
 * The induced residual density has no closed form — Eq. (3.4) is a product of
 * mixture transforms, not a mixture — so it is inverted once onto a grid and
 * read back by linear interpolation. §3.1 anticipates this: "the density f̃_Y in
 * many cases does not have an explicit form and may need to be calculated by
 * simulation or numerical integration."
 */
function inducedResidualDensity(
	p: Float64Array,
	mu: Float64Array,
	sigma: number,
	n: number
): (x: number) => number {
	const LO = -9;
	const HI = 9;
	const NX = 361;
	const dx = (HI - LO) / (NX - 1);
	const M = 512;
	const TMAX = 14;
	const dt = TMAX / M;
	const cre = new Float64Array(M);
	const cim = new Float64Array(M);
	for (let i = 0; i < M; i++) {
		const t = (i + 0.5) * dt;
		const s = -t / (n - 1);
		const da = Math.exp(-0.5 * sigma * sigma * t * t);
		const db = Math.exp(-0.5 * sigma * sigma * s * s);
		let ar = 0,
			ai = 0,
			br = 0,
			bi = 0;
		for (let j = 0; j < p.length; j++) {
			ar += p[j] * da * Math.cos(mu[j] * t);
			ai += p[j] * da * Math.sin(mu[j] * t);
			br += p[j] * db * Math.cos(mu[j] * s);
			bi += p[j] * db * Math.sin(mu[j] * s);
		}
		let b1r = 1,
			b1i = 0;
		for (let k = 0; k < n - 1; k++) {
			const nr = b1r * br - b1i * bi;
			b1i = b1r * bi + b1i * br;
			b1r = nr;
		}
		cre[i] = ar * b1r - ai * b1i;
		cim[i] = ar * b1i + ai * b1r;
	}
	const f = new Float64Array(NX);
	for (let k = 0; k < NX; k++) {
		const x = LO + k * dx;
		let acc = 0;
		for (let i = 0; i < M; i++) {
			const t = (i + 0.5) * dt;
			acc += cre[i] * Math.cos(t * x) + cim[i] * Math.sin(t * x);
		}
		f[k] = Math.max((acc * dt) / Math.PI, 0);
	}
	return (x: number) => {
		const u = (x - LO) / dx;
		if (u <= 0 || u >= NX - 1) return 0;
		const i = Math.floor(u);
		return f[i] + (u - i) * (f[i + 1] - f[i]);
	};
}

/** Precompute the per-component transforms a_j(t_i) and b_j(t_i). */
function transforms(t: Float64Array, mu: Float64Array, sigma: number, n: number) {
	const m = t.length;
	const L = mu.length;
	const aRe = new Float64Array(m * L),
		aIm = new Float64Array(m * L);
	const bRe = new Float64Array(m * L),
		bIm = new Float64Array(m * L);
	for (let i = 0; i < m; i++) {
		const ti = t[i];
		const s = -ti / (n - 1);
		const da = Math.exp(-0.5 * sigma * sigma * ti * ti);
		const db = Math.exp(-0.5 * sigma * sigma * s * s);
		for (let j = 0; j < L; j++) {
			aRe[i * L + j] = da * Math.cos(mu[j] * ti);
			aIm[i * L + j] = da * Math.sin(mu[j] * ti);
			bRe[i * L + j] = db * Math.cos(mu[j] * s);
			bIm[i * L + j] = db * Math.sin(mu[j] * s);
		}
	}
	return { aRe, aIm, bRe, bIm, m, L };
}

/**
 * Softmax-parametrised Adam.
 *
 * A projected-gradient method needs a step size, and here there is no Lipschitz
 * constant to hand: the objective is a degree-n polynomial in p whose curvature
 * changes by orders of magnitude across the σ grid. Backtracking from a fixed
 * start either crawls or collapses. Writing p = softmax(θ) removes the
 * constraint entirely — every θ maps to a valid mixture — and Adam's per-
 * coordinate scaling makes the step size a non-issue.
 *
 * It is also exactly what the GPU path does, where the same objective is
 * differentiated by jax-js autodiff instead of by the hand-written gradient
 * above. Running one algorithm on both sides means the two can be checked
 * against each other rather than merely compared.
 *
 * Chain rule through the softmax: ∂F/∂θ_j = p_j·(∂F/∂p_j − Σ_k p_k ∂F/∂p_k).
 */
function solve(
	tr: ReturnType<typeof transforms>,
	yRe: Float64Array,
	yIm: Float64Array,
	mu: Float64Array,
	n: number,
	meanPenalty: number,
	iters: number
): { p: Float64Array; obj: number } {
	const L = tr.L;
	const theta = new Float64Array(L);
	const p = new Float64Array(L).fill(1 / L);
	const gP = new Float64Array(L);
	const gT = new Float64Array(L);
	const mAdam = new Float64Array(L);
	const vAdam = new Float64Array(L);
	const lr = 0.15;
	const b1 = 0.9;
	const b2 = 0.999;
	let best = Infinity;
	const bestP = new Float64Array(L).fill(1 / L);

	for (let it = 1; it <= iters; it++) {
		// softmax(θ) → p
		let mx = -Infinity;
		for (let j = 0; j < L; j++) if (theta[j] > mx) mx = theta[j];
		let s = 0;
		for (let j = 0; j < L; j++) {
			p[j] = Math.exp(theta[j] - mx);
			s += p[j];
		}
		for (let j = 0; j < L; j++) p[j] /= s;

		const obj = objectiveAndGrad(
			p,
			tr.aRe,
			tr.aIm,
			tr.bRe,
			tr.bIm,
			yRe,
			yIm,
			tr.m,
			L,
			n,
			mu,
			meanPenalty,
			gP
		);
		if (obj < best) {
			best = obj;
			bestP.set(p);
		}

		let dot = 0;
		for (let j = 0; j < L; j++) dot += p[j] * gP[j];
		for (let j = 0; j < L; j++) gT[j] = p[j] * (gP[j] - dot);

		const c1 = 1 - Math.pow(b1, it);
		const c2 = 1 - Math.pow(b2, it);
		for (let j = 0; j < L; j++) {
			mAdam[j] = b1 * mAdam[j] + (1 - b1) * gT[j];
			vAdam[j] = b2 * vAdam[j] + (1 - b2) * gT[j] * gT[j];
			theta[j] -= (lr * (mAdam[j] / c1)) / (Math.sqrt(vAdam[j] / c2) + 1e-8);
		}
	}
	// softmax never reaches an exact zero; snap the negligible atoms away so the
	// estimate is a genuine finite mixture, as the model claims
	projectSimplex(bestP, bestP);
	return { p: bestP, obj: best };
}

/**
 * Fit f_Z from the leave-one-out residuals of an LRE design.
 *
 * `eps` are the residuals; they are standardised by their own known inflation
 * factor √(n/(n−1)) before fitting and the estimate is rescaled afterwards,
 * mirroring §3.4.2's "the residuals are first divided by an estimate of the
 * scale parameter γ... the density estimate is then rescaled by γ̂".
 */
export function fitLreMd(
	eps: Float64Array,
	n: number,
	opts: LreMdOptions = DEFAULT_LRE_OPTIONS
): LreFit {
	// standardise: residual SD = γ·SD(Z)·√(n/(n−1)), and SD(Z) = 1 by assumption
	let mean = 0;
	for (let i = 0; i < eps.length; i++) mean += eps[i];
	mean /= eps.length;
	let v = 0;
	for (let i = 0; i < eps.length; i++) v += (eps[i] - mean) ** 2;
	const sdEps = Math.sqrt(v / (eps.length - 1));
	const gamma = sdEps / residualScale(n);
	const z = new Float64Array(eps.length);
	for (let i = 0; i < eps.length; i++) z[i] = eps[i] / gamma;

	// smoothed empirical characteristic function of the standardised residuals
	const m = opts.tPoints;
	const t = new Float64Array(m);
	const dt = (2 * opts.tMax) / (m - 1);
	for (let i = 0; i < m; i++) t[i] = -opts.tMax + i * dt;
	const h = 0.9 * residualScale(n) * Math.pow(eps.length, -0.2);
	const yRe = new Float64Array(m),
		yIm = new Float64Array(m);
	for (let i = 0; i < m; i++) {
		let sr = 0,
			si = 0;
		for (let k = 0; k < z.length; k++) {
			const a = t[i] * z[k];
			sr += Math.cos(a);
			si += Math.sin(a);
		}
		const damp = Math.exp(-0.5 * h * h * t[i] * t[i]) / z.length;
		yRe[i] = damp * sr;
		yIm[i] = damp * si;
	}

	// σ by k-fold cross-validated log-likelihood at a large fixed L — §3.3.4:
	// "The method for estimating σ in the LRE model is the same as in the
	// measurement error model."
	//
	// Minimising the discrepancy directly does not work, and it is worth saying
	// why: the metric measures the fit to the *observed* residual transform, and
	// a small σ buys a spiky mixture that tracks the empirical characteristic
	// function's own noise. Nothing in the metric penalises that. Cross-
	// validation does, because a spiky f̃_ε0 fitted on four folds assigns poor
	// likelihood to the fifth. The likelihood is available here for the same
	// reason it is in Chapter II — the residuals are observable and f̃_ε0 is
	// computable, just by inversion rather than in closed form.
	const muBig = componentMeansSym(opts.M, opts.lGrid[opts.lGrid.length - 1]);
	const folds: { train: Int32Array; test: Int32Array }[] = [];
	for (let f = 0; f < opts.folds; f++) {
		const te: number[] = [];
		const tr: number[] = [];
		for (let i = 0; i < z.length; i++) (i % opts.folds === f ? te : tr).push(i);
		folds.push({ train: Int32Array.from(tr), test: Int32Array.from(te) });
	}
	const ecfOn = (idx: Int32Array) => {
		const re = new Float64Array(m);
		const im = new Float64Array(m);
		for (let i = 0; i < m; i++) {
			let sr = 0;
			let si = 0;
			for (let k = 0; k < idx.length; k++) {
				const a = t[i] * z[idx[k]];
				sr += Math.cos(a);
				si += Math.sin(a);
			}
			const damp = Math.exp(-0.5 * h * h * t[i] * t[i]) / idx.length;
			re[i] = damp * sr;
			im[i] = damp * si;
		}
		return { re, im };
	};

	let bestSigma = opts.sigmaGrid[0];
	let bestLL = -Infinity;
	const sigmaCurve: { sigma: number; logLik: number }[] = [];
	for (const sigma of opts.sigmaGrid) {
		const tr = transforms(t, muBig, sigma, n);
		let total = 0;
		let counted = 0;
		for (const fold of folds) {
			const trainCf = ecfOn(fold.train);
			const { p } = solve(tr, trainCf.re, trainCf.im, muBig, n, opts.meanPenalty, opts.cvIters);
			const dens = inducedResidualDensity(p, muBig, sigma, n);
			for (let k = 0; k < fold.test.length; k++) {
				total += Math.log(Math.max(dens(z[fold.test[k]]), 1e-12));
				counted++;
			}
		}
		const ll = total / counted;
		sigmaCurve.push({ sigma, logLik: ll });
		if (ll > bestLL) {
			bestLL = ll;
			bestSigma = sigma;
		}
	}

	const elbow: { L: number; metric: number }[] = [];
	const fits = new Map<number, Float64Array>();
	for (const L of opts.lGrid) {
		const mu = componentMeansSym(opts.M, L);
		const tr = transforms(t, mu, bestSigma, n);
		const { p, obj } = solve(tr, yRe, yIm, mu, n, opts.meanPenalty, opts.iters);
		elbow.push({ L, metric: (obj * dt) / (2 * Math.PI) });
		fits.set(L, p);
	}
	let floor = Infinity,
		ceil = -Infinity;
	for (const e of elbow) {
		if (e.metric < floor) floor = e.metric;
		if (e.metric > ceil) ceil = e.metric;
	}
	const threshold = floor + opts.elbowTol * (ceil - floor);
	let bestL = opts.lGrid[opts.lGrid.length - 1];
	for (const e of elbow) {
		if (e.metric <= threshold) {
			bestL = e.L;
			break;
		}
	}

	// rescale back: X ~ Σ p_j N(μ_j, σ²) on the standardised axis becomes
	// Σ p_j N(γμ_j, (γσ)²) on the original one
	const muStd = componentMeansSym(opts.M, bestL);
	const mu = new Float64Array(bestL);
	for (let j = 0; j < bestL; j++) mu[j] = gamma * muStd[j];
	return {
		p: fits.get(bestL)!,
		mu,
		sigma: gamma * bestSigma,
		L: bestL,
		metric: elbow.find((e) => e.L === bestL)!.metric,
		gamma,
		elbow
	};
}
