<script lang="ts">
	/* Act IV — Figure 12, as the small multiples it always was.
	 *
	 * The 3D waterfall made its point out of an additive-blending accident: the
	 * three laws "burned white" where they coincided, which is a fact about the
	 * blend mode, not about the statistics, and one orbit destroyed it.
	 *
	 * Figure 12 in the dissertation is twelve small panels of three curves. That
	 * is the correct form and it needs no interaction: put six of them in a row
	 * and the collapse at n = 3 and the separation at n = 250 are both on screen
	 * at once, side by side, which is precisely the comparison being claimed.
	 * The L¹ separation is printed under each panel so "they look the same" comes
	 * with a number.
	 */

	import { onMount } from 'svelte';
	import { surface, linear, path, maxOf, token, type Frame } from '$lib/viz/canvas';
	import { residualDensity } from '$lib/stats/lre';
	import { FIG12_LAWS } from '$lib/stats/densities';

	let { ns = [3, 5, 10, 25, 60, 250], height = 104 }: { ns?: number[]; height?: number } = $props();

	let wrap: HTMLDivElement;
	let canvases: HTMLCanvasElement[] = $state([]);

	const NX = 260;
	const grid = (() => {
		const x = new Float64Array(NX);
		for (let i = 0; i < NX; i++) x[i] = -4 + (8 * i) / (NX - 1);
		return x;
	})();

	/** Exact, by Fourier inversion of Eq. (3.4). Computed once. */
	const panels = $derived.by(() =>
		ns.map((n) => {
			const curves = FIG12_LAWS.map((law) => residualDensity((t) => law.cf(t), grid, n));
			const dx = grid[1] - grid[0];
			let l1 = 0;
			for (let i = 0; i < NX; i++) l1 += Math.abs(curves[0][i] - curves[2][i]);
			return { n, curves, sep: l1 * dx };
		})
	);

	function draw() {
		const colors = [token('--md'), token('--dkde'), token('--hy')];
		panels.forEach((p, k) => {
			const c = canvases[k];
			if (!c) return;
			const s = surface(c);
			if (!s) return;
			const pad = { t: 6, r: 5, b: 12, l: 5 };
			const f: Frame = {
				x: linear([grid[0], grid[NX - 1]], [pad.l, s.w - pad.r]),
				y: linear([0, maxOf(...p.curves) * 1.12], [s.h - pad.b, pad.t]),
				pad
			};
			// baseline only — six panels of full axes would be all chrome
			s.ctx.strokeStyle = token('--line-soft');
			s.ctx.lineWidth = 1;
			s.ctx.beginPath();
			s.ctx.moveTo(pad.l, Math.round(f.y(0)) + 0.5);
			s.ctx.lineTo(s.w - pad.r, Math.round(f.y(0)) + 0.5);
			s.ctx.stroke();
			p.curves.forEach((v, i) => path(s, f, grid, v, { color: colors[i], width: 1.5, glow: 5 }));
		});
	}

	onMount(() => {
		const ro = new ResizeObserver(draw);
		ro.observe(wrap);
		draw();
		return () => ro.disconnect();
	});

	$effect(() => {
		void panels;
		draw();
	});
</script>

<div
	bind:this={wrap}
	data-tour="residual-strip"
	class="grid gap-1.5"
	style="grid-template-columns:repeat({ns.length},1fr)"
>
	{#each panels as p, k (p.n)}
		<div class="min-w-0">
			<div class="well">
				<canvas bind:this={canvases[k]} class="block w-full" style="height:{height}px"></canvas>
			</div>
			<div class="mt-1 flex items-baseline justify-between px-0.5">
				<span class="t-num text-[10px]" style="color:var(--ink-2)">n={p.n}</span>
				<span
					class="t-num text-[10px]"
					style="color:{p.sep < 0.16 ? 'var(--bad)' : p.sep < 0.26 ? 'var(--warn)' : 'var(--good)'}"
					title="L¹ distance between the normal and uniform curves">{p.sep.toFixed(3)}</span
				>
			</div>
		</div>
	{/each}
</div>
