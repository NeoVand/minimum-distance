/* The whole measurement error study, staged across host and device.
 *
 * The split is deliberate and it is the honest one:
 *
 *   host    drawing the samples — seeded, reproducible, and cheap; and the
 *           cross-validated likelihood, which needs erfcx for the Laplace
 *           convolution and has no device implementation
 *   device  the ten thousand constrained least-squares fits, the mixture
 *           evaluations, and the ISE integrals — everything that is the same
 *           arithmetic repeated across a batch
 *
 * The estimator is identical to the reference in `$lib/stats/md.ts`, which is
 * what makes the speed claim checkable rather than merely asserted: run both,
 * compare the ISE vectors replication by replication.
 *
 * ── why this cell arrives all at once ──────────────────────────────────────
 *
 * Handing the replications back in slices, so the band could be drawn from
 * twenty fits and then forty, was tried and measured: warm-for-warm it cost
 * 1.8s → 6.5s on wasm and 3.7s → 12s on WebGPU, about four times over. Nothing
 * about the arithmetic objects to it — every stage below is independent across
 * the batch axis — but the run is dispatch-bound, not compute-bound. Each pass
 * issues roughly two hundred kernel launches (five folds and twelve component
 * counts, each twelve FISTA blocks) and the batch size barely moves any of
 * them, so four slices means four times the launches for the same work.
 *
 * The random effects cell in Chapter III is a plain host loop and pays nothing
 * to be progressive, so that one is. This one is not worth four times its
 * runtime, and it is fast enough not to need it.
 */

import { numpy as np, type Array as JaxArray } from '@jax-js/jax';
import {
	makeFistaBlock,
	computeBases,
	systemFromBases,
	solveBatch,
	metricBatch,
	toeplitzSelector
} from './md-gpu';
import { DEFAULT_MD_OPTIONS, silverman, type MdOptions } from '$lib/stats/md';
import { mixtureSupport, tMax } from '$lib/stats/grid';
import { inducedDensity } from '$lib/stats/convolve';
import { dkdeOnGrid, pluginBandwidth } from '$lib/stats/dkde';
import { makeError, type ErrorLaw } from '$lib/stats/errors';
import { TARGETS, DEFAULT_NSR } from '$lib/stats/densities';
import { Rng } from '$lib/stats/rng';
import type { StudyRequest, StudyResult, StudyProgress } from './protocol';

const FISTA_BLOCK = 25;

export interface GpuContext {
	block: ReturnType<typeof makeFistaBlock>;
	blockSteps: number;
	device: string;
	/** Set by the parity test so the reference can be run on the same grid. */
	lastGrid?: { tmax: number; m: number };
}

export function makeContext(device: string): GpuContext {
	return { block: makeFistaBlock(FISTA_BLOCK), blockSteps: FISTA_BLOCK, device };
}

/** Per-replication quantities computed on the host before anything goes to device. */
interface Prepared {
	y: Float64Array[];
	h: Float64Array;
	sdX: Float64Array;
	lo: Float64Array;
	hi: Float64Array;
}

function prepare(spec: StudyRequest, err: ErrorLaw): Prepared {
	const target = TARGETS[spec.density];
	const R = spec.replications;
	const y: Float64Array[] = [];
	const h = new Float64Array(R);
	const sdX = new Float64Array(R);
	const lo = new Float64Array(R);
	const hi = new Float64Array(R);
	for (let r = 0; r < R; r++) {
		const rng = new Rng(spec.seed + r * 7919);
		const yr = new Float64Array(spec.n);
		for (let i = 0; i < spec.n; i++) yr[i] = target.sample(rng) + err.sample(rng);
		y.push(yr);
		h[r] = silverman(yr);
		let m = 0;
		for (let i = 0; i < spec.n; i++) m += yr[i];
		m /= spec.n;
		let v = 0;
		for (let i = 0; i < spec.n; i++) v += (yr[i] - m) ** 2;
		v /= spec.n - 1;
		sdX[r] = Math.sqrt(Math.max(v - err.variance, 0.05 * v));
		const [a, b] = mixtureSupport(yr, err.quantile);
		lo[r] = a;
		hi[r] = b;
	}
	return { y, h, sdX, lo, hi };
}

/**
 * Smoothed empirical characteristic functions, on device.
 *
 * `mask` is [R, n] with 1 for observations included in this fit and 0 for those
 * held out, which is how the K training folds are expressed without ragged
 * shapes: every fold is the same [R, n] multiply, and the divisor is the row
 * sum. Ragged batches are the one thing that would break the whole approach.
 */
function ecf(
	tArr: JaxArray, // [m]
	yArr: JaxArray, // [R, n]
	hArr: JaxArray, // [R, 1]
	mask: JaxArray | null,
	R: number,
	n: number,
	m: number
): { re: JaxArray; im: JaxArray; yy: JaxArray } {
	// phase[r, i, k] = t_i · y[r, k]
	const phase = np.matmul(tArr.ref.reshape([1, m, 1]), yArr.reshape([R, 1, n])); // [R, m, n]
	const wRow = mask ? mask.ref.reshape([R, 1, n]) : null;
	const cosS = wRow ? np.sum(np.cos(phase.ref).mul(wRow.ref), -1) : np.sum(np.cos(phase.ref), -1); // [R, m]
	const sinS = wRow ? np.sum(np.sin(phase).mul(wRow), -1) : np.sum(np.sin(phase), -1);
	const count = mask ? np.sum(mask, -1, { keepdims: true }) : np.full([R, 1], n);
	const damp = np.exp(np.square(tArr.reshape([1, m])).mul(np.square(hArr).mul(-0.5))).div(count); // [R, m]
	const re = cosS.mul(damp.ref);
	const im = sinS.mul(damp);
	const yy = np.sum(np.square(re.ref).add(np.square(im.ref)), -1); // [R]
	return { re, im, yy };
}

function median(v: Float64Array): number {
	const s = Float64Array.from(v).sort();
	return s[Math.floor(s.length / 2)];
}

/** What the device batch produces: the chosen scale, the chosen L, and the fits. */
interface Fitted {
	sigma: Float64Array;
	L: Int32Array;
	idx: Int32Array;
	pByL: Float64Array[];
	solves: number;
}

/**
 * σ and L for the whole batch of replications.
 *
 * Everything here is per-replication; the batch axis is a convenience, not a
 * coupling. Only the t-grid is shared, and it is handed in from outside.
 */
async function fitBatch(
	prep: Prepared,
	R: number,
	n: number,
	err: ErrorLaw,
	opts: MdOptions,
	ctx: GpuContext,
	grid: { tmax: number; m: number }
): Promise<Fitted> {
	const K = opts.folds;
	const S = opts.sigmaGrid.length;
	const m = grid.m;
	let solves = 0;

	const tHost = new Float32Array(m);
	const dt = (2 * grid.tmax) / (m - 1);
	for (let i = 0; i < m; i++) tHost[i] = -grid.tmax + i * dt;
	const psiZHost = new Float32Array(m);
	for (let i = 0; i < m; i++) psiZHost[i] = err.cfReal(tHost[i]);

	const tArr = np.array(tHost);
	const psiZ = np.array(psiZHost);

	const yFlat = new Float32Array(R * n);
	for (let r = 0; r < R; r++) for (let i = 0; i < n; i++) yFlat[r * n + i] = prep.y[r][i];
	const yArr = np.array(yFlat).reshape([R, n]);
	const hArr = np.array(Float32Array.from(prep.h)).reshape([R, 1]);

	const Lbig = opts.lForSigma;
	const ohBig = toeplitzSelector(Lbig);

	// ── σ by cross-validated log-likelihood ────────────────────────────────
	// w[r, s, i] = exp(−σ_{rs}² t_i²/2)·ψ_Z(t_i)
	const sigmaHost = new Float32Array(R * S);
	for (let r = 0; r < R; r++)
		for (let s = 0; s < S; s++) sigmaHost[r * S + s] = opts.sigmaGrid[s] * prep.sdX[r];
	const sigmaRS = np.array(sigmaHost).reshape([R, S, 1]);
	const wRS = np
		.exp(
			np
				.square(tArr.ref.reshape([1, 1, m]))
				.mul(np.square(sigmaRS))
				.mul(-0.5)
		)
		.mul(psiZ.ref.reshape([1, 1, m])); // [R, S, m]

	const muBigHost = new Float32Array(R * Lbig);
	const deltaBigHost = new Float32Array(R);
	for (let r = 0; r < R; r++) {
		const step = (prep.hi[r] - prep.lo[r]) / (Lbig + 1);
		deltaBigHost[r] = step;
		for (let j = 0; j < Lbig; j++) muBigHost[r * Lbig + j] = prep.lo[r] + (j + 1) * step;
	}
	const muBig = np.array(muBigHost).reshape([R, Lbig]);
	const deltaBig = np.array(deltaBigHost).reshape([R, 1]);

	// One fold at a time: the batch is R·S problems, and folds run sequentially
	// so peak memory stays at one fold's worth.
	const pFolds: Float64Array[] = [];
	for (let k = 0; k < K; k++) {
		const maskHost = new Float32Array(R * n);
		for (let r = 0; r < R; r++)
			for (let i = 0; i < n; i++) maskHost[r * n + i] = i % K === k ? 0 : 1;
		const mask = np.array(maskHost).reshape([R, n]);
		const fold = ecf(tArr.ref, yArr.ref, hArr.ref, mask, R, n, m);
		fold.yy.dispose();
		const bases = computeBases(tArr.ref, muBig.ref, deltaBig.ref, fold.re, fold.im, Lbig, m);
		const { G, c } = systemFromBases(bases.A, bases.C, wRS.ref, Lbig, ohBig.ref);
		const p = solveBatch(G, c, ctx.block, Math.ceil(opts.qpIters / ctx.blockSteps));
		solves += R * S;
		pFolds.push(Float64Array.from(await p.data()));
	}

	// score the folds on the host — the induced density needs erfcx
	const chosenSigma = new Float64Array(R);
	for (let r = 0; r < R; r++) {
		const mu = new Float64Array(Lbig);
		const step = (prep.hi[r] - prep.lo[r]) / (Lbig + 1);
		for (let j = 0; j < Lbig; j++) mu[j] = prep.lo[r] + (j + 1) * step;
		let bestLL = -Infinity;
		let best = opts.sigmaGrid[0] * prep.sdX[r];
		for (let s = 0; s < S; s++) {
			const sigma = opts.sigmaGrid[s] * prep.sdX[r];
			let total = 0;
			let counted = 0;
			for (let k = 0; k < K; k++) {
				const p = pFolds[k].subarray((r * S + s) * Lbig, (r * S + s) * Lbig + Lbig);
				for (let i = k; i < n; i += K) {
					total += Math.log(Math.max(inducedDensity(prep.y[r][i], p, mu, sigma, err), 1e-300));
					counted++;
				}
			}
			const ll = total / counted;
			if (ll > bestLL) {
				bestLL = ll;
				best = sigma;
			}
		}
		chosenSigma[r] = best;
	}

	wRS.dispose();
	muBig.dispose();
	deltaBig.dispose();
	ohBig.dispose();

	// ── L by the elbow, keeping every fit so the winner is already computed ──
	const full = ecf(tArr.ref, yArr.ref, hArr.ref, null, R, n, m);
	const sigmaArr = np.array(Float32Array.from(chosenSigma)).reshape([R, 1, 1]);
	const wR = np
		.exp(
			np
				.square(tArr.ref.reshape([1, 1, m]))
				.mul(np.square(sigmaArr))
				.mul(-0.5)
		)
		.mul(psiZ.reshape([1, 1, m])); // [R, 1, m]

	const metricByL: Float64Array[] = [];
	const pByL: Float64Array[] = [];
	for (let li = 0; li < opts.lGrid.length; li++) {
		const L = opts.lGrid[li];
		const muHost = new Float32Array(R * L);
		const deltaHost = new Float32Array(R);
		for (let r = 0; r < R; r++) {
			const step = (prep.hi[r] - prep.lo[r]) / (L + 1);
			deltaHost[r] = step;
			for (let j = 0; j < L; j++) muHost[r * L + j] = prep.lo[r] + (j + 1) * step;
		}
		const oh = toeplitzSelector(L);
		const bases = computeBases(
			tArr.ref,
			np.array(muHost).reshape([R, L]),
			np.array(deltaHost).reshape([R, 1]),
			full.re.ref,
			full.im.ref,
			L,
			m
		);
		const { G, c } = systemFromBases(bases.A, bases.C, wR.ref, L, oh);
		const p = solveBatch(G.ref, c.ref, ctx.block, Math.ceil(opts.qpIters / ctx.blockSteps));
		solves += R;
		const metric = metricBatch(G, c, full.yy.ref, p.ref, dt);
		metricByL.push(Float64Array.from(await metric.data()));
		pByL.push(Float64Array.from(await p.data()));
	}
	wR.dispose();
	full.re.dispose();
	full.im.dispose();
	full.yy.dispose();
	tArr.dispose();
	yArr.dispose();
	hArr.dispose();

	const chosenL = new Int32Array(R);
	const chosenIdx = new Int32Array(R);
	for (let r = 0; r < R; r++) {
		let floor = Infinity;
		let ceil = -Infinity;
		for (let li = 0; li < opts.lGrid.length; li++) {
			const v = metricByL[li][r];
			if (v < floor) floor = v;
			if (v > ceil) ceil = v;
		}
		const threshold = floor + opts.elbowTol * (ceil - floor);
		let pick = opts.lGrid.length - 1;
		for (let li = 0; li < opts.lGrid.length; li++) {
			if (metricByL[li][r] <= threshold) {
				pick = li;
				break;
			}
		}
		chosenIdx[r] = pick;
		chosenL[r] = opts.lGrid[pick];
	}

	return { sigma: chosenSigma, L: chosenL, idx: chosenIdx, pByL, solves };
}

/** The x-grid every estimate is drawn and scored on. */
function scoringGrid(spec: StudyRequest) {
	const target = TARGETS[spec.density];
	const nx = spec.xPoints ?? 512;
	const pad = 0.15 * (target.range[1] - target.range[0]);
	const x = new Float64Array(nx);
	const dx = (target.range[1] + pad - (target.range[0] - pad)) / (nx - 1);
	for (let i = 0; i < nx; i++) x[i] = target.range[0] - pad + i * dx;
	const truth = new Float64Array(nx);
	for (let i = 0; i < nx; i++) truth[i] = target.pdf(x[i]);
	return { x, dx, truth, nx };
}

/** Evaluate every estimate on the shared x-grid and score it. */
function evaluate(
	prep: Prepared,
	fit: Fitted,
	err: ErrorLaw,
	withDkde: boolean,
	g: ReturnType<typeof scoringGrid>,
	out: {
		mdCurves: Float64Array;
		iseMd: Float64Array;
		dkdeCurves: Float64Array | null;
		iseDkde: Float64Array | null;
	}
) {
	const { x, dx, truth, nx } = g;
	const R = fit.sigma.length;
	const INV = 0.3989422804014327;
	for (let r = 0; r < R; r++) {
		const Lr = fit.L[r];
		const p = fit.pByL[fit.idx[r]].subarray(r * Lr, r * Lr + Lr);
		const step = (prep.hi[r] - prep.lo[r]) / (Lr + 1);
		const s = fit.sigma[r];
		let acc = 0;
		for (let i = 0; i < nx; i++) {
			let f = 0;
			for (let j = 0; j < Lr; j++) {
				if (p[j] < 1e-12) continue;
				const u = (x[i] - (prep.lo[r] + (j + 1) * step)) / s;
				f += (p[j] * INV * Math.exp(-0.5 * u * u)) / s;
			}
			out.mdCurves[r * nx + i] = f;
			const d = f - truth[i];
			acc += (i === 0 || i === nx - 1 ? 0.5 : 1) * d * d;
		}
		out.iseMd[r] = acc * dx;
	}

	// The competitor, on the host. Unlike the minimum distance fit there is
	// nothing to batch here — the deconvoluting kernel estimator is one pass over
	// a frequency grid per replication, a few hundred thousand operations, and
	// putting it on the device would cost more in dispatch than it saves. It is
	// also, not incidentally, why the comparison is interesting: the expensive
	// method is the one that is easy to parallelise.
	if (withDkde && out.dkdeCurves && out.iseDkde) {
		for (let r = 0; r < R; r++) {
			const h = pluginBandwidth(prep.y[r], err);
			const f = dkdeOnGrid(x, prep.y[r], err, h);
			out.dkdeCurves.set(f, r * nx);
			let acc = 0;
			for (let i = 0; i < nx; i++) {
				const d = f[i] - truth[i];
				acc += (i === 0 || i === nx - 1 ? 0.5 : 1) * d * d;
			}
			out.iseDkde[r] = acc * dx;
		}
	}
}

export async function runStudyGpu(
	spec: StudyRequest,
	ctx: GpuContext,
	opts: MdOptions = DEFAULT_MD_OPTIONS,
	onProgress?: (p: StudyProgress) => void
): Promise<StudyResult> {
	const t0 = performance.now();
	const target = TARGETS[spec.density];
	const nsr = spec.nsr ?? DEFAULT_NSR[spec.density];
	const err = makeError(spec.error, nsr * target.variance);
	const R = spec.replications;
	const n = spec.n;
	const withDkde = spec.withDkde !== false;

	onProgress?.({ stage: 'sampling', done: 0, total: R });
	const prep = prepare(spec, err);

	// A common t-grid across the batch. Eq. (2.9) makes t_max a function of
	// min(h, σ_min), both of which vary by replication; taking the smallest over
	// the batch gives the widest grid, so every replication is integrated at
	// least as far as its own rule demands. Conservative, and it is what lets the
	// whole study share one grid.
	let minH = Infinity;
	let minSigma = Infinity;
	for (let r = 0; r < R; r++) {
		if (prep.h[r] < minH) minH = prep.h[r];
		const s = opts.sigmaGrid[0] * prep.sdX[r];
		if (s < minSigma) minSigma = s;
	}
	const tmax = tMax(minH, minSigma);
	// Keep the *spacing* the per-replication rule would have given, not just the
	// point count: a shared grid is wider than any single replication's, and
	// reusing m across it would coarsen Δt and change the Riemann sum. Scale m by
	// how much wider the shared grid is than a typical one.
	const typical = tMax(median(prep.h), opts.sigmaGrid[0] * median(prep.sdX));
	const m = Math.min(1024, Math.round(opts.tPoints * Math.max(1, tmax / typical)));
	ctx.lastGrid = { tmax, m };

	onProgress?.({ stage: 'fitting', done: 0, total: R });
	const fit = await fitBatch(prep, R, n, err, opts, ctx, { tmax, m });

	onProgress?.({ stage: 'scoring', done: 0, total: 1 });
	const g = scoringGrid(spec);
	const out = {
		mdCurves: new Float64Array(R * g.nx),
		iseMd: new Float64Array(R),
		dkdeCurves: withDkde ? new Float64Array(R * g.nx) : null,
		iseDkde: withDkde ? new Float64Array(R) : null
	};
	evaluate(prep, fit, err, withDkde, g, out);

	const L0 = fit.L[0];
	const step = (prep.hi[0] - prep.lo[0]) / (L0 + 1);
	const firstMu = new Float64Array(L0);
	for (let j = 0; j < L0; j++) firstMu[j] = prep.lo[0] + (j + 1) * step;

	onProgress?.({ stage: 'done', done: R, total: R });
	return {
		x: g.x,
		dx: g.dx,
		truth: g.truth,
		mdCurves: out.mdCurves,
		dkdeCurves: out.dkdeCurves,
		iseMd: out.iseMd,
		iseDkde: out.iseDkde,
		sigma: fit.sigma,
		L: fit.L,
		firstP: fit.pByL[fit.idx[0]].slice(0, L0),
		firstMu,
		firstSigma: fit.sigma[0],
		elapsedMs: performance.now() - t0,
		solves: fit.solves,
		device: ctx.device
	};
}
