<script lang="ts">
	/* Act II. One sample, three curves, and the estimator itself drawn as a comb
	   of atoms under the axis.

	   The comb is the part worth looking at. Litton's estimate is not a smooth
	   thing that happens to be a curve — it is a *finite list of weights* on
	   equally spaced normals, and the whole method is the choice of that list.
	   Drawing it makes the estimator's own structure visible, which is exactly
	   what a kernel estimator cannot show you. */

	import { onMount } from 'svelte';
	import {
		surface,
		linear,
		drawAxes,
		path,
		area,
		maxOf,
		minOf,
		token,
		type Frame
	} from '$lib/viz/canvas';
	import Dots from '$lib/components/ui/Dots.svelte';
	import type { SampleResult } from '$lib/engine/engine';

	let {
		result,
		show,
		failed = false
	}: {
		result: SampleResult | null;
		show: { md: boolean; dkde: boolean; oracle: boolean };
		failed?: boolean;
	} = $props();

	let canvas: HTMLCanvasElement;
	let wrap: HTMLDivElement;

	const combH = 42;

	function draw() {
		if (!canvas) return;
		const s = surface(canvas);
		if (!s) return;
		if (!result) return;
		const { x, truth, md, dkde, dkdeOracle, p, mu, sigma, y } = result;

		const pad = { t: 22, r: 18, b: 32 + combH, l: 46 };
		const shown: Float64Array[] = [truth];
		if (show.md) shown.push(md);
		if (show.dkde) shown.push(dkde);
		if (show.oracle) shown.push(dkdeOracle);
		const top = maxOf(...shown) * 1.14;
		const bottom = Math.min(minOf(...shown) * 1.2, -top * 0.06);

		const f: Frame = {
			x: linear([x[0], x[x.length - 1]], [pad.l, s.w - pad.r]),
			y: linear([bottom, top], [s.h - pad.b, pad.t]),
			pad
		};
		drawAxes(s, f, {
			xLabel: 'x',
			ink3: token('--ink-3'),
			ink4: token('--ink-4')
		});

		// the observations, as a rug just under the axis
		const obs = token('--obs');
		s.ctx.save();
		s.ctx.strokeStyle = obs;
		s.ctx.globalAlpha = 0.32;
		s.ctx.lineWidth = 1;
		s.ctx.beginPath();
		const y0 = f.y(0);
		for (let i = 0; i < y.length; i++) {
			const px = Math.round(f.x(y[i])) + 0.5;
			if (px < pad.l || px > s.w - pad.r) continue;
			s.ctx.moveTo(px, y0);
			s.ctx.lineTo(px, y0 + 7);
		}
		s.ctx.stroke();
		s.ctx.restore();

		area(s, f, x, truth, token('--truth'), 0.07);
		if (show.oracle)
			path(s, f, x, dkdeOracle, {
				color: token('--dkde'),
				width: 1.3,
				dash: [4, 3],
				alpha: 0.75
			});
		if (show.dkde) path(s, f, x, dkde, { color: token('--dkde'), width: 1.9, glow: 9 });
		if (show.md) path(s, f, x, md, { color: token('--md'), width: 2.1, glow: 12 });
		path(s, f, x, truth, { color: token('--truth'), width: 1.6, alpha: 0.95 });

		// ── the comb: the mixture's atoms ─────────────────────────────────────
		if (show.md) {
			const cTop = s.h - combH - 6;
			const cBot = s.h - 12;
			let pMax = 0;
			for (let j = 0; j < p.length; j++) if (p[j] > pMax) pMax = p[j];
			s.ctx.save();
			s.ctx.strokeStyle = token('--line');
			s.ctx.lineWidth = 1;
			s.ctx.beginPath();
			s.ctx.moveTo(pad.l, cBot + 0.5);
			s.ctx.lineTo(s.w - pad.r, cBot + 0.5);
			s.ctx.stroke();

			for (let j = 0; j < mu.length; j++) {
				const px = f.x(mu[j]);
				if (px < pad.l - 2 || px > s.w - pad.r + 2) continue;
				const wgt = pMax > 0 ? p[j] / pMax : 0;
				const h = 6 + wgt * (cBot - cTop - 6);
				s.ctx.globalAlpha = wgt < 0.004 ? 0.2 : 1;
				s.ctx.strokeStyle = wgt < 0.004 ? token('--ink-4') : token('--md');
				s.ctx.lineWidth = wgt < 0.004 ? 1 : 2.5;
				s.ctx.shadowColor = token('--md');
				s.ctx.shadowBlur = wgt < 0.004 ? 0 : 8 * wgt;
				s.ctx.beginPath();
				s.ctx.moveTo(px, cBot);
				s.ctx.lineTo(px, cBot - h);
				s.ctx.stroke();
			}
			s.ctx.restore();

			s.ctx.font = '10px "Inter Variable", system-ui, sans-serif';
			s.ctx.fillStyle = token('--ink-4');
			s.ctx.textAlign = 'left';
			s.ctx.textBaseline = 'bottom';
			s.ctx.fillText(`${mu.length} components, σ = ${sigma.toFixed(2)}`, pad.l, cTop + 4);
		}
	}

	onMount(() => {
		const ro = new ResizeObserver(() => draw());
		ro.observe(wrap);
		draw();
		return () => ro.disconnect();
	});

	$effect(() => {
		void [result, show.md, show.dkde, show.oracle];
		draw();
	});
</script>

<div bind:this={wrap} class="absolute inset-0">
	<canvas bind:this={canvas} class="block h-full w-full"></canvas>
	{#if !result}
		<p
			class="t-body absolute inset-0 grid place-items-center text-[12px]"
			style={failed ? 'color:var(--bad)' : undefined}
		>
			{#if failed}that fit did not converge — resample{:else}fitting<Dots />{/if}
		</p>
	{/if}
</div>
