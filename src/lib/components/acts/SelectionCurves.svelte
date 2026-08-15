<script lang="ts">
	/* The two selection curves, small. σ by cross-validated log-likelihood
	   (§2.2.4) and L by the elbow in the metric (§2.2.5, Figure 1).

	   Worth showing side by side because they behave so differently. The metric
	   curve has a clean knee — that is why the paper's rule works. The likelihood
	   curve climbs steeply out of the small-σ danger zone and then goes almost
	   flat, and the flat part is where near-identifiability lives: the data
	   genuinely cannot distinguish those scales. */

	import { onMount } from 'svelte';
	import { surface, linear, path, token, type Frame } from '$lib/viz/canvas';
	import type { SampleResult } from '$lib/engine/engine';

	let { result }: { result: SampleResult | null } = $props();

	let c1: HTMLCanvasElement;
	let c2: HTMLCanvasElement;
	let wrap: HTMLDivElement;

	function mini(
		canvas: HTMLCanvasElement,
		xs: number[],
		ys: number[],
		pick: number,
		color: string,
		logX: boolean
	) {
		const s = surface(canvas);
		if (!s || xs.length < 2) return;
		const pad = { t: 8, r: 8, b: 14, l: 8 };
		const tx = logX ? xs.map(Math.log) : xs;
		let lo = Infinity;
		let hi = -Infinity;
		for (const v of ys) {
			if (v < lo) lo = v;
			if (v > hi) hi = v;
		}
		if (hi - lo < 1e-12) hi = lo + 1;
		const f: Frame = {
			x: linear([tx[0], tx[tx.length - 1]], [pad.l, s.w - pad.r]),
			y: linear([lo - (hi - lo) * 0.1, hi + (hi - lo) * 0.12], [s.h - pad.b, pad.t]),
			pad
		};
		path(s, f, tx, ys, { color, width: 1.5, glow: 6 });
		// the chosen point
		const px = f.x(logX ? Math.log(pick) : pick);
		s.ctx.save();
		s.ctx.strokeStyle = token('--ink-4');
		s.ctx.setLineDash([2, 3]);
		s.ctx.beginPath();
		s.ctx.moveTo(px, pad.t);
		s.ctx.lineTo(px, s.h - pad.b);
		s.ctx.stroke();
		s.ctx.restore();
		const i = tx.reduce(
			(best, v, k) =>
				Math.abs(v - (logX ? Math.log(pick) : pick)) <
				Math.abs(tx[best] - (logX ? Math.log(pick) : pick))
					? k
					: best,
			0
		);
		s.ctx.beginPath();
		s.ctx.arc(px, f.y(ys[i]), 3, 0, Math.PI * 2);
		s.ctx.fillStyle = color;
		s.ctx.shadowColor = color;
		s.ctx.shadowBlur = 8;
		s.ctx.fill();
	}

	function draw() {
		if (!result || !c1) return;
		mini(
			c1,
			result.sigmaCurve.map((d) => d.sigma),
			result.sigmaCurve.map((d) => d.logLik),
			result.sigma,
			token('--md'),
			true
		);
		mini(
			c2,
			result.elbow.map((d) => d.L),
			result.elbow.map((d) => Math.log(Math.max(d.metric, 1e-12))),
			result.L,
			token('--obs'),
			false
		);
	}

	onMount(() => {
		const ro = new ResizeObserver(draw);
		ro.observe(wrap);
		draw();
		return () => ro.disconnect();
	});

	$effect(() => {
		void result;
		draw();
	});
</script>

<div bind:this={wrap} class="space-y-2" data-tour="selection">
	<div>
		<div class="flex items-baseline justify-between">
			<span class="t-body">CV log-likelihood vs σ</span>
			<span class="t-num text-[10px] text-[var(--md)]"
				>{result ? result.sigma.toFixed(2) : '—'}</span
			>
		</div>
		<canvas bind:this={c1} class="block h-[62px] w-full"></canvas>
	</div>
	<div>
		<div class="flex items-baseline justify-between">
			<span class="t-body">log metric vs L</span>
			<span class="t-num text-[10px] text-[var(--obs)]">{result ? result.L : '—'}</span>
		</div>
		<canvas bind:this={c2} class="block h-[62px] w-full"></canvas>
	</div>
	<p class="t-body pt-1">
		The metric has a knee; the likelihood has a plateau. On the plateau the data cannot tell the
		scales apart — that is the near-identifiability §2.2.4 warns about, not a bug in the plot.
	</p>
</div>
