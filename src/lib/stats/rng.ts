/* A seeded, reproducible random number generator.
 *
 * Sampling stays on the host on purpose. The GPU's job in this app is the
 * *estimation* — ten thousand simultaneous constrained least-squares fits — not
 * the draws, and keeping the draws here means every figure is reproducible from
 * a seed you can read off the control rail. Same seed, same page, same picture.
 *
 * xoshiro128** for the bit stream, Box-Muller for normals, Marsaglia-Tsang for
 * gammas (which is what χ²(3) and the gamma mixture are built from).
 */

export class Rng {
	private s0: number;
	private s1: number;
	private s2: number;
	private s3: number;
	private spare: number | null = null;

	constructor(seed: number) {
		// splitmix32 to spread one 32-bit seed across the four words
		let z = seed >>> 0;
		const next = () => {
			z = (z + 0x9e3779b9) >>> 0;
			let t = z;
			t = Math.imul(t ^ (t >>> 16), 0x21f0aaad);
			t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
			return (t ^ (t >>> 15)) >>> 0;
		};
		this.s0 = next();
		this.s1 = next();
		this.s2 = next();
		this.s3 = next();
	}

	/** Raw 32-bit draw. */
	private nextUint(): number {
		const r = Math.imul(this.s1, 5);
		const result = Math.imul((r << 7) | (r >>> 25), 9) >>> 0;
		const t = (this.s1 << 9) >>> 0;
		this.s2 ^= this.s0;
		this.s3 ^= this.s1;
		this.s1 ^= this.s2;
		this.s0 ^= this.s3;
		this.s2 ^= t;
		this.s3 = ((this.s3 << 11) | (this.s3 >>> 21)) >>> 0;
		return result;
	}

	/** Uniform on [0, 1). */
	uniform(): number {
		return this.nextUint() / 4294967296;
	}

	/** Uniform on (0, 1) — never exactly 0, for logs. */
	private uniformOpen(): number {
		return (this.nextUint() + 0.5) / 4294967296;
	}

	/** Standard normal, Box-Muller with the second variate cached. */
	normal(): number {
		if (this.spare !== null) {
			const v = this.spare;
			this.spare = null;
			return v;
		}
		const u1 = this.uniformOpen();
		const u2 = this.uniformOpen();
		const r = Math.sqrt(-2 * Math.log(u1));
		const th = 2 * Math.PI * u2;
		this.spare = r * Math.sin(th);
		return r * Math.cos(th);
	}

	/** Exponential with rate 1. */
	exponential(): number {
		return -Math.log(this.uniformOpen());
	}

	/** Laplace(0, b): variance 2b². */
	laplace(b: number): number {
		const u = this.uniform() - 0.5;
		return -b * Math.sign(u) * Math.log(1 - 2 * Math.abs(u));
	}

	/** Uniform on [−a, a]. */
	symUniform(a: number): number {
		return (2 * this.uniform() - 1) * a;
	}

	/** Gamma(shape, 1), Marsaglia-Tsang. Handles shape < 1 by the boost trick. */
	gamma(shape: number): number {
		if (shape < 1) {
			return this.gamma(shape + 1) * Math.pow(this.uniformOpen(), 1 / shape);
		}
		const d = shape - 1 / 3;
		const c = 1 / Math.sqrt(9 * d);
		for (;;) {
			let x: number, v: number;
			do {
				x = this.normal();
				v = 1 + c * x;
			} while (v <= 0);
			v = v * v * v;
			const u = this.uniformOpen();
			const x2 = x * x;
			if (u < 1 - 0.0331 * x2 * x2) return d * v;
			if (Math.log(u) < 0.5 * x2 + d * (1 - v + Math.log(v))) return d * v;
		}
	}

	/** χ²(k) = Gamma(k/2, 2). */
	chiSquare(k: number): number {
		return 2 * this.gamma(k / 2);
	}

	/** Pick an index from a normalized weight vector. */
	categorical(weights: readonly number[]): number {
		const u = this.uniform();
		let acc = 0;
		for (let i = 0; i < weights.length; i++) {
			acc += weights[i];
			if (u < acc) return i;
		}
		return weights.length - 1;
	}
}
