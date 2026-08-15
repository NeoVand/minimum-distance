<script lang="ts">
	/* Minimum distance against Hall & Yao, as pointwise quartile bands.
	   The zero line is drawn heavier than usual because crossing it is the
	   finding: a Fourier-inverted estimate is not constrained to be a density,
	   and this one is not one. */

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
	import { pointwiseQuartiles } from '$lib/stats/ise';
	import type { LreResult } from '$lib/engine/engine';
	import type { Density } from '$lib/stats/densities';

	let {
		result,
		target,
		idleLine
	}: { result: LreResult | null; target: Density; idleLine: string } = $props();

	let canvas: HTMLCanvasElement;
	let wrap: HTMLDivElement;
	const pad = { t: 22, r: 18, b: 30, l: 46 };

	const bands = $derived.by(() => {
		if (!result) return null;
		const nx = result.x.length;
		const R = result.iseMd.length;
		const split = (flat: Float64Array) => {
			const rows: Float64Array[] = [];
			for (let r = 0; r < R; r++) rows.push(flat.subarray(r * nx, (r + 1) * nx) as Float64Array);
			return pointwiseQuartiles(rows);
		};
		return { md: split(result.mdCurves), hy: split(result.hyCurves) };
	});

	function draw() {
		if (!canvas) return;
		const s = surface(canvas);
		if (!s) return;
		if (!result || !bands) return;
		const ink = { ink3: token('--ink-3'), ink4: token('--ink-4') };
		const { x, truth } = result;
		const top = maxOf(truth, bands.md.q3, bands.hy.q3) * 1.12;
		const bottom = Math.min(minOf(bands.hy.q1, bands.md.q1) * 1.15, -top * 0.14);
		const f: Frame = {
			x: linear([x[0], x[x.length - 1]], [pad.l, s.w - pad.r]),
			y: linear([bottom, top], [s.h - pad.b, pad.t]),
			pad
		};
		drawAxes(s, f, { xLabel: 'z', ...ink });

		// the region below zero — where a density estimate has no business being
		const zero = f.y(0);
		s.ctx.save();
		s.ctx.fillStyle = token('--bad');
		s.ctx.globalAlpha = 0.05;
		s.ctx.fillRect(pad.l, zero, s.w - pad.l - pad.r, s.h - pad.b - zero);
		s.ctx.restore();

		const drawBand = (b: ReturnType<typeof pointwiseQuartiles>, color: string) => {
			s.ctx.save();
			s.ctx.beginPath();
			s.ctx.rect(pad.l, pad.t - 4, s.w - pad.l - pad.r, s.h - pad.t - pad.b + 8);
			s.ctx.clip();
			s.ctx.beginPath();
			for (let i = 0; i < x.length; i++) {
				const px = f.x(x[i]);
				if (i === 0) s.ctx.moveTo(px, f.y(b.q3[i]));
				else s.ctx.lineTo(px, f.y(b.q3[i]));
			}
			for (let i = x.length - 1; i >= 0; i--) s.ctx.lineTo(f.x(x[i]), f.y(b.q1[i]));
			s.ctx.closePath();
			s.ctx.globalAlpha = 0.14;
			s.ctx.fillStyle = color;
			s.ctx.fill();
			s.ctx.restore();
			path(s, f, x, b.median, { color, width: 2, glow: 10 });
		};

		area(s, f, x, truth, token('--truth'), 0.06);
		drawBand(bands.hy, token('--hy'));
		drawBand(bands.md, token('--md'));
		path(s, f, x, truth, { color: token('--truth'), width: 1.6 });

		// the zero line, drawn to be noticed
		s.ctx.save();
		s.ctx.strokeStyle = token('--bad');
		s.ctx.globalAlpha = 0.55;
		s.ctx.lineWidth = 1;
		s.ctx.setLineDash([5, 4]);
		s.ctx.beginPath();
		s.ctx.moveTo(pad.l, zero + 0.5);
		s.ctx.lineTo(s.w - pad.r, zero + 0.5);
		s.ctx.stroke();
		s.ctx.restore();
	}

	onMount(() => {
		const ro = new ResizeObserver(draw);
		ro.observe(wrap);
		draw();
		return () => ro.disconnect();
	});

	$effect(() => {
		void [result, bands, target];
		draw();
	});
</script>

<div bind:this={wrap} class="absolute inset-0">
	<canvas bind:this={canvas} class="block h-full w-full"></canvas>
	{#if !result}
		<p class="t-body absolute inset-0 grid place-items-center px-6 text-center text-[12px]">
			{idleLine}
		</p>
	{/if}
</div>
