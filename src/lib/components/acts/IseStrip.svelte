<script lang="ts">
	/* The distribution of ISE across replications, as a strip of ticks with the
	   quartile box drawn over it. Every value is a mark — no binning, no density
	   estimate. The paper reports a median and an IQR precisely because the tail
	   is real, and a strip shows the tail without editorialising about it. */

	import { onMount } from 'svelte';
	import { surface, linear, token } from '$lib/viz/canvas';
	import { quantile } from '$lib/stats/ise';

	let { values, color }: { values: Float64Array; color: string } = $props();

	let canvas: HTMLCanvasElement;
	let wrap: HTMLDivElement;

	function draw() {
		if (!canvas) return;
		const s = surface(canvas);
		if (!s || !values.length) return;
		const pad = { l: 6, r: 6, t: 6, b: 16 };
		let hi = 0;
		for (let i = 0; i < values.length; i++) if (values[i] > hi) hi = values[i];
		const x = linear([0, hi * 1.04], [pad.l, s.w - pad.r]);
		const q1 = quantile(values, 0.25);
		const med = quantile(values, 0.5);
		const q3 = quantile(values, 0.75);

		const midY = (s.h - pad.b + pad.t) / 2;

		// the interquartile band
		s.ctx.fillStyle = color;
		s.ctx.globalAlpha = 0.13;
		s.ctx.fillRect(x(q1), pad.t, x(q3) - x(q1), s.h - pad.b - pad.t);
		s.ctx.globalAlpha = 1;

		// every replication
		s.ctx.strokeStyle = color;
		s.ctx.lineWidth = 1;
		s.ctx.globalAlpha = 0.5;
		s.ctx.beginPath();
		for (let i = 0; i < values.length; i++) {
			const px = Math.round(x(values[i])) + 0.5;
			s.ctx.moveTo(px, midY - 9);
			s.ctx.lineTo(px, midY + 9);
		}
		s.ctx.stroke();
		s.ctx.globalAlpha = 1;

		// the median
		s.ctx.strokeStyle = color;
		s.ctx.lineWidth = 2;
		s.ctx.shadowColor = color;
		s.ctx.shadowBlur = 8;
		s.ctx.beginPath();
		s.ctx.moveTo(Math.round(x(med)) + 0.5, pad.t);
		s.ctx.lineTo(Math.round(x(med)) + 0.5, s.h - pad.b);
		s.ctx.stroke();
		s.ctx.shadowBlur = 0;

		s.ctx.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
		s.ctx.fillStyle = token('--ink-4');
		s.ctx.textBaseline = 'bottom';
		s.ctx.textAlign = 'left';
		s.ctx.fillText('0', pad.l, s.h - 2);
		s.ctx.textAlign = 'right';
		s.ctx.fillText(hi.toFixed(3), s.w - pad.r, s.h - 2);
		s.ctx.textAlign = 'center';
		s.ctx.fillStyle = color;
		s.ctx.fillText(med.toFixed(4), Math.min(Math.max(x(med), 30), s.w - 30), s.h - 2);
	}

	onMount(() => {
		const ro = new ResizeObserver(draw);
		ro.observe(wrap);
		draw();
		return () => ro.disconnect();
	});

	$effect(() => {
		void values;
		draw();
	});
</script>

<div bind:this={wrap}>
	<canvas bind:this={canvas} class="block h-[56px] w-full"></canvas>
	<p class="t-body mt-1">
		One tick per replication; the band is the interquartile range, the bright line the median.
	</p>
</div>
