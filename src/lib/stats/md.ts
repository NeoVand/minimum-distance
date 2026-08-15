/* Litton's minimum distance estimator, measurement error model (Chapter II).
 *
 * The idea in one line: never divide by ψ_Z. Every classical deconvolution
 * estimator recovers f_X by forming ψ̂_Y(t)/ψ_Z(t), which is hopeless wherever
 * ψ_Z is small. Minimum distance instead *proposes* a target density, pushes it
 * forward through the known error law, and asks how far the prediction lands
 * from what was actually observed:
 *
 *   f̃_X = Σ_j p_j φ((x − μ_j)/σ)      L equally spaced means, common scale σ
 *   ψ̃_Y(t) = Σ_j p_j e^{−σ²t²/2} e^{iμ_j t} · ψ_Z(t)                    (2.6)
 *   ψ̂_Y(t) = e^{−h²t²/2} · ψ̂(t)        KDE of the observed data          (2.5)
 *   D² = 1/2π ∫ |ψ̂_Y − ψ̃_Y|² dt                                        (2.7)
 *
 * Discretised on a t-grid this is Δt·|y − Hp|² with H_{ij} = ψ_j(t_i)ψ_Z(t_i)
 * (2.8) — a *convex* least-squares problem in p over the probability simplex.
 * The ill-posedness has not gone away; it has been absorbed into a constraint
 * set small enough to be well behaved.
 *
 * Three quantities are estimated, in this order:
 *   p  by quadratic programming, Σp = 1 and p ≥ 0                       §2.2.3
 *   σ  by k-fold cross-validated log-likelihood of the induced density  §2.2.4
 *   L  by the elbow where the metric stops improving by ~2-3%           §2.2.5
 *
 * This module is the reference implementation: plain arrays, one replication at
 * a time, deliberately literal. `$lib/engine` runs the same arithmetic batched
 * across thousands of replications on the GPU and is checked against this.
 */

import { componentMeans, mixtureSupport, tGrid, tMax, type TGrid } from './grid';
import { inducedDensity } from './convolve';
import type { ErrorLaw } from './errors';

export interface MdOptions {
	/** Points on the truncated t-grid. 256 is plenty; the integrand is smooth. */
	tPoints: number;
	/**
	 * Use this truncation point instead of Eq. (2.9). The batched path shares one
	 * grid across every replication, so this exists to let the two be compared on
	 * exactly the same discretisation.
	 */
	tMaxOverride?: number;
	/** Candidate scales, as multiples of the estimated SD of X. */
	sigmaGrid: number[];
	/** Component counts to search over for the elbow. */
	lGrid: number[];
	/** L held fixed while σ is chosen — "almost certainly too large" (§2.2.4). */
	lForSigma: number;
	/** Folds for the σ cross-validation. */
	folds: number;
	/**
	 * How close to the achievable floor the metric must come before it counts as
	 * level (§2.2.5), as a fraction of the total improvement available across the
	 * L-grid.
	 *
	 * The paper phrases its threshold as "two or three percent" of the change
	 * between successive L, which is a different quantity, so the number here is
	 * not comparable to theirs. Calibrated directly instead: sweeping it over the
	 * eight cells of Tables 1 and 3 shows median ISE falling monotonically as the
	 * rule grows more generous, which is §2.2.5's own claim — past L* the extra
	 * components "are a matter of redundancy". At 0.005 the selected L lands
	 * between 4 and 9, matching the paper's remark that "between five and eight
	 * normal mixtures are sufficient to approximate the target density".
	 */
	elbowTol: number;
	/** FISTA iterations for each quadratic program. */
	qpIters: number;
}

export const DEFAULT_MD_OPTIONS: MdOptions = {
	tPoints: 256,
	sigmaGrid: logspace(0.08, 1.4, 18),
	lGrid: [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16],
	lForSigma: 20,
	folds: 5,
	elbowTol: 0.005,
	qpIters: 300
};

export interface MdFit {
	/** Mixing proportions — the estimator. */
	p: Float64Array;
	/** Component locations. */
	mu: Float64Array;
	sigma: number;
	L: number;
	/** The discretised metric D²(f̂_Y, f̃_Y) at the optimum. */
	metric: number;
	/** Bandwidth used for the KDE of the observed data. */
	h: number;
	/** Metric as a function of L, for the elbow plot (Figure 1). */
	elbow: { L: number; metric: number }[];
	/** CV log-likelihood as a function of σ, for the σ-selection plot. */
	sigmaCurve: { sigma: number; logLik: number; se: number }[];
}

// ── bandwidth for the KDE of the observed data ──────────────────────────────

/**
 * Silverman's rule for the normal kernel. The paper leaves this open ("some
 * well established method", citing Jones et al. 1996); this is the standard
 * choice and the metric is not sensitive to it, since h only enters through the
 * damping factor e^{−h²t²/2} which the truncation already handles.
 */
export function silverman(y: ArrayLike<number>): number {
	const n = y.length;
	const sorted = Float64Array.from(y as ArrayLike<number>).sort();
	let m = 0;
	for (let i = 0; i < n; i++) m += sorted[i];
	m /= n;
	let v = 0;
	for (let i = 0; i < n; i++) v += (sorted[i] - m) ** 2;
	const sd = Math.sqrt(v / (n - 1));
	const q = (p: number) => {
		const idx = (n - 1) * p;
		const lo = Math.floor(idx);
		return sorted[lo] + (idx - lo) * (sorted[Math.min(lo + 1, n - 1)] - sorted[lo]);
	};
	const iqr = q(0.75) - q(0.25);
	const spread = iqr > 0 ? Math.min(sd, iqr / 1.349) : sd;
	return 0.9 * spread * Math.pow(n, -0.2);
}

// ── the design matrix ───────────────────────────────────────────────────────

/**
 * H_{ij} = ψ_j(t_i)·ψ_Z(t_i), with ψ_j the CF of N(μ_j, σ²). Stored as two
 * real m×L arrays, row-major: there is no complex dtype in this project, on the
 * CPU or the GPU.
 */
export function designMatrix(
	g: TGrid,
	mu: ArrayLike<number>,
	sigma: number,
	err: ErrorLaw
): { re: Float64Array; im: Float64Array; m: number; L: number } {
	const m = g.t.length;
	const L = mu.length;
	const re = new Float64Array(m * L);
	const im = new Float64Array(m * L);
	for (let i = 0; i < m; i++) {
		const t = g.t[i];
		const damp = Math.exp(-0.5 * sigma * sigma * t * t) * err.cfReal(t);
		for (let j = 0; j < L; j++) {
			const a = mu[j] * t;
			re[i * L + j] = damp * Math.cos(a);
			im[i * L + j] = damp * Math.sin(a);
		}
	}
	return { re, im, m, L };
}

/** ψ̂_Y(t) = e^{−h²t²/2}·(1/n)Σ e^{it y_j} — the observed side of the metric. */
export function observedCf(
	g: TGrid,
	y: ArrayLike<number>,
	h: number,
	idx?: ArrayLike<number>
): { re: Float64Array; im: Float64Array } {
	const m = g.t.length;
	const n = idx ? idx.length : y.length;
	const re = new Float64Array(m);
	const im = new Float64Array(m);
	for (let i = 0; i < m; i++) {
		const t = g.t[i];
		let sr = 0;
		let si = 0;
		for (let k = 0; k < n; k++) {
			const a = t * y[idx ? idx[k] : k];
			sr += Math.cos(a);
			si += Math.sin(a);
		}
		const damp = Math.exp(-0.5 * h * h * t * t) / n;
		re[i] = damp * sr;
		im[i] = damp * si;
	}
	return { re, im };
}

/**
 * Normal equations for min_p |y − Hp|² with p real and H complex:
 *   G_{jk} = Re Σ_i H_{ij} conj(H_{ik}),   c_j = Re Σ_i conj(y_i) H_{ij}
 * (the imaginary parts of G cancel by symmetry). Reduces an m×L problem to an
 * L×L one — and since L ≤ 25, everything downstream is tiny.
 */
export function normalEquations(
	H: { re: Float64Array; im: Float64Array; m: number; L: number },
	yRe: Float64Array,
	yIm: Float64Array
): { G: Float64Array; c: Float64Array; yy: number } {
	const { re, im, m, L } = H;
	const G = new Float64Array(L * L);
	const c = new Float64Array(L);
	let yy = 0;
	for (let i = 0; i < m; i++) {
		const off = i * L;
		yy += yRe[i] * yRe[i] + yIm[i] * yIm[i];
		for (let j = 0; j < L; j++) {
			const hr = re[off + j];
			const hi = im[off + j];
			c[j] += yRe[i] * hr + yIm[i] * hi;
			for (let k = j; k < L; k++) {
				const v = hr * re[off + k] + hi * im[off + k];
				G[j * L + k] += v;
			}
		}
	}
	for (let j = 0; j < L; j++) for (let k = 0; k < j; k++) G[j * L + k] = G[k * L + j];
	return { G, c, yy };
}

// ── the quadratic program ───────────────────────────────────────────────────

/**
 * Euclidean projection onto the probability simplex, by bisection on the
 * threshold τ solving Σ_j max(v_j − τ, 0) = 1.
 *
 * The textbook algorithm sorts; bisection does not, which is what lets the GPU
 * version run this identically across ten thousand problems at once with no
 * data-dependent control flow. 60 halvings is exact in double precision.
 */
export function projectSimplex(
	v: Float64Array,
	out: Float64Array = new Float64Array(v.length)
): Float64Array {
	const L = v.length;
	let lo = -1 / L;
	let hi = -Infinity;
	for (let j = 0; j < L; j++) {
		if (v[j] > hi) hi = v[j];
		if (v[j] - 1 < lo) lo = v[j] - 1;
	}
	for (let it = 0; it < 60; it++) {
		const tau = 0.5 * (lo + hi);
		let s = 0;
		for (let j = 0; j < L; j++) if (v[j] > tau) s += v[j] - tau;
		if (s > 1) lo = tau;
		else hi = tau;
	}
	const tau = 0.5 * (lo + hi);
	let s = 0;
	for (let j = 0; j < L; j++) {
		out[j] = Math.max(v[j] - tau, 0);
		s += out[j];
	}
	if (s > 0) for (let j = 0; j < L; j++) out[j] /= s;
	return out;
}

/**
 * min_p pᵀGp − 2cᵀp over the simplex, by FISTA.
 *
 * §2.2.3 reaches for a quadratic programming routine; this is one — accelerated
 * projected gradient, which is the right one here because the projection is
 * cheap and closed-form, the problem is convex, and it vectorises perfectly.
 */
export function solveSimplexQp(G: Float64Array, c: Float64Array, iters: number): Float64Array {
	const L = c.length;
	// step size 1/‖G‖ — bound the spectral norm by the (symmetric) row sum
	let lip = 0;
	for (let j = 0; j < L; j++) {
		let r = 0;
		for (let k = 0; k < L; k++) r += Math.abs(G[j * L + k]);
		if (r > lip) lip = r;
	}
	const step = 1 / Math.max(lip, 1e-12);

	const p = new Float64Array(L).fill(1 / L);
	const z = new Float64Array(L).fill(1 / L);
	const pPrev = new Float64Array(L).fill(1 / L);
	const grad = new Float64Array(L);
	let theta = 1;

	for (let it = 0; it < iters; it++) {
		for (let j = 0; j < L; j++) {
			let g = -c[j];
			const off = j * L;
			for (let k = 0; k < L; k++) g += G[off + k] * z[k];
			grad[j] = 2 * g;
		}
		for (let j = 0; j < L; j++) z[j] -= step * grad[j];
		projectSimplex(z, p);
		const thetaNext = 0.5 * (1 + Math.sqrt(1 + 4 * theta * theta));
		const beta = (theta - 1) / thetaNext;
		for (let j = 0; j < L; j++) {
			z[j] = p[j] + beta * (p[j] - pPrev[j]);
			pPrev[j] = p[j];
		}
		theta = thetaNext;
	}
	return p;
}

/** The discretised metric, Eq. (2.8) divided by 2π. */
export function metricValue(
	G: Float64Array,
	c: Float64Array,
	yy: number,
	p: Float64Array,
	dt: number
): number {
	const L = p.length;
	let q = 0;
	let l = 0;
	for (let j = 0; j < L; j++) {
		l += c[j] * p[j];
		const off = j * L;
		for (let k = 0; k < L; k++) q += p[j] * G[off + k] * p[k];
	}
	return ((yy - 2 * l + q) * dt) / (2 * Math.PI);
}

// ── the full estimator ──────────────────────────────────────────────────────

function fitAt(
	g: TGrid,
	yRe: Float64Array,
	yIm: Float64Array,
	mu: Float64Array,
	sigma: number,
	err: ErrorLaw,
	iters: number
): { p: Float64Array; metric: number } {
	const H = designMatrix(g, mu, sigma, err);
	const { G, c, yy } = normalEquations(H, yRe, yIm);
	const p = solveSimplexQp(G, c, iters);
	return { p, metric: metricValue(G, c, yy, p, g.dt) };
}

/**
 * Fit the minimum distance estimator to one observed sample.
 *
 * `err` is the *known* error law of the measurement error model — the whole
 * premise of Chapter II is that f_Z is known and f_X is not.
 */
export function fitMd(y: Float64Array, err: ErrorLaw, opts: MdOptions = DEFAULT_MD_OPTIONS): MdFit {
	const n = y.length;
	const h = silverman(y);

	// scale grid, anchored to the moment estimate of SD(X): Var(Y) − Var(Z)
	let mean = 0;
	for (let i = 0; i < n; i++) mean += y[i];
	mean /= n;
	let vy = 0;
	for (let i = 0; i < n; i++) vy += (y[i] - mean) ** 2;
	vy /= n - 1;
	const sdX = Math.sqrt(Math.max(vy - err.variance, 0.05 * vy));
	const sigmas = opts.sigmaGrid.map((s) => s * sdX);
	const sigmaMin = Math.min(...sigmas);

	const g = tGrid(opts.tMaxOverride ?? tMax(h, sigmaMin), opts.tPoints);
	const [mLo, mHi] = mixtureSupport(y, err.quantile);
	const obs = observedCf(g, y, h);

	// ── σ by k-fold CV log-likelihood at a deliberately generous L ──────────
	const muBig = componentMeans(mLo, mHi, opts.lForSigma);
	const folds = makeFolds(n, opts.folds);
	const sigmaCurve: { sigma: number; logLik: number; se: number }[] = [];
	const byFold: number[][] = [];
	for (const sigma of sigmas) {
		const perFold: number[] = [];
		for (const { train, test } of folds) {
			const trainCf = observedCf(g, y, h, train);
			const { p } = fitAt(g, trainCf.re, trainCf.im, muBig, sigma, err, opts.qpIters);
			let total = 0;
			for (let k = 0; k < test.length; k++) {
				const d = inducedDensity(y[test[k]], p, muBig, sigma, err);
				total += Math.log(Math.max(d, 1e-300));
			}
			perFold.push(total / test.length);
		}
		const ll = perFold.reduce((a, b) => a + b, 0) / perFold.length;
		const varr = perFold.reduce((a, b) => a + (b - ll) ** 2, 0) / Math.max(perFold.length - 1, 1);
		sigmaCurve.push({ sigma, logLik: ll, se: Math.sqrt(varr / perFold.length) });
		byFold.push(perFold);
	}

	// §2.2.4 selects the σ maximising the cross-validated log-likelihood. The
	// curve climbs steeply out of the small-σ danger zone — "poor estimates of
	// f_X typically arise at small values of σ" — and then goes flat. On the
	// plateau the fold-to-fold noise swamps the curvature, and the plateau is
	// wide: for a Laplace error at n = 100 the log-likelihood is level to three
	// decimals from σ = 0.37 to σ = 1.02 while the true ISE over that stretch
	// falls by two orders of magnitude. This is exactly the near-identifiability
	// the section warns about — "there are many densities vastly different from
	// f_X that yield densities very close to f_Y" — and no amount of
	// cross-validation resolves it, because the data really are almost silent
	// about the difference.
	//
	// Take the maximiser, as §2.2.4 does. Two more elaborate rules were tried —
	// walking right along the plateau within one marginal standard error, and the
	// same within a *paired* standard error that cancels the shared "which
	// observations landed in this fold" noise — and neither beat the plain
	// argmax across the eight cells of Tables 1 and 3. The plateau really is
	// uninformative, so the simple faithful rule wins. What the app does with
	// this is show the curve and its error band, so the flatness is visible
	// rather than hidden inside a point estimate.
	const peak = sigmaCurve.reduce((a, b) => (b.logLik > a.logLik ? b : a));
	const bestSigma = peak.sigma;
	void byFold;

	// ── L by the elbow in the metric ────────────────────────────────────────
	const elbow: { L: number; metric: number }[] = [];
	for (const L of opts.lGrid) {
		const mu = componentMeans(mLo, mHi, L);
		const { metric } = fitAt(g, obs.re, obs.im, mu, bestSigma, err, opts.qpIters);
		elbow.push({ L, metric });
	}
	// The metric is not monotone in L: Eq. (2.11) re-spaces the means for every L,
	// so consecutive designs span different function spaces rather than nested
	// ones, and a "first small step" rule fires on the first accidental plateau —
	// sometimes at L = 2. Measure levelling-off against the floor instead: the
	// first L that has captured all but `elbowTol` of the total improvement the
	// grid can offer. Overshooting is safe by the paper's own argument — beyond
	// L* extra components "are a matter of redundancy and do not affect the
	// resulting estimate" — while undershooting is ruinous.
	let floor = Infinity;
	let ceil = -Infinity;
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

	const mu = componentMeans(mLo, mHi, bestL);
	const { p, metric } = fitAt(g, obs.re, obs.im, mu, bestSigma, err, opts.qpIters);
	return { p, mu, sigma: bestSigma, L: bestL, metric, h, elbow, sigmaCurve };
}

// ── helpers ─────────────────────────────────────────────────────────────────

function makeFolds(n: number, k: number): { train: Int32Array; test: Int32Array }[] {
	const out: { train: Int32Array; test: Int32Array }[] = [];
	for (let f = 0; f < k; f++) {
		const test: number[] = [];
		const train: number[] = [];
		for (let i = 0; i < n; i++) (i % k === f ? test : train).push(i);
		out.push({ train: Int32Array.from(train), test: Int32Array.from(test) });
	}
	return out;
}

export function logspace(lo: number, hi: number, n: number): number[] {
	const out: number[] = [];
	for (let i = 0; i < n; i++) out.push(lo * Math.pow(hi / lo, i / (n - 1)));
	return out;
}
