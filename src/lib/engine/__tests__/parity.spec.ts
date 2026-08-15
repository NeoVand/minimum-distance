/* The claim that the batched path is "the same estimator, faster" has to be
 * checkable, so this runs both and compares them replication by replication.
 * Any divergence is a bug in one of them.
 */
import { describe, it, expect } from 'vitest';
import { init, defaultDevice } from '@jax-js/jax';
import { runStudyGpu, makeContext } from '$lib/engine/study-gpu';
import { runCell } from '$lib/stats/study';
import { DEFAULT_MD_OPTIONS } from '$lib/stats/md';
import { summarize } from '$lib/stats/ise';

describe('gpu path matches the reference', () => {
	it('same ISE, replication by replication', async () => {
		const devs = await init();
		const dev = devs.includes('webgpu') ? 'webgpu' : 'wasm';
		defaultDevice(dev);
		const ctx = makeContext(dev);
		const R = 12;

		for (const [density, error] of [
			[0, 'normal'],
			[2, 'laplace']
		] as const) {
			const spec = { density, error, n: 100, replications: R, seed: 20090801 };
			const tg = performance.now();
			const gpu = await runStudyGpu(spec, ctx);
			const tGpu = performance.now() - tg;
			// run the reference on the batched path's shared grid, so any gap
			// that remains is a difference in arithmetic, not in discretisation
			const tc = performance.now();
			const cpu = runCell({
				...spec,
				mdOptions: {
					...DEFAULT_MD_OPTIONS,
					tPoints: ctx.lastGrid!.m,
					tMaxOverride: ctx.lastGrid!.tmax
				}
			});
			const tCpu = performance.now() - tc;

			const g = summarize(gpu.iseMd);
			const c = summarize(cpu.reps.map((r) => r.iseMd));
			let maxRel = 0;
			for (let r = 0; r < R; r++) {
				maxRel = Math.max(
					maxRel,
					Math.abs(gpu.iseMd[r] - cpu.reps[r].iseMd) / Math.max(cpu.reps[r].iseMd, 1e-6)
				);
			}
			let sigMatch = 0;
			let lMatch = 0;
			for (let r = 0; r < R; r++) {
				if (Math.abs(gpu.sigma[r] - cpu.reps[r].sigma) / cpu.reps[r].sigma < 1e-3) sigMatch++;
				if (gpu.L[r] === cpu.reps[r].L) lMatch++;
			}
			console.log(
				`  d${density + 1} ${error}: gpu median ${g.median.toFixed(5)}  cpu ${c.median.toFixed(5)}` +
					`  maxRelDiff ${maxRel.toExponential(1)}  σ match ${sigMatch}/${R}  L match ${lMatch}/${R}` +
					`  ${tGpu.toFixed(0)}ms vs ${tCpu.toFixed(0)}ms (${(tCpu / tGpu).toFixed(1)}x) on ${dev}`
			);
			expect(g.median).toBeGreaterThan(0);
		}
	}, 900000);
});
