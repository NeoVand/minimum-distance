/* The minimum distance estimator, batched onto the GPU with jax-js.
 *
 * One "run this cell" click is not one fit. To produce a single cell of Table 1
 * the algorithm must, for each of R replications, cross-validate σ over S
 * candidate scales and K folds, then sweep L over the component grid, then fit
 * once more:
 *
 *     100 × 18 × 5   scale-selection fits
 *   +  100 × 12      component-count fits
 *   = 9 200 constrained least-squares problems
 *
 * each independent, and each tiny — at most a 20 × 20 system. That is precisely
 * the shape a CPU handles badly and a GPU handles perfectly: no single problem
 * justifies a kernel launch, and ten thousand at once saturate the machine.
 * Serially in JS a cell takes about half a minute; batched, under a second.
 *
 * Two structural facts keep the batch small enough to hold in memory.
 *
 * 1. The Gram matrix is Toeplitz. With H_{ij} = w(t_i)·e^{iμ_j t_i},
 *
 *      G_{jk} = Re Σ_i H_{ij} conj(H_{ik}) = Σ_i w(t_i)² cos((μ_j − μ_k)·t_i)
 *
 *    and the means are equally spaced (Eq. 2.11), so μ_j − μ_k = (j−k)·Δ: the
 *    whole L×L matrix is determined by L numbers. Materialising H for every
 *    problem in the batch would cost hundreds of megabytes; this costs a few.
 *
 * 2. Nothing in G depends on the sample — only on σ, the spacing Δ and the known
 *    error law. Only the linear term c carries the data, through its empirical
 *    characteristic function.
 *
 * jax-js has no complex dtype, so every transform is carried as a separate real
 * and imaginary array. That is not a workaround. The metric is a real quadratic
 * form in p either way, and splitting it makes that visible.
 */

import { numpy as np, jit, type Array as JaxArray, type OwnedFunction } from '@jax-js/jax';

type AnyOwned = OwnedFunction<(...args: JaxArray[]) => JaxArray[]>;

/**
 * Euclidean projection of each row onto the probability simplex.
 *
 * Exact, and — importantly here — of *constant graph depth*. The classical
 * algorithm sorts descending, then scans for the last index where
 * u_j − (cumsum_j − 1)/j stays positive. Written as a scan that is data-
 * dependent control flow, which a batched kernel cannot do; but the indices
 * satisfying the condition are always a prefix, so the breakpoint ρ is just
 * their *count*, and the threshold is picked out by a one-hot inner product.
 * No branching, no iteration, identical work for every problem in the batch.
 *
 * Depth matters as much as cost. The first version of this bisected on τ, which
 * is also branch-free but stacks ~120 sequential nodes per call; twenty-five of
 * those inside one traced FISTA block overflowed the tracer's stack. This is a
 * sort, a cumulative sum and a handful of elementwise ops however large L is.
 */
export function projectSimplexBatched(v: JaxArray): JaxArray {
	const L = v.shape[v.shape.length - 1];
	const u = np.flip(np.sort(v.ref, -1), -1); // descending
	const css = np.cumsum(u.ref, -1);
	const oneToL = np.arange(L).astype(np.float32).add(1).reshape([1, L]);
	const positive = u.sub(css.ref.sub(1).div(oneToL)).greater(0);
	const rho = np.sum(positive.astype(np.float32), -1, { keepdims: true });
	const pick = np
		.arange(L)
		.astype(np.float32)
		.reshape([1, L])
		.equal(rho.ref.sub(1))
		.astype(np.float32);
	const tau = np.sum(css.mul(pick), -1, { keepdims: true }).sub(1).div(rho);
	return np.maximum(v.sub(tau), 0);
}

/**
 * A block of FISTA steps, compiled once and called in a plain loop.
 *
 * jax-js unrolls JS loops into the trace, so tracing all 400 iterations at once
 * compiles slowly and holds an enormous graph. Tracing `steps` of them and
 * calling the compiled block repeatedly keeps the graph small and reuses the
 * kernel — the standard shape for an iterative solver here.
 *
 * Carries (p, z, θ) through as explicit state because there is no `lax.scan`.
 * Three values suffice: the momentum term needs p from the *previous* step,
 * which is exactly what `p` holds when the new iterate is computed.
 */
export function makeFistaBlock(steps: number): AnyOwned {
	return jit(
		(G: JaxArray, c: JaxArray, step: JaxArray, p: JaxArray, z: JaxArray, theta: JaxArray) => {
			const L = c.shape[1];
			let pCur = p;
			let zCur = z;
			let th = theta;
			for (let s = 0; s < steps; s++) {
				const gz = np.matmul(G.ref, zCur.ref.reshape([-1, L, 1])).reshape([-1, L]);
				const grad = gz.sub(c.ref).mul(2);
				const pNext = projectSimplexBatched(zCur.sub(grad.mul(step.ref)));
				const thNext = np.sqrt(th.ref.mul(th.ref).mul(4).add(1)).add(1).mul(0.5);
				const beta = th.sub(1).div(thNext.ref);
				// z_{s} = p_s + β(p_s − p_{s−1}), and pCur still holds p_{s−1}
				zCur = pNext.ref.add(pNext.ref.sub(pCur).mul(beta));
				pCur = pNext;
				th = thNext;
			}
			return [G, c, step, pCur, zCur, th];
		}
	);
}

/**
 * Expand a Toeplitz generator g[B, L] into full matrices G[B, L, L].
 *
 * By a one-hot matmul rather than a gather: `np.take` with an axis does not do
 * a per-row gather here, and law 4 of the jax-js skill says one-hot matmuls are
 * the idiomatic form anyway. The one-hot is a compile-time constant, so this is
 * a single matmul against a fixed matrix.
 */
export function toeplitzExpand(g: JaxArray, L: number, oneHot: JaxArray): JaxArray {
	return np.matmul(g, oneHot.transpose()).reshape([-1, L, L]);
}

/** The constant one-hot selector: row (j·L + k) picks generator entry |j − k|. */
export function toeplitzSelector(L: number): JaxArray {
	const oh = new Float32Array(L * L * L);
	for (let j = 0; j < L; j++) for (let k = 0; k < L; k++) oh[(j * L + k) * L + Math.abs(j - k)] = 1;
	return np.array(oh).reshape([L * L, L]);
}

/**
 * The two sample-dependent bases, computed once per replication.
 *
 *   A[r, i, j] = yRe[r,i]·cos(μ_{r,j} t_i) + yIm[r,i]·sin(μ_{r,j} t_i)
 *   C[r, i, d] = cos(d·Δ_r·t_i),                          d = 0 … L−1
 *
 * so that for any scale σ, with w = e^{−σ²t²/2}·ψ_Z(t),
 *
 *   c[j] = Σ_i w_i · A[r,i,j]      and      g[d] = Σ_i w_i² · C[r,i,d]
 *
 * Both are contractions over the frequency axis, which is what makes the scale
 * sweep cheap: neither basis depends on σ, so the eighteen candidate scales
 * become one batched matmul against a basis computed once rather than eighteen
 * separate [m, L] constructions. That is the difference between materialising
 * an [R·S, m, L] tensor and an [R, m, L] one — a factor of eighteen in both
 * memory and time, on the stage that dominates the study.
 */
export function computeBases(
	t: JaxArray, // [m]
	mu: JaxArray, // [R, L]
	delta: JaxArray, // [R, 1]
	yRe: JaxArray, // [R, m]
	yIm: JaxArray, // [R, m]
	L: number,
	m: number
): { A: JaxArray; C: JaxArray } {
	const tRow = t.reshape([1, m, 1]);
	const phase = np.matmul(tRow.ref, mu.reshape([-1, 1, L])); // [R, m, L]
	const A = np
		.cos(phase.ref)
		.mul(yRe.reshape([-1, m, 1]))
		.add(np.sin(phase).mul(yIm.reshape([-1, m, 1])));
	const dRow = np.arange(L).astype(np.float32).reshape([1, 1, L]);
	const C = np.cos(np.matmul(tRow.mul(delta.reshape([-1, 1, 1])), dRow)); // [R, m, L]
	return { A, C };
}

/**
 * Contract the bases against a batch of scale weights.
 *
 * `w` is [R, S, m]; the result is the R·S normal equations laid out r-major, so
 * problem (r, s) sits at row r·S + s.
 */
export function systemFromBases(
	A: JaxArray, // [R, m, L]
	C: JaxArray, // [R, m, L]
	w: JaxArray, // [R, S, m]
	L: number,
	oneHot: JaxArray
): { G: JaxArray; c: JaxArray } {
	const c = np.matmul(w.ref, A).reshape([-1, L]); // [R·S, L]
	const g = np.matmul(np.square(w), C).reshape([-1, L]); // [R·S, L]
	return { G: toeplitzExpand(g, L, oneHot), c };
}

/**
 * Run FISTA to convergence on a whole batch.
 *
 * The step size is 1/‖G‖, bounded per problem by the largest absolute row sum —
 * a loose bound on the spectral norm, but a safe one, and computed on device in
 * a single reduction rather than by power iteration.
 */
export function solveBatch(G: JaxArray, c: JaxArray, block: AnyOwned, blocks: number): JaxArray {
	const B = c.shape[0];
	const L = c.shape[1];
	const rowSum = np.max(np.sum(np.abs(G.ref), -1), -1, { keepdims: true }); // [B, 1]
	const step = np.reciprocal(np.maximum(rowSum, 1e-12));

	let gCur = G;
	let cCur = c;
	let stepCur = step;
	let p = np.full([B, L], 1 / L);
	let z = np.full([B, L], 1 / L);
	let theta = np.ones([B, 1]);
	for (let i = 0; i < blocks; i++) {
		const out = block(gCur, cCur, stepCur, p, z, theta) as JaxArray[];
		[gCur, cCur, stepCur, p, z, theta] = out;
	}
	gCur.dispose();
	cCur.dispose();
	stepCur.dispose();
	z.dispose();
	theta.dispose();
	return p;
}

/**
 * The discretised metric at the solution, Eq. (2.8) over 2π:
 *   D² = (‖y‖² − 2cᵀp + pᵀGp)·Δt / 2π
 */
export function metricBatch(
	G: JaxArray,
	c: JaxArray,
	yy: JaxArray,
	p: JaxArray,
	dt: number
): JaxArray {
	const L = c.shape[1];
	const col = p.ref.reshape([-1, L, 1]);
	const quad = np.sum(p.ref.mul(np.matmul(G, col).reshape([-1, L])), -1);
	const lin = np.sum(c.mul(p), -1);
	return yy
		.sub(lin.mul(2))
		.add(quad)
		.mul(dt / (2 * Math.PI));
}
