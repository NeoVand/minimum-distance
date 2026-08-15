import { describe, it, expect } from 'vitest';
import { runLreCell } from '$lib/stats/study-lre';
import { TABLE_5, TABLE_6, lookup } from '$lib/stats/tables';
import { residualDensity, residualCf, residuals } from '$lib/stats/lre';
import { FIG12_LAWS } from '$lib/stats/densities';
import { xGrid } from '$lib/stats/grid';

const REPS = Number(process.env.REPS ?? 8);
const P = Number(process.env.P ?? 100);

describe('lre pieces', () => {
	it('residual density integrates to 1 and matches the error density as n grows', () => {
		const { x, dx } = xGrid(-12, 12, 2001);
		for (const law of FIG12_LAWS) {
			for (const n of [3, 250]) {
				const f = residualDensity((t) => law.cf(t), x, n);
				let mass = 0;
				for (let i = 0; i < f.length; i++) mass += f[i];
				expect(mass * dx).toBeCloseTo(1, 4);
				if (n === 250) {
					// §3.2.2: by large n the residual density looks like the error density,
					// but the uniform's jumps and the Laplace's cusp are still visibly
					// rounded — Var(ε) = 1 + 1/(n−1), so a little smoothing survives.
					let l1 = 0;
					for (let i = 0; i < f.length; i++) l1 += Math.abs(f[i] - law.pdf(x[i]));
					expect(l1 * dx).toBeLessThan(0.05);
				}
			}
		}
	});
	it('the three laws fan apart as n grows (Figure 12)', () => {
		// The content of Figure 12: at n = 3 "there is little difference between the
		// density of ε0 when the underlying error density is a normal, Laplace, or
		// uniform density", and the three separate steadily as n increases. So the
		// testable claim is monotonicity — every pair gets further apart at every
		// step — plus a large total gain from one end to the other.
		const { x, dx } = xGrid(-6, 6, 1201);
		const l1 = (a: Float64Array, b: Float64Array) => {
			let s = 0;
			for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
			return s * dx;
		};
		const ns = [3, 5, 10, 25, 250];
		const byN = ns.map((n) => FIG12_LAWS.map((l) => residualDensity((t) => l.cf(t), x, n)));
		for (const [a, b] of [
			[0, 1],
			[0, 2],
			[1, 2]
		] as const) {
			const seq = byN.map((f) => l1(f[a], f[b]));
			console.log(
				`  L1(${FIG12_LAWS[a].id}, ${FIG12_LAWS[b].id}) over n=${ns.join(',')}: ` +
					seq.map((v) => v.toFixed(3)).join('  ')
			);
			for (let i = 1; i < seq.length; i++) expect(seq[i]).toBeGreaterThan(seq[i - 1]);
			expect(seq[seq.length - 1]).toBeGreaterThan(1.8 * seq[0]);
		}
	});
	it('residuals kill the random effect', () => {
		const X = Float64Array.from([10, 11, 12, -5, -4, -3]);
		const e = residuals(X, 2, 3);
		// both groups have the same within-group pattern, shifted by alpha
		expect(e[0]).toBeCloseTo(e[3], 12);
		expect(e[1]).toBeCloseTo(e[4], 12);
		let s = 0;
		for (let i = 0; i < 3; i++) s += e[i];
		expect(s).toBeCloseTo(0, 12);
	});
	it('residualCf matches the definition', () => {
		const law = FIG12_LAWS[0];
		const c = residualCf((t) => law.cf(t), 1.7, 3);
		// for N(0,1): psi(t)*psi(-t/2)^2 = e^{-t^2/2} e^{-t^2/4} = e^{-3t^2/4}
		expect(c.re).toBeCloseTo(Math.exp(-0.75 * 1.7 * 1.7), 12);
		expect(c.im).toBeCloseTo(0, 12);
	});
});

describe('minimum distance vs Hall & Yao', () => {
	for (const density of [0, 1, 2, 3]) {
		it(`density ${density + 1}, p=${P}`, async () => {
			const res = await runLreCell({ density, p: P, n: 3, replications: REPS, seed: 20090801 });
			const md = lookup(TABLE_6, P, density)!;
			const hy = lookup(TABLE_5, P, density)!;
			const negs = res.reps.reduce((a, r) => a + r.negativeFraction, 0) / res.reps.length;
			console.log(
				`  d${density + 1} p=${P}  md ${res.md.median.toFixed(4)} (paper ${md.median.toFixed(4)})` +
					`   hy ${res.hy.median.toFixed(4)} (paper ${hy.median.toFixed(4)})` +
					`   hy-oracle ${res.hyOracle.median.toFixed(4)}   hy negative on ${(100 * negs).toFixed(0)}% of grid` +
					`   ${(res.elapsedMs / REPS).toFixed(0)}ms/rep`
			);
			expect(res.md.median).toBeGreaterThan(0);
		}, 900000);
	}
});
