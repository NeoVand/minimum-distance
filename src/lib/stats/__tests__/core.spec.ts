import { describe, it, expect } from 'vitest';
import { erf, erfc, erfcx, normCdf, normQuantile, lgamma } from '$lib/stats/special';
import { Rng } from '$lib/stats/rng';
import { TARGETS, DEFAULT_NSR } from '$lib/stats/densities';
import { makeError } from '$lib/stats/errors';
import { componentInduced } from '$lib/stats/convolve';
import { xGrid } from '$lib/stats/grid';

describe('special', () => {
	it('erf/erfc agree with known values', () => {
		expect(erf(0)).toBeCloseTo(0, 12);
		expect(erf(1)).toBeCloseTo(0.8427007929497149, 10);
		expect(erf(2.5)).toBeCloseTo(0.999593047982555, 10);
		expect(erfc(3)).toBeCloseTo(2.209049699858544e-5, 14);
		expect(erfcx(0)).toBeCloseTo(1, 12);
		expect(erfcx(1)).toBeCloseTo(0.427583576155807, 9);
		expect(erfcx(5)).toBeCloseTo(0.11070463773306861, 12);
		expect(erfcx(50)).toBeCloseTo(0.011281536265323773, 12);
		// the reflection branch, which the Laplace convolution leans on
		expect(erfcx(-1.5)).toBeCloseTo(2 * Math.exp(2.25) - erfcx(1.5), 10);
	});
	it('normQuantile inverts normCdf', () => {
		for (const p of [1e-6, 0.001, 0.025, 0.3, 0.5, 0.9, 0.999, 1 - 1e-6]) {
			expect(normCdf(normQuantile(p))).toBeCloseTo(p, 12);
		}
	});
	it('lgamma', () => {
		expect(lgamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 12);
		expect(lgamma(5)).toBeCloseTo(Math.log(24), 12);
		expect(lgamma(13)).toBeCloseTo(Math.log(479001600), 10);
	});
});

describe('rng + densities', () => {
	it('samplers match the declared moments', () => {
		for (const d of TARGETS) {
			const r = new Rng(11);
			const N = 400000;
			let m = 0,
				m2 = 0;
			for (let i = 0; i < N; i++) {
				const v = d.sample(r);
				m += v;
				m2 += v * v;
			}
			m /= N;
			const v = m2 / N - m * m;
			expect(m).toBeCloseTo(d.mean, 1);
			expect(v / d.variance).toBeCloseTo(1, 1);
		}
	});
	it('pdfs integrate to 1', () => {
		for (const d of TARGETS) {
			const { x, dx } = xGrid(d.range[0] - 6, d.range[1] + 6, 20001);
			let s = 0;
			for (let i = 0; i < x.length; i++) s += d.pdf(x[i]);
			expect(s * dx).toBeCloseTo(1, 4);
		}
	});
	it('cf matches numeric transform of the pdf', () => {
		for (const d of TARGETS) {
			const { x, dx } = xGrid(d.range[0] - 8, d.range[1] + 8, 40001);
			for (const t of [0.3, 1.1, 2.0]) {
				let re = 0,
					im = 0;
				for (let i = 0; i < x.length; i++) {
					const f = d.pdf(x[i]);
					re += f * Math.cos(t * x[i]);
					im += f * Math.sin(t * x[i]);
				}
				const c = d.cf(t);
				expect(re * dx).toBeCloseTo(c.re, 3);
				expect(im * dx).toBeCloseTo(c.im, 3);
			}
		}
	});
});

describe('convolve', () => {
	it('normal-Laplace closed form matches numeric convolution', () => {
		const err = makeError('laplace', 1.5);
		const sigma = 0.7,
			mu = 1.2;
		const { x, dx } = xGrid(-40, 40, 200001);
		for (const y of [-3, -0.4, 1.2, 2.5, 6]) {
			let s = 0;
			for (let i = 0; i < x.length; i++) {
				const g = Math.exp(-0.5 * ((x[i] - mu) / sigma) ** 2) / (sigma * Math.sqrt(2 * Math.PI));
				s += g * err.pdf(y - x[i]);
			}
			// the trapezoid reference is itself only good to ~1e-8 near the cusp
			expect(componentInduced(y, mu, sigma, err)).toBeCloseTo(s * dx, 7);
		}
	});
	it('induced density integrates to 1 and has the right characteristic function', () => {
		for (const kind of ['normal', 'laplace'] as const) {
			const err = makeError(kind, 0.8);
			const sigma = 0.55,
				mu = -0.9;
			const { x, dx } = xGrid(-60, 60, 120001);
			let mass = 0,
				re = 0,
				im = 0;
			const t = 1.3;
			for (let i = 0; i < x.length; i++) {
				const f = componentInduced(x[i], mu, sigma, err);
				mass += f;
				re += f * Math.cos(t * x[i]);
				im += f * Math.sin(t * x[i]);
			}
			expect(mass * dx).toBeCloseTo(1, 9);
			// ψ_induced(t) = e^{−σ²t²/2} e^{iμt} ψ_Z(t)
			const damp = Math.exp(-0.5 * sigma * sigma * t * t) * err.cfReal(t);
			expect(re * dx).toBeCloseTo(damp * Math.cos(mu * t), 9);
			expect(im * dx).toBeCloseTo(damp * Math.sin(mu * t), 9);
		}
	});
	it('normal-normal closed form matches', () => {
		const err = makeError('normal', 0.6);
		expect(componentInduced(1.0, 0.5, 0.8, err)).toBeCloseTo(
			Math.exp((-0.5 * 0.5 ** 2) / (0.64 + 0.6)) / Math.sqrt(2 * Math.PI * (0.64 + 0.6)),
			12
		);
	});
});

describe('published constants', () => {
	it('nsr defaults', () => {
		expect(DEFAULT_NSR).toEqual([0.25, 0.25, 0.25, 0.1]);
	});
});
