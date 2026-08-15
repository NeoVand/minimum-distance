/* One cell of a table: R replications of "draw a sample, fit both estimators,
 * score them against the truth".
 *
 * This is the CPU reference. It is deliberately the same shape as the GPU path
 * in `$lib/engine`, so the two can be run against each other on the same seed
 * and compared replication by replication.
 */

import { fitMd, DEFAULT_MD_OPTIONS, type MdOptions } from './md';
import { dkdeOnGrid, pluginBandwidth, oracleBandwidth } from './dkde';
import { mixtureOnGrid } from './convolve';
import { ise, summarize, type Summary } from './ise';
import { xGrid } from './grid';
import { makeError, type ErrorKind, type ErrorLaw } from './errors';
import { TARGETS, DEFAULT_NSR, type Density } from './densities';
import { Rng } from './rng';

export interface CellSpec {
	/** Index into TARGETS. */
	density: number;
	error: ErrorKind;
	n: number;
	replications: number;
	seed: number;
	/** Var(Z)/Var(X). Defaults to the paper's value for this density. */
	nsr?: number;
	/** Points in the x-grid used for every ISE integral. */
	xPoints?: number;
	mdOptions?: MdOptions;
}

export interface Replication {
	y: Float64Array;
	/** f̂_X on the shared x-grid. */
	md: Float64Array;
	dkdePlugin: Float64Array;
	dkdeOracle: Float64Array;
	iseMd: number;
	iseDkdePlugin: number;
	iseDkdeOracle: number;
	sigma: number;
	L: number;
	hPlugin: number;
	hOracle: number;
	p: Float64Array;
	mu: Float64Array;
}

export interface CellResult {
	spec: CellSpec;
	x: Float64Array;
	dx: number;
	truth: Float64Array;
	error: ErrorLaw;
	target: Density;
	reps: Replication[];
	md: Summary;
	dkdePlugin: Summary;
	dkdeOracle: Summary;
	elapsedMs: number;
}

/** Grid wide enough that the tails of both the truth and the estimates fit. */
export function studyGrid(target: Density, xPoints = 512) {
	const pad = 0.15 * (target.range[1] - target.range[0]);
	return { ...xGrid(target.range[0] - pad, target.range[1] + pad, xPoints) };
}

export function drawSample(target: Density, err: ErrorLaw, n: number, rng: Rng) {
	const x = new Float64Array(n);
	const y = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		x[i] = target.sample(rng);
		y[i] = x[i] + err.sample(rng);
	}
	return { x, y };
}

export function runCell(spec: CellSpec, onProgress?: (done: number) => void): CellResult {
	const t0 = performance.now();
	const target = TARGETS[spec.density];
	const nsr = spec.nsr ?? DEFAULT_NSR[spec.density];
	const err = makeError(spec.error, nsr * target.variance);
	const { x, dx } = studyGrid(target, spec.xPoints ?? 512);
	const truth = new Float64Array(x.length);
	for (let i = 0; i < x.length; i++) truth[i] = target.pdf(x[i]);

	const opts = spec.mdOptions ?? DEFAULT_MD_OPTIONS;
	const reps: Replication[] = [];
	const sdHint = Math.sqrt(target.variance);

	for (let r = 0; r < spec.replications; r++) {
		const rng = new Rng(spec.seed + r * 7919);
		const { y } = drawSample(target, err, spec.n, rng);

		const fit = fitMd(y, err, opts);
		const md = mixtureOnGrid(x, fit.p, fit.mu, fit.sigma);

		const hp = pluginBandwidth(y, err);
		const dkdePlugin = dkdeOnGrid(x, y, err, hp);
		const ho = oracleBandwidth(y, err, x, dx, truth, sdHint);
		const dkdeOracle = dkdeOnGrid(x, y, err, ho);

		reps.push({
			y,
			md,
			dkdePlugin,
			dkdeOracle,
			iseMd: ise(md, truth, dx),
			iseDkdePlugin: ise(dkdePlugin, truth, dx),
			iseDkdeOracle: ise(dkdeOracle, truth, dx),
			sigma: fit.sigma,
			L: fit.L,
			hPlugin: hp,
			hOracle: ho,
			p: fit.p,
			mu: fit.mu
		});
		onProgress?.(r + 1);
	}

	return {
		spec,
		x,
		dx,
		truth,
		error: err,
		target,
		reps,
		md: summarize(reps.map((r) => r.iseMd)),
		dkdePlugin: summarize(reps.map((r) => r.iseDkdePlugin)),
		dkdeOracle: summarize(reps.map((r) => r.iseDkdeOracle)),
		elapsedMs: performance.now() - t0
	};
}
