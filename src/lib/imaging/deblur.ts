/* The dissertation's argument, in two dimensions.
 *
 * An image on a grid is a non-negative field that sums to one — a density. A
 * known blur is a known error law. So the measurement error model of Chapter II
 * lifts to a picture with nothing changed but the number of axes:
 *
 *     observed = truth ⊛ psf + noise
 *
 * and the four estimators here are the same four arguments the page has already
 * made in one dimension:
 *
 *   inverse    divide by the transform of the blur, exactly as Act I warns you
 *              not to. The blur's transform decays to nothing and the noise
 *              does not, so the quotient is noise.
 *   wiener     the same division, damped — the regularisation every practical
 *              Fourier method needs, and the direct analogue of a deconvoluting
 *              kernel's bandwidth. Cutting off the amplification costs the fine
 *              detail and rings at every edge.
 *   lucy       Richardson–Lucy: multiplicative, non-negative, the classic. Its
 *              likelihood is Poisson, so under Gaussian noise it is solving the
 *              wrong problem, and its only tuning knob is when to stop.
 *   minimum    Litton's estimator. Least squares against the *forward* model,
 *   distance   subject to non-negativity and fixed total mass. Nothing is ever
 *              divided, and the answer is a density by construction — which in
 *              a picture means it cannot ring, because ringing is negative
 *              light.
 *
 * All of it runs in the worker on plain Float64Arrays. The grids are small
 * enough that the honest, readable implementation is also fast enough.
 */

import { fft2 } from './fft';

export interface DeblurRequest {
	/** The truth, n × n, non-negative, already normalised to sum 1. */
	truth: Float64Array;
	n: number;
	/** Standard deviation of the Gaussian point spread function, in pixels. */
	psf: number;
	/** Noise standard deviation, as a fraction of the blurred image's peak. */
	noise: number;
	seed: number;
}

export interface DeblurPanel {
	image: Float64Array;
	/** Root mean squared error against the truth. */
	rmse: number;
	/** Share of the grid the estimate drives below zero — light that is not there. */
	negative: number;
	ms: number;
}

export interface DeblurResult {
	n: number;
	truth: Float64Array;
	observed: Float64Array;
	inverse: DeblurPanel;
	wiener: DeblurPanel;
	lucy: DeblurPanel;
	minimum: DeblurPanel;
}

/** One-dimensional Gaussian weights, normalised, truncated at four sigma. */
function kernel1(sigma: number) {
	const r = Math.max(1, Math.ceil(4 * sigma));
	const k = new Float64Array(2 * r + 1);
	let sum = 0;
	for (let i = -r; i <= r; i++) {
		k[i + r] = Math.exp((-0.5 * i * i) / (sigma * sigma));
		sum += k[i + r];
	}
	for (let i = 0; i < k.length; i++) k[i] /= sum;
	return { k, r };
}

/**
 * Separable Gaussian blur with wrap-around edges.
 *
 * Circular, not clamped, because the Fourier estimators are circular whether
 * they like it or not — matching the forward model to them is what makes the
 * comparison about the estimators rather than about who handles a boundary.
 */
export function blur(src: Float64Array, n: number, sigma: number, out?: Float64Array) {
	const { k, r } = kernel1(sigma);
	const tmp = scratch(n);
	const dst = out ?? new Float64Array(n * n);
	// The interior is split out from the two wrapping bands so the hot loop —
	// which runs a few hundred times per fit, over a quarter of a million pixels
	// — carries no modulo at all. It is the same arithmetic, three times faster.
	for (let y = 0; y < n; y++) {
		const row = y * n;
		for (let x = 0; x < r; x++) {
			let s = 0;
			for (let i = -r; i <= r; i++) s += k[i + r] * src[row + ((x + i + n) % n)];
			tmp[row + x] = s;
		}
		for (let x = r; x < n - r; x++) {
			let s = 0;
			for (let i = -r; i <= r; i++) s += k[i + r] * src[row + x + i];
			tmp[row + x] = s;
		}
		for (let x = n - r; x < n; x++) {
			let s = 0;
			for (let i = -r; i <= r; i++) s += k[i + r] * src[row + ((x + i) % n)];
			tmp[row + x] = s;
		}
	}
	for (let y = 0; y < n; y++) {
		const row = y * n;
		if (y >= r && y < n - r) {
			const base = (y - r) * n;
			for (let x = 0; x < n; x++) {
				let s = 0;
				for (let i = 0; i <= 2 * r; i++) s += k[i] * tmp[base + i * n + x];
				dst[row + x] = s;
			}
		} else {
			for (let x = 0; x < n; x++) {
				let s = 0;
				for (let i = -r; i <= r; i++) s += k[i + r] * tmp[((y + i + n) % n) * n + x];
				dst[row + x] = s;
			}
		}
	}
	return dst;
}

/* One scratch plane, reused. At 512² a fresh Float64Array per blur is two
   megabytes handed to the collector several hundred times a fit. */
let pad = new Float64Array(0);
function scratch(n: number) {
	if (pad.length !== n * n) pad = new Float64Array(n * n);
	return pad;
}

/** The blur's transform, centred at the origin so it is real and even. */
function psfSpectrum(n: number, sigma: number) {
	const re = new Float64Array(n * n);
	const im = new Float64Array(n * n);
	const { k, r } = kernel1(sigma);
	for (let dy = -r; dy <= r; dy++)
		for (let dx = -r; dx <= r; dx++)
			re[((dy + n) % n) * n + ((dx + n) % n)] = k[dy + r] * k[dx + r];
	fft2(re, im, n, -1);
	return { re, im };
}

function metrics(est: Float64Array, truth: Float64Array, ms: number): DeblurPanel {
	let se = 0;
	let neg = 0;
	for (let i = 0; i < est.length; i++) {
		const d = est[i] - truth[i];
		se += d * d;
		if (est[i] < -1e-12) neg++;
	}
	return { image: est, rmse: Math.sqrt(se / est.length), negative: neg / est.length, ms };
}

/** Divide, and take what you get. */
function inverseFilter(obs: Float64Array, n: number, sigma: number) {
	const t0 = performance.now();
	const re = Float64Array.from(obs);
	const im = new Float64Array(n * n);
	fft2(re, im, n, -1);
	const H = psfSpectrum(n, sigma);
	// The divisor is floored six orders below its own peak. Not to be kind: a
	// Gaussian's transform underflows to *exactly* zero in float64 well inside
	// the grid, and dividing by that gives infinities that cancel to NaN in the
	// return transform — a crash rather than a picture. Six orders of
	// amplification is already far more than the noise can survive, which is the
	// thing the panel is here to show.
	let hMax = 0;
	for (let i = 0; i < H.re.length; i++) hMax = Math.max(hMax, Math.abs(H.re[i]));
	const floor = hMax * 1e-6;
	for (let i = 0; i < re.length; i++) {
		const raw = H.re[i];
		const h = Math.abs(raw) < floor ? floor * (raw < 0 ? -1 : 1) : raw;
		re[i] /= h;
		im[i] /= h;
	}
	fft2(re, im, n, 1);
	return { image: re, ms: performance.now() - t0 };
}

/** The same division, damped. */
function wiener(obs: Float64Array, n: number, sigma: number, lambda: number) {
	const t0 = performance.now();
	const re = Float64Array.from(obs);
	const im = new Float64Array(n * n);
	fft2(re, im, n, -1);
	const H = psfSpectrum(n, sigma);
	for (let i = 0; i < re.length; i++) {
		const h = H.re[i];
		const g = h / (h * h + lambda);
		re[i] *= g;
		im[i] *= g;
	}
	fft2(re, im, n, 1);
	return { image: re, ms: performance.now() - t0 };
}

/** Richardson–Lucy: multiplicative, non-negative, Poisson at heart. */
function lucy(obs: Float64Array, n: number, sigma: number, iters: number) {
	const t0 = performance.now();
	const N = n * n;
	const f = new Float64Array(N);
	let mean = 0;
	for (let i = 0; i < N; i++) mean += obs[i];
	mean /= N;
	f.fill(Math.max(mean, 1e-9));
	const conv = new Float64Array(N);
	const ratio = new Float64Array(N);
	for (let it = 0; it < iters; it++) {
		blur(f, n, sigma, conv);
		for (let i = 0; i < N; i++) ratio[i] = obs[i] / Math.max(conv[i], 1e-9);
		const back = blur(ratio, n, sigma);
		for (let i = 0; i < N; i++) f[i] = Math.max(0, f[i] * back[i]);
	}
	return { image: f, ms: performance.now() - t0 };
}

/**
 * Minimum distance: least squares against the forward model, on the simplex.
 *
 * FISTA with a projection onto {p ≥ 0, Σp = mass} after every step — the same
 * projection, and the same accelerated gradient scheme, the one-dimensional
 * estimator uses on the GPU. The Lipschitz constant of a normalised blur is 1,
 * because the operator is an averaging kernel, so the step is simply 1.
 */
function minimumDistance(obs: Float64Array, n: number, sigma: number, iters: number) {
	const t0 = performance.now();
	const N = n * n;
	let mass = 0;
	for (let i = 0; i < N; i++) mass += obs[i];

	let p = new Float64Array(N).fill(mass / N);
	const z = Float64Array.from(p);
	let theta = 1;
	const grad = new Float64Array(N);
	const pred = new Float64Array(N);

	for (let it = 0; it < iters; it++) {
		blur(z, n, sigma, pred);
		for (let i = 0; i < N; i++) pred[i] -= obs[i];
		blur(pred, n, sigma, grad); // the blur is symmetric, so Kᵀ = K
		const next = new Float64Array(N);
		for (let i = 0; i < N; i++) next[i] = z[i] - grad[i];
		projectSimplex(next, mass);
		const t1 = (1 + Math.sqrt(1 + 4 * theta * theta)) / 2;
		const beta = (theta - 1) / t1;
		for (let i = 0; i < N; i++) z[i] = next[i] + beta * (next[i] - p[i]);
		p = next;
		theta = t1;
	}
	return { image: p, ms: performance.now() - t0 };
}

/** Euclidean projection onto {x ≥ 0, Σx = mass}, by the sorted-threshold rule. */
function projectSimplex(x: Float64Array, mass: number) {
	const s = Float64Array.from(x).sort();
	// descending scan of the sorted values
	let cum = 0;
	let tau = 0;
	for (let i = 0; i < s.length; i++) {
		const v = s[s.length - 1 - i];
		cum += v;
		const t = (cum - mass) / (i + 1);
		if (t < v) tau = t;
		else break;
	}
	for (let i = 0; i < x.length; i++) x[i] = Math.max(0, x[i] - tau);
}

/** xoshiro-free: a small deterministic normal generator, adequate for pixels. */
function noiseField(N: number, sd: number, seed: number) {
	const out = new Float64Array(N);
	let s = seed >>> 0 || 1;
	const u = () => {
		s ^= s << 13;
		s >>>= 0;
		s ^= s >> 17;
		s ^= s << 5;
		s >>>= 0;
		return (s >>> 8) / 16777216;
	};
	for (let i = 0; i < N; i += 2) {
		const r = Math.sqrt(-2 * Math.log(Math.max(u(), 1e-12)));
		const a = 2 * Math.PI * u();
		out[i] = sd * r * Math.cos(a);
		if (i + 1 < N) out[i + 1] = sd * r * Math.sin(a);
	}
	return out;
}

/* 120 projected-gradient steps.
 *
 * Measured on a 512² field: the fit is converged by about fifty — RMSE against
 * the truth moves by under two per cent between fifty and a hundred and forty,
 * and what movement there is goes the wrong way, which is ordinary
 * semi-convergence of least squares against noisy data. A hundred and twenty is
 * chosen for the definition rather than the score: the estimator *is* the
 * constrained minimiser, and stopping early to flatter it would be exactly the
 * oracle move this page criticises elsewhere.
 */
const ITERS = 120;

export function runDeblur(req: DeblurRequest): DeblurResult {
	const { truth, n, psf, seed } = req;
	const observed = blur(truth, n, psf);
	let peak = 0;
	for (let i = 0; i < observed.length; i++) if (observed[i] > peak) peak = observed[i];
	const noise = noiseField(n * n, req.noise * peak, seed);
	for (let i = 0; i < observed.length; i++) observed[i] += noise[i];

	// The damping is set from the noise the reader dialled in, which is the
	// generous reading of Wiener: it is being told the answer to the one
	// question a real analyst would have to guess.
	const lambda = Math.max(1e-8, (req.noise * req.noise) / 0.02);

	const inv = inverseFilter(observed, n, psf);
	const wie = wiener(observed, n, psf, lambda);
	const rl = lucy(observed, n, psf, 60);
	const md = minimumDistance(observed, n, psf, ITERS);

	return {
		n,
		truth,
		observed,
		inverse: metrics(inv.image, truth, inv.ms),
		wiener: metrics(wie.image, truth, wie.ms),
		lucy: metrics(rl.image, truth, rl.ms),
		minimum: metrics(md.image, truth, md.ms)
	};
}
