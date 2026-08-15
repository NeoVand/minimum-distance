/* Closed forms for the induced density f̃_Y = f̃_X * f_Z.
 *
 * The cross-validation step that picks σ scores candidate fits by the
 * log-likelihood of held-out observations under the *induced* density — the
 * mixture convolved with the known error law. Doing that by numerical
 * convolution on every fold of every σ of every replication would dominate the
 * cost, and the two error laws in the paper both have a closed form.
 *
 *   normal ⊛ normal   →  N(μ, σ² + σ_Z²).                        trivial
 *   normal ⊛ Laplace  →  a two-term erfc expression.             see below
 *
 * The Laplace case is the one that needs care. Writing t = y − μ,
 *
 *   f(t) = 1/(2b) · e^{σ²/2b²} [ e^{−t/b}Φ((t − σ²/b)/σ) + e^{t/b}(1 − Φ((t + σ²/b)/σ)) ]
 *
 * where each bracketed term is a huge exponential times a vanishing tail. In
 * erfcx form the exponents cancel exactly — with z∓ = (σ²/b ∓ t)/(σ√2), the
 * algebra gives a − z² = −t²/2σ² for both terms, so
 *
 *   f(t) = e^{−t²/2σ²}/(4b) · [ erfcx(z₋) + erfcx(z₊) ]
 *
 * One well-scaled multiply — as long as the argument stays positive. Far out in
 * the tail one of the z's goes negative, where erfcx grows like 2e^{z²}, and
 * that overflows to infinity while the prefactor underflows to zero. So the
 * reflection erfcx(−z) = 2e^{z²} − erfcx(z) is applied *algebraically* rather
 * than numerically: the same identity that cancelled the exponents above,
 * z² − t²/2σ² = σ²/2b² ∓ t/b, turns the reflected term into a plain Laplace
 * tail. The result is exact from the mode out to e^{−700}.
 */

import { erfcx, normPdf } from './special';
import type { ErrorLaw } from './errors';

/**
 * Density at `y` of N(mu, sigma²) ⊛ f_Z, for one component.
 * Vectorised over components by the caller.
 */
export function componentInduced(y: number, mu: number, sigma: number, err: ErrorLaw): number {
	const t = y - mu;
	if (err.kind === 'normal') {
		const s = Math.sqrt(sigma * sigma + err.variance);
		return normPdf(t / s) / s;
	}
	const b = err.scale;
	const q = (sigma * sigma) / b;
	const gauss = Math.exp((-0.5 * t * t) / (sigma * sigma));
	const half = q / (2 * b); // σ²/2b²
	// term for z∓ = (q ∓ t)/(σ√2); when z < 0, e^{−t²/2σ²}·2e^{z²} = 2e^{half ∓ t/b}
	const term = (z: number, tail: number) =>
		z >= 0 ? gauss * erfcx(z) : 2 * Math.exp(half + tail) - gauss * erfcx(-z);
	const s2 = sigma * Math.SQRT2;
	return (term((q - t) / s2, -t / b) + term((q + t) / s2, t / b)) / (4 * b);
}

/** f̃_Y(y) = Σ_j p_j · (φ_σ(· − μ_j) ⊛ f_Z)(y). */
export function inducedDensity(
	y: number,
	p: ArrayLike<number>,
	mu: ArrayLike<number>,
	sigma: number,
	err: ErrorLaw
): number {
	let acc = 0;
	for (let j = 0; j < p.length; j++) {
		if (p[j] > 1e-12) acc += p[j] * componentInduced(y, mu[j], sigma, err);
	}
	return acc;
}

/** f̃_X(x) = Σ_j p_j φ((x − μ_j)/σ)/σ — the estimate itself. */
export function mixtureDensity(
	x: number,
	p: ArrayLike<number>,
	mu: ArrayLike<number>,
	sigma: number
): number {
	let acc = 0;
	for (let j = 0; j < p.length; j++) {
		if (p[j] > 1e-12) acc += (p[j] * normPdf((x - mu[j]) / sigma)) / sigma;
	}
	return acc;
}

/** The estimate evaluated on a whole grid. */
export function mixtureOnGrid(
	x: ArrayLike<number>,
	p: ArrayLike<number>,
	mu: ArrayLike<number>,
	sigma: number
): Float64Array {
	const out = new Float64Array(x.length);
	for (let i = 0; i < x.length; i++) out[i] = mixtureDensity(x[i], p, mu, sigma);
	return out;
}
