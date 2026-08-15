<script lang="ts">
	/* Act III, flattened.
	 *
	 * The 3D shelf extruded the replication index into a spatial axis — but that
	 * index is a nuisance label with no order of its own, so the depth axis
	 * carried no information, and the front rows hid the back ones. The thing it
	 * claimed to show (that one method's tails ripple and the other's do not) was
	 * the thing the geometry occluded.
	 *
	 * The paper's own figures already had the right idea: draw the pointwise
	 * median and the interquartile band. That is exactly what a hundred
	 * replications *mean*, it composites without occlusion, and two of them side
	 * by side on one scale is a comparison you can read in a second.
	 */

	import { onMount } from 'svelte';
	import {
		surface,
		linear,
		drawAxes,
		path,
		maxOf,
		minOf,
		token,
		type Frame
	} from '$lib/viz/canvas';
	import { pointwiseQuartiles } from '$lib/stats/ise';

	let {
		x,
		truth,
		curves,
		color,
		label,
		idleLine
	}: {
		x: Float64Array;
		truth: Float64Array;
		curves: Float64Array | null;
		color: string;
		label: string;
		idleLine: string;
	} = $props();

	let canvas: HTMLCanvasElement;
	let wrap: HTMLDivElement;

	const pad = { t: 10, r: 10, b: 20, l: 34 };

	const bands = $derived.by(() => {
		if (!curves || !x.length) return null;
		const nx = x.length;
		const R = Math.floor(curves.length / nx);
		if (R < 2) return null;
		const rows: Float64Array[] = [];
		for (let r = 0; r < R; r++) rows.push(curves.subarray(r * nx, (r + 1) * nx) as Float64Array);
		return pointwiseQuartiles(rows);
	});

	function draw() {
		if (!canvas) return;
		const s = surface(canvas);
		if (!s) return;
		if (!bands) return;
		const ink = { ink3: token('--ink-3'), ink4: token('--ink-4') };
		const top = maxOf(truth, bands.q3) * 1.1;
		const bottom = Math.min(minOf(bands.q1) * 1.15, -top * 0.05);
		const f: Frame = {
			x: linear([x[0], x[x.length - 1]], [pad.l, s.w - pad.r]),
			y: linear([bottom, top], [s.h - pad.b, pad.t]),
			pad
		};
		drawAxes(s, f, { ...ink, yTickCount: 3 });

		// below zero is where a density estimate has no business being
		const zero = f.y(0);
		if (bottom < 0) {
			s.ctx.save();
			s.ctx.fillStyle = token('--bad');
			s.ctx.globalAlpha = 0.06;
			s.ctx.fillRect(pad.l, zero, s.w - pad.l - pad.r, s.h - pad.b - zero);
			s.ctx.restore();
		}

		// the interquartile band
		s.ctx.save();
		s.ctx.beginPath();
		s.ctx.rect(pad.l, pad.t - 3, s.w - pad.l - pad.r, s.h - pad.t - pad.b + 6);
		s.ctx.clip();
		s.ctx.beginPath();
		for (let i = 0; i < x.length; i++) {
			const px = f.x(x[i]);
			if (i === 0) s.ctx.moveTo(px, f.y(bands.q3[i]));
			else s.ctx.lineTo(px, f.y(bands.q3[i]));
		}
		for (let i = x.length - 1; i >= 0; i--) s.ctx.lineTo(f.x(x[i]), f.y(bands.q1[i]));
		s.ctx.closePath();
		s.ctx.globalAlpha = 0.17;
		s.ctx.fillStyle = color;
		s.ctx.fill();
		s.ctx.restore();

		path(s, f, x, truth, { color: token('--truth'), width: 1.3, alpha: 0.8 });
		path(s, f, x, bands.median, { color, width: 2, glow: 9 });

		s.ctx.font = '10px var(--font-sans), sans-serif';
		s.ctx.fillStyle = color;
		s.ctx.textAlign = 'left';
		s.ctx.textBaseline = 'top';
		s.ctx.fillText(label, pad.l + 3, pad.t);
	}

	onMount(() => {
		const ro = new ResizeObserver(draw);
		ro.observe(wrap);
		draw();
		return () => ro.disconnect();
	});

	$effect(() => {
		void [bands, color, label];
		draw();
	});
</script>

<div bind:this={wrap} class="well well-fill">
	<canvas bind:this={canvas} class="absolute inset-0 block h-full w-full"></canvas>
	{#if !bands}
		<p class="t-body absolute inset-0 grid place-items-center px-6 text-center text-[12px]">
			{idleLine}
		</p>
	{/if}
</div>
