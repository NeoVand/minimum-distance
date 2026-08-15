import { describe, it, expect } from 'vitest';
import { init, defaultDevice, numpy as np } from '@jax-js/jax';
import {
	computeBases,
	systemFromBases,
	toeplitzSelector,
	projectSimplexBatched,
	makeFistaBlock,
	solveBatch
} from '$lib/engine/md-gpu';
import { designMatrix, normalEquations, solveSimplexQp, projectSimplex } from '$lib/stats/md';
import { tGrid } from '$lib/stats/grid';
import { makeError } from '$lib/stats/errors';

describe('gpu primitives match the reference', () => {
	it('the factored bases reproduce normalEquations', async () => {
		const devs = await init();
		defaultDevice(devs.includes('webgpu') ? 'webgpu' : 'wasm');
		const err = makeError('laplace', 0.25);
		const m = 128,
			L = 7,
			sigma = 0.6;
		const g = tGrid(6, m);
		const lo = -4,
			hi = 5;
		const step = (hi - lo) / (L + 1);
		const mu = new Float64Array(L);
		for (let j = 0; j < L; j++) mu[j] = lo + (j + 1) * step;

		const yRe = new Float64Array(m),
			yIm = new Float64Array(m);
		for (let i = 0; i < m; i++) {
			yRe[i] = Math.cos(0.7 * g.t[i]) * Math.exp(-0.1 * g.t[i] ** 2);
			yIm[i] = Math.sin(0.7 * g.t[i]) * Math.exp(-0.1 * g.t[i] ** 2);
		}

		const H = designMatrix(g, mu, sigma, err);
		const ref = normalEquations(H, yRe, yIm);

		const tA = np.array(Float32Array.from(g.t));
		const wHost = new Float32Array(m);
		for (let i = 0; i < m; i++)
			wHost[i] = Math.exp(-0.5 * sigma * sigma * g.t[i] ** 2) * err.cfReal(g.t[i]);
		const bases = computeBases(
			tA,
			np.array(Float32Array.from(mu)).reshape([1, L]),
			np.array(new Float32Array([step])).reshape([1, 1]),
			np.array(Float32Array.from(yRe)).reshape([1, m]),
			np.array(Float32Array.from(yIm)).reshape([1, m]),
			L,
			m
		);
		const { G, c } = systemFromBases(
			bases.A,
			bases.C,
			np.array(wHost).reshape([1, 1, m]),
			L,
			toeplitzSelector(L)
		);
		const Gd = await G.data(),
			cd = await c.data();
		let maxG = 0,
			maxC = 0;
		const scale = Math.max(...Array.from(ref.G).map(Math.abs));
		for (let j = 0; j < L * L; j++) maxG = Math.max(maxG, Math.abs(Gd[j] - ref.G[j]) / scale);
		const cs = Math.max(...Array.from(ref.c).map(Math.abs));
		for (let j = 0; j < L; j++) maxC = Math.max(maxC, Math.abs(cd[j] - ref.c[j]) / cs);
		console.log(`  G rel err ${maxG.toExponential(2)}   c rel err ${maxC.toExponential(2)}`);
		expect(maxG).toBeLessThan(1e-4);
		expect(maxC).toBeLessThan(1e-4);
	}, 300000);

	it('batched simplex projection matches the reference', async () => {
		const devs = await init();
		defaultDevice(devs.includes('webgpu') ? 'webgpu' : 'wasm');
		const L = 9,
			B = 40;
		const v = new Float32Array(B * L);
		for (let i = 0; i < v.length; i++) v[i] = Math.sin(i * 1.7) * 2;
		const got = await projectSimplexBatched(np.array(v).reshape([B, L])).data();
		let maxErr = 0;
		for (let b = 0; b < B; b++) {
			const row = Float64Array.from(v.subarray(b * L, b * L + L));
			const want = projectSimplex(row);
			for (let j = 0; j < L; j++) maxErr = Math.max(maxErr, Math.abs(got[b * L + j] - want[j]));
		}
		console.log(`  projection max abs err ${maxErr.toExponential(2)}`);
		expect(maxErr).toBeLessThan(1e-5);
	}, 300000);

	it('batched FISTA reaches the same optimum', async () => {
		const devs = await init();
		defaultDevice(devs.includes('webgpu') ? 'webgpu' : 'wasm');
		const err = makeError('normal', 0.25);
		const m = 128,
			L = 9,
			sigma = 0.7;
		const g = tGrid(6, m);
		const lo = -4,
			hi = 5,
			step = (hi - lo) / (L + 1);
		const mu = new Float64Array(L);
		for (let j = 0; j < L; j++) mu[j] = lo + (j + 1) * step;
		const yRe = new Float64Array(m),
			yIm = new Float64Array(m);
		for (let i = 0; i < m; i++) {
			yRe[i] = Math.cos(0.4 * g.t[i]) * Math.exp(-0.2 * g.t[i] ** 2);
			yIm[i] = Math.sin(0.4 * g.t[i]) * Math.exp(-0.2 * g.t[i] ** 2);
		}
		const H = designMatrix(g, mu, sigma, err);
		const ref = normalEquations(H, yRe, yIm);
		const want = solveSimplexQp(ref.G, ref.c, 800);

		const Gf = np.array(Float32Array.from(ref.G)).reshape([1, L, L]);
		const cf = np.array(Float32Array.from(ref.c)).reshape([1, L]);
		const block = makeFistaBlock(20);
		const got = await solveBatch(Gf, cf, block, 40).data();
		let maxErr = 0;
		for (let j = 0; j < L; j++) maxErr = Math.max(maxErr, Math.abs(got[j] - want[j]));
		console.log(
			`  p max abs err ${maxErr.toExponential(2)}   ref p [${Array.from(want)
				.map((x) => x.toFixed(3))
				.join(' ')}]`
		);
		expect(maxErr).toBeLessThan(2e-3);
	}, 300000);
});
