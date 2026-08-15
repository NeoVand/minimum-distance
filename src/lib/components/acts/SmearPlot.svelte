<script lang="ts">
	/* Act 0. The whole problem in one figure: the density you want, the noise
	   that hides it, the density you actually see, and a rug of the observations
	   themselves. Nothing is estimated here — every curve is exact — because the
	   point of this plate is the *setup*, not a method.

	   The convolution f_Y = f_X ⊛ f_Z is computed by Fourier inversion of
	   ψ_X(t)·ψ_Z(t), which both densities carry in closed form. */

	import { onMount } from 'svelte';
	import { surface, linear, drawAxes, path, area, maxOf, token, type Frame } from '$lib/viz/canvas';
	import { controls } from '$lib/state.svelte';
	import { xGrid } from '$lib/stats/grid';
	import { Rng } from '$lib/stats/rng';

	let { height = 380 }: { height?: number } = $props();

	let canvas: HTMLCanvasElement;
	let wrap: HTMLDivElement;

	const NX = 640;

	/** f_Y on the grid, by inverting ψ_X·ψ_Z. */
	function convolved(x: Float64Array): Float64Array {
		const target = controls.target;
		const err = controls.errorLaw;
		const out = new Float64Array(x.length);
		const M = 1400;
		// integrate until the product transform has decayed to nothing
		let tmax = 1;
		for (let k = 0; k < 60; k++) {
			const c = target.cf(tmax);
			if (Math.hypot(c.re, c.im) * Math.abs(err.cfReal(tmax)) < 1e-8) break;
			tmax *= 1.25;
		}
		const dt = tmax / M;
		const re = new Float64Array(M);
		const im = new Float64Array(M);
		for (let i = 0; i < M; i++) {
			const t = (i + 0.5) * dt;
			const c = target.cf(t);
			const w = err.cfReal(t);
			re[i] = c.re * w;
			im[i] = c.im * w;
		}
		for (let j = 0; j < x.length; j++) {
			let acc = 0;
			for (let i = 0; i < M; i++) {
				const t = (i + 0.5) * dt;
				acc += re[i] * Math.cos(t * x[j]) + im[i] * Math.sin(t * x[j]);
			}
			out[j] = Math.max((acc * dt) / Math.PI, 0);
		}
		return out;
	}

	const view = $derived.by(() => {
		const target = controls.target;
		const err = controls.errorLaw;
		const pad = 0.16 * (target.range[1] - target.range[0]);
		const { x } = xGrid(target.range[0] - pad, target.range[1] + pad, NX);
		const fx = new Float64Array(NX);
		for (let i = 0; i < NX; i++) fx[i] = target.pdf(x[i]);
		const fy = convolved(x);

		// the error law, centred on the mode of the target so the two are
		// comparable at a glance
		let mode = 0;
		let best = -1;
		for (let i = 0; i < NX; i++) {
			if (fx[i] > best) {
				best = fx[i];
				mode = x[i];
			}
		}
		const fz = new Float64Array(NX);
		for (let i = 0; i < NX; i++) fz[i] = err.pdf(x[i] - mode);

		// a sample of the observed data for the rug
		const rng = new Rng(controls.seed);
		const nRug = Math.min(controls.n, 220);
		const rug = new Float64Array(nRug);
		for (let i = 0; i < nRug; i++) rug[i] = target.sample(rng) + err.sample(rng);

		return { x, fx, fy, fz, rug, mode };
	});

	function draw() {
		if (!canvas) return;
		const s = surface(canvas);
		if (!s) return;
		const { x, fx, fy, fz, rug } = view;
		const pad = { t: 26, r: 18, b: 30, l: 44 };
		const top = maxOf(fx, fy) * 1.16;
		const f: Frame = {
			x: linear([x[0], x[x.length - 1]], [pad.l, s.w - pad.r]),
			y: linear([0, top], [s.h - pad.b, pad.t]),
			pad
		};

		drawAxes(s, f, { xLabel: 'x', ink3: token('--ink-3'), ink4: token('--ink-4') });

		// the error law, drawn small and low — it is furniture, not a finding
		const zMax = maxOf(fz);
		if (zMax > 0) {
			const scaled = new Float64Array(fz.length);
			const k = (top * 0.3) / zMax;
			for (let i = 0; i < fz.length; i++) scaled[i] = fz[i] * k;
			area(s, f, x, scaled, token('--ink-3'), 0.07);
			path(s, f, x, scaled, { color: token('--ink-4'), width: 1, dash: [3, 3] });
		}

		// the rug: what you were actually handed
		const obs = token('--obs');
		s.ctx.save();
		s.ctx.strokeStyle = obs;
		s.ctx.globalAlpha = 0.5;
		s.ctx.lineWidth = 1;
		s.ctx.beginPath();
		for (let i = 0; i < rug.length; i++) {
			const px = Math.round(f.x(rug[i])) + 0.5;
			if (px < pad.l || px > s.w - pad.r) continue;
			s.ctx.moveTo(px, s.h - pad.b);
			s.ctx.lineTo(px, s.h - pad.b - 9);
		}
		s.ctx.stroke();
		s.ctx.restore();

		area(s, f, x, fy, obs, 0.09);
		path(s, f, x, fy, { color: obs, width: 1.9, glow: 10 });
		path(s, f, x, fx, { color: token('--truth'), width: 2.1, glow: 14 });
	}

	onMount(() => {
		const ro = new ResizeObserver(() => draw());
		ro.observe(wrap);
		draw();
		return () => ro.disconnect();
	});

	$effect(() => {
		void view;
		draw();
	});
</script>

<div bind:this={wrap} style="height:{height}px" class="relative w-full">
	<canvas bind:this={canvas} class="block h-full w-full"></canvas>
</div>
