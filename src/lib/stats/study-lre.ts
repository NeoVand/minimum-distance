/* One cell of Tables 5-7: R replications of the location random effects design,
 * fitting both minimum distance and Hall & Yao and scoring each against the
 * truth.
 */

import { fitLreMd, DEFAULT_LRE_OPTIONS, type LreMdOptions } from './md-lre';
import { fitHallYao, oracleTruncation } from './hallyao';
import { residuals } from './lre';
import { mixtureOnGrid } from './convolve';
import { ise, summarize, type Summary } from './ise';
import { xGrid } from './grid';
import { LRE_ERRORS, type Density } from './densities';
import { Rng } from './rng';

export interface LreCellSpec {
	/** Index into LRE_ERRORS. */
	density: number;
	/** Number of groups. */
	p: number;
	/** Replicates per group. The paper uses 3 — the smallest that identifies f_Z. */
	n: number;
	replications: number;
	seed: number;
	gamma?: number;
	xPoints?: number;
	mdOptions?: LreMdOptions;
}

export interface LreReplication {
	md: Float64Array;
	hy: Float64Array;
	hyOracle: Float64Array;
	iseMd: number;
	iseHy: number;
	iseHyOracle: number;
	sigma: number;
	L: number;
	T: number;
	/** Fraction of the grid where Hall & Yao's estimate is negative. */
	negativeFraction: number;
}

/**
 * The cell as it stands after each replication.
 *
 * Chapter III's comparison is a plain host loop — one group design, one
 * mixture fit, one characteristic-function inversion, twenty-four times over —
 * so there is a complete, honest answer available after every pass. Handing it
 * out lets the figure be drawn from one replication, then two, then twenty-four,
 * which is both a better progress indicator than any spinner and the actual
 * subject of the act: what a single draw proves, and what a hundred do.
 */
export interface LreProgress {
	done: number;
	total: number;
	x: Float64Array;
	dx: number;
	truth: Float64Array;
	reps: readonly LreReplication[];
}

export interface LreCellResult {
	spec: LreCellSpec;
	x: Float64Array;
	dx: number;
	truth: Float64Array;
	target: Density;
	reps: LreReplication[];
	md: Summary;
	hy: Summary;
	hyOracle: Summary;
	elapsedMs: number;
}

export function lreGrid(target: Density, xPoints = 512) {
	const pad = 0.15 * (target.range[1] - target.range[0]);
	return xGrid(target.range[0] - pad, target.range[1] + pad, xPoints);
}

/**
 * One cell, one replication at a time.
 *
 * Async, and it hands the thread back after every replication. A cell at
 * p = 250 is roughly a minute of arithmetic, and a worker sitting inside a
 * synchronous minute cannot hear anything — not a cancel, not the single-sample
 * fit Act II wants when you press resample. Yielding costs nothing and is what
 * makes it safe to run one of these speculatively in the background.
 */
export async function runLreCell(
	spec: LreCellSpec,
	onProgress?: (p: LreProgress) => void,
	/** Checked between replications; returns what has been computed so far. */
	shouldStop?: () => boolean
): Promise<LreCellResult> {
	const t0 = performance.now();
	const target = LRE_ERRORS[spec.density];
	const gamma = spec.gamma ?? 1;
	const { x, dx } = lreGrid(target, spec.xPoints ?? 512);
	const truth = new Float64Array(x.length);
	for (let i = 0; i < x.length; i++) truth[i] = target.pdf(x[i]);

	const reps: LreReplication[] = [];
	for (let r = 0; r < spec.replications; r++) {
		const rng = new Rng(spec.seed + r * 7919);
		const X = new Float64Array(spec.p * spec.n);
		for (let i = 0; i < spec.p; i++) {
			const a = rng.normal(); // random effects N(0,1), following Hall & Yao
			for (let j = 0; j < spec.n; j++) X[i * spec.n + j] = a + gamma * target.sample(rng);
		}

		const eps = residuals(X, spec.p, spec.n);
		const fit = fitLreMd(eps, spec.n, spec.mdOptions ?? DEFAULT_LRE_OPTIONS);
		const md = mixtureOnGrid(x, fit.p, fit.mu, fit.sigma);

		const hyFit = fitHallYao(X, spec.p, spec.n, x);
		const To = oracleTruncation(X, spec.p, spec.n, x, dx, truth);
		const hyO = fitHallYao(X, spec.p, spec.n, x, { kind: 'fixed', T: To });

		let neg = 0;
		for (let i = 0; i < hyFit.f.length; i++) if (hyFit.f[i] < 0) neg++;

		reps.push({
			md,
			hy: hyFit.f,
			hyOracle: hyO.f,
			iseMd: ise(md, truth, dx),
			iseHy: ise(hyFit.f, truth, dx),
			iseHyOracle: ise(hyO.f, truth, dx),
			sigma: fit.sigma,
			L: fit.L,
			T: hyFit.T,
			negativeFraction: neg / hyFit.f.length
		});
		onProgress?.({ done: r + 1, total: spec.replications, x, dx, truth, reps });
		if (r < spec.replications - 1) {
			await new Promise((resolve) => setTimeout(resolve, 0));
			if (shouldStop?.()) break;
		}
	}

	return {
		spec,
		x,
		dx,
		truth,
		target,
		reps,
		md: summarize(reps.map((r) => r.iseMd)),
		hy: summarize(reps.map((r) => r.iseHy)),
		hyOracle: summarize(reps.map((r) => r.iseHyOracle)),
		elapsedMs: performance.now() - t0
	};
}
