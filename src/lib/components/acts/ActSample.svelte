<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import Panel from '$lib/components/ui/Panel.svelte';
	import Dots from '$lib/components/ui/Dots.svelte';
	import Legend from '$lib/components/ui/Legend.svelte';
	import SamplePlot from './SamplePlot.svelte';
	import SelectionCurves from './SelectionCurves.svelte';
	import { ICON } from '$lib/icons';
	import { controls } from '$lib/state.svelte';
	import type { Engine, SampleResult } from '$lib/engine/engine';

	let { engine }: { engine: Engine | null } = $props();

	let result = $state<SampleResult | null>(null);
	let busy = $state(false);
	let failed = $state(false);
	let show = $state({ md: true, dkde: true, oracle: false });

	let seq = 0;
	$effect(() => {
		const spec = {
			density: controls.density,
			error: controls.error,
			n: controls.n,
			replications: 1,
			seed: controls.seed,
			nsr: controls.effectiveNsr
		};
		if (!engine) return;
		const mine = ++seq;
		busy = true;
		failed = false;
		engine
			.sample(spec)
			.then((r) => {
				if (mine === seq) result = r;
			})
			.catch(() => {
				if (mine === seq) failed = true;
			})
			.finally(() => {
				if (mine === seq) busy = false;
			});
	});

	const ratio = $derived(result && result.iseDkde > 0 ? result.iseMd / result.iseDkde : null);
</script>

<div class="grid gap-3 lg:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
	<!-- The body is a column and the well is its flexible child, so the figure
	     takes whatever height the row ends up needing. It used to be a fixed
	     318px next to a taller stack of readouts, which left a slab of dead
	     panel under the plot. -->
	<Panel
		icon={ICON.mixture}
		title="one draw"
		accent="var(--md)"
		note="n = {controls.n}"
		bodyClass="flex flex-col gap-2"
	>
		{#snippet tools()}
			<Legend
				entries={[
					{ label: 'truth', color: 'var(--truth)', width: 1.6 },
					{
						label: 'minimum distance',
						color: 'var(--md)',
						width: 2.1,
						on: show.md,
						toggle: () => (show.md = !show.md)
					},
					{
						label: 'kernel',
						color: 'var(--dkde)',
						width: 1.9,
						on: show.dkde,
						toggle: () => (show.dkde = !show.dkde)
					},
					{
						label: 'kernel, oracle bandwidth',
						color: 'var(--dkde)',
						width: 1.3,
						dash: '4 3',
						on: show.oracle,
						toggle: () => (show.oracle = !show.oracle),
						title: 'The bandwidth minimising true ISE — unavailable to any real analyst'
					}
				]}
			/>
			<button
				class="btn"
				onclick={() => controls.reseed()}
				disabled={busy}
				title="new sample"
				aria-label="new sample"
			>
				<HugeiconsIcon icon={ICON.redraw} size={14} strokeWidth={1.9} />
			</button>
		{/snippet}
		<div class="well well-fill min-h-[19rem]" data-tour="sample-plot">
			<SamplePlot {result} {show} {failed} />
		</div>
		<p class="t-body">
			The comb under the axis <em>is</em> the estimate — mixing weights on equally spaced normals. Components
			too far out get exactly zero weight; the program decides its own support.
		</p>
	</Panel>

	<div class="grid content-start gap-3">
		<div data-tour="sample-ise">
			<Panel icon={ICON.measure} title="this draw" accent="var(--ink-2)">
				{#if result}
					<table class="data">
						<tbody>
							<tr>
								<td style="color:var(--md)">minimum distance</td>
								<td class="t-num" style="color:var(--md)">{result.iseMd.toFixed(4)}</td>
							</tr>
							<tr>
								<td style="color:var(--dkde)">deconvoluting kernel</td>
								<td class="t-num" style="color:var(--dkde)">{result.iseDkde.toFixed(4)}</td>
							</tr>
							<tr>
								<td>— at its oracle bandwidth</td>
								<td class="t-num">{result.iseDkdeOracle.toFixed(4)}</td>
							</tr>
							<tr>
								<td>components L / scale σ</td>
								<td class="t-num">{result.L} / {result.sigma.toFixed(2)}</td>
							</tr>
						</tbody>
					</table>
					{#if ratio}
						<p class="t-body mt-2">
							ISE against the truth. Here minimum distance is
							<b style="color:{ratio < 1 ? 'var(--good)' : 'var(--warn)'}"
								>{ratio < 1 ? `${(1 / ratio).toFixed(1)}× better` : `${ratio.toFixed(1)}× worse`}</b
							>. One draw proves nothing — that is Act III.
						</p>
					{/if}
				{:else}
					<p class="t-body">
						{#if failed}—{:else}fitting<Dots />{/if}
					</p>
				{/if}
			</Panel>
		</div>

		<!-- Always mounted. Both canvases are a fixed 62px, so this panel is the
		     same height empty as full — and the figure in the left column, which
		     stretches to whatever height this column needs, does not jump 118px
		     the moment the first fit lands. -->
		<Panel icon={ICON.select} title="how σ and L were chosen" accent="var(--ink-2)">
			<SelectionCurves {result} />
		</Panel>
	</div>
</div>
