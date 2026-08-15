/* Special functions.
 *
 * Everything the estimators need that JS does not ship: the error function and
 * its scaled cousin, the normal CDF and its inverse, and log-gamma. Small,
 * dependency-free, and accurate to ~1e-13 — well past what any plot or ISE
 * integral here can resolve.
 *
 * `erfcx` is the one that matters. The normal-Laplace convolution — the induced
 * density f̃_Y when the error law is Laplace — is a sum of two terms shaped like
 * e^{large}·erfc(large), each of which overflows on its own while the product is
 * O(1). Factoring through erfcx(z) = e^{z²}erfc(z) turns it into one
 * well-scaled multiply. See `convolve.ts`.
 */

const INV_SQRT_PI = 0.5641895835477563; // 1/√π
const TWO_INV_SQRT_PI = 1.1283791670955126; // 2/√π

/**
 * erf(x) by the all-positive-terms series
 *   erf(x) = (2/√π)·e^{−x²}·x·Σ_n (2x²)ⁿ / (2n+1)!!
 * which has no cancellation, unlike the alternating Taylor series. Used only
 * for |x| ≤ 2, where it converges in ~30 terms.
 */
function erfSeries(x: number): number {
	const x2 = x * x;
	let term = 1;
	let sum = 1;
	for (let n = 0; n < 60; n++) {
		term *= (2 * x2) / (2 * n + 3);
		sum += term;
		if (term < 1e-17 * sum) break;
	}
	return TWO_INV_SQRT_PI * Math.exp(-x2) * x * sum;
}

/**
 * Scaled complementary error function, erfcx(z) = exp(z²)·erfc(z).
 *
 * For z ≥ 0 this is bounded on (0, 1] and decays like 1/(z√π). Below 2 it comes
 * from the series; above, from the continued fraction
 *   erfcx(z) = (1/√π)·1/(z + ½/(z + 1/(z + 3/2/(z + …)))).
 * For z < 0 the reflection erfcx(z) = 2e^{z²} − erfcx(−z) gives the growing
 * branch; callers pair it with a compensating exponential.
 */
export function erfcx(z: number): number {
	if (z < 0) return 2 * Math.exp(z * z) - erfcx(-z);
	if (z < 2) return Math.exp(z * z) * (1 - erfSeries(z));
	let cf = 0;
	for (let k = 40; k >= 1; k--) cf = k / 2 / (z + cf);
	return INV_SQRT_PI / (z + cf);
}

/** erf(x). */
export function erf(x: number): number {
	if (Math.abs(x) < 2) return erfSeries(x);
	const t = Math.exp(-x * x) * erfcx(Math.abs(x));
	return x > 0 ? 1 - t : t - 1;
}

/** erfc(x) = 1 − erf(x), keeping relative accuracy in the right tail. */
export function erfc(x: number): number {
	if (Math.abs(x) < 2) return 1 - erfSeries(x);
	const t = Math.exp(-x * x) * erfcx(Math.abs(x));
	return x > 0 ? t : 2 - t;
}

/** Standard normal CDF. */
export function normCdf(x: number): number {
	return 0.5 * erfc(-x / Math.SQRT2);
}

/** Standard normal PDF. */
export function normPdf(x: number): number {
	return 0.3989422804014327 * Math.exp(-0.5 * x * x);
}

/**
 * Standard normal quantile. Acklam's rational approximation plus one Halley
 * step against `normCdf`, which lands it near machine precision.
 *
 * The mixture-support rule (dissertation Eq. 2.10) calls this at p = 1/(2n) and
 * 1 − 1/(2n), so the far tails have to be right.
 */
export function normQuantile(p: number): number {
	if (p <= 0) return -Infinity;
	if (p >= 1) return Infinity;
	const a = [
		-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472,
		2.50662827745924
	];
	const b = [
		-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857
	];
	const c = [
		-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373,
		4.37466414146497, 2.93816398269878
	];
	const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
	const pLow = 0.02425;
	let x: number;
	if (p < pLow) {
		const q = Math.sqrt(-2 * Math.log(p));
		x =
			(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
			((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
	} else if (p <= 1 - pLow) {
		const q = p - 0.5;
		const r = q * q;
		x =
			((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
			(((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
	} else {
		const q = Math.sqrt(-2 * Math.log(1 - p));
		x =
			-(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
			((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
	}
	const e = normCdf(x) - p;
	const u = e * Math.sqrt(2 * Math.PI) * Math.exp(0.5 * x * x);
	return x - u / (1 + 0.5 * x * u);
}

/** Lanczos log-gamma, g = 7, n = 9. Relative error < 1e-14 for x > 0. */
export function lgamma(x: number): number {
	const g = [
		0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
		-176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
		1.5056327351493116e-7
	];
	if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
	const z = x - 1;
	let a = g[0];
	const t = z + 7.5;
	for (let i = 1; i < 9; i++) a += g[i] / (z + i);
	return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}
