/* A two-dimensional FFT, for the two estimators that need one.
 *
 * Radix-2 in place, real and imaginary parts in separate arrays because there
 * is no complex dtype anywhere in this project and there is not going to be
 * one here either. Sizes are powers of two; the image grid is chosen to suit.
 *
 * This exists only so the Fourier-division estimators can be run honestly. The
 * minimum distance estimator never touches it — that is the entire point.
 */

/** In-place complex FFT of one row. `sign` is −1 forward, +1 inverse. */
function fft1(re: Float64Array, im: Float64Array, n: number, sign: number) {
	// bit-reversal permutation
	for (let i = 1, j = 0; i < n; i++) {
		let bit = n >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) {
			let t = re[i];
			re[i] = re[j];
			re[j] = t;
			t = im[i];
			im[i] = im[j];
			im[j] = t;
		}
	}
	for (let len = 2; len <= n; len <<= 1) {
		const ang = (sign * 2 * Math.PI) / len;
		const wr = Math.cos(ang);
		const wi = Math.sin(ang);
		for (let i = 0; i < n; i += len) {
			let cr = 1;
			let ci = 0;
			for (let k = 0; k < len / 2; k++) {
				const ur = re[i + k];
				const ui = im[i + k];
				const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
				const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
				re[i + k] = ur + vr;
				im[i + k] = ui + vi;
				re[i + k + len / 2] = ur - vr;
				im[i + k + len / 2] = ui - vi;
				const nr = cr * wr - ci * wi;
				ci = cr * wi + ci * wr;
				cr = nr;
			}
		}
	}
}

/** In-place 2-D transform of an n × n field. Rows then columns. */
export function fft2(re: Float64Array, im: Float64Array, n: number, sign: number) {
	const rr = new Float64Array(n);
	const ri = new Float64Array(n);
	for (let y = 0; y < n; y++) {
		const off = y * n;
		rr.set(re.subarray(off, off + n));
		ri.set(im.subarray(off, off + n));
		fft1(rr, ri, n, sign);
		re.set(rr, off);
		im.set(ri, off);
	}
	for (let x = 0; x < n; x++) {
		for (let y = 0; y < n; y++) {
			rr[y] = re[y * n + x];
			ri[y] = im[y * n + x];
		}
		fft1(rr, ri, n, sign);
		for (let y = 0; y < n; y++) {
			re[y * n + x] = rr[y];
			im[y * n + x] = ri[y];
		}
	}
	if (sign > 0) {
		const s = 1 / (n * n);
		for (let i = 0; i < re.length; i++) {
			re[i] *= s;
			im[i] *= s;
		}
	}
}
