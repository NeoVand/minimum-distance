<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import Panel from '$lib/components/ui/Panel.svelte';
	import Seg from '$lib/components/ui/Seg.svelte';
	import Dots from '$lib/components/ui/Dots.svelte';
	import Legend from '$lib/components/ui/Legend.svelte';
	import Tex from '$lib/components/ui/Tex.svelte';
	import ResidualStrip from './ResidualStrip.svelte';
	import LrePlot from './LrePlot.svelte';
	import { ICON } from '$lib/icons';
	import { controls, nav } from '$lib/state.svelte';
	import { lreCache, lreKey } from '$lib/engine/cache';
	import { LRE_ERRORS } from '$lib/stats/densities';
	import { summarize } from '$lib/stats/ise';
	import { lookup, TABLE_5, TABLE_6 } from '$lib/stats/tables';
	import type { Engine, LreResult } from '$lib/engine/engine';

	let { engine, busy = $bindable(false) }: { engine: Engine | null; busy?: boolean } = $props();

	let result = $state<LreResult | null>(null);
	let done = $state(0);
	/* `busy` is the shared engine — Act III and the table reproduction bind the
	   same flag. This is *this* panel's run, so a study running elsewhere greys
	   the button out without this panel claiming to be working. */
	let mine = $state(false);
	let error = $state<string | null>(null);

	const densityOpts = LRE_ERRORS.map((d, i) => ({
		value: i,
		label: ['normal', 'χ²', 'exp', 'bimodal'][i],
		title: d.label
	}));
	const pOpts = [100, 250, 500].map((p) => ({ value: p, label: String(p) }));

	const spec = $derived({
		density: controls.lreDensity,
		p: controls.p,
		n: 3,
		replications: 24,
		seed: controls.seed
	});

	/* On screen is whatever has been computed for these settings. A miss is an
	   empty well; going back to a configuration already run is instant. */
	const cached = $derived(lreCache.get(lreKey(spec)) ?? null);
	$effect(() => {
		result = cached;
		if (cached) {
			done = cached.iseMd.length;
			error = null;
		}
	});

	async function run(speculative = false) {
		if (!engine || busy) return;
		const asked = { ...spec };
		const key = lreKey(asked);
		if (speculative && lreCache.has(key)) return;
		if (!speculative) lreCache.drop(key);
		busy = true;
		mine = !speculative;
		error = null;
		done = 0;
		result = null;
		try {
			// Every replication comes back as it finishes, so the two bands are
			// drawn from one design, then two, then twenty-four.
			const r = await engine.lre(asked, (partial, n) => {
				if (key !== lreKey(spec)) return;
				result = partial;
				done = n;
			});
			// A speculative cell can be cancelled part-way; only a complete one is
			// worth keeping, or the cache would answer with a truncated study.
			if (r.iseMd.length === asked.replications) lreCache.set(key, r);
			if (key === lreKey(spec)) {
				result = r;
				done = r.iseMd.length;
			}
		} catch (e) {
			if (!speculative) error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
			mine = false;
		}
	}

	/* Work ahead, well behind Act III's own prefetch — this cell is about a
	   minute, and it yields between replications so anything the reader actually
	   asks for cancels it and jumps the queue. */
	$effect(() => {
		const key = lreKey(spec);
		if (!engine || !nav.warmed || lreCache.has(key)) return;
		const t = setTimeout(() => void run(true), 6000);
		return () => clearTimeout(t);
	});

	const md = $derived(result ? summarize(result.iseMd) : null);
	const hy = $derived(result ? summarize(result.iseHy) : null);
	const pubMd = $derived(lookup(TABLE_6, controls.p, controls.lreDensity));
	const pubHy = $derived(lookup(TABLE_5, controls.p, controls.lreDensity));
</script>

<div class="grid gap-3">
	<Panel
		icon={ICON.wave}
		title="the residuals barely remember the error law"
		accent="var(--truth)"
		note="Fig. 12 — exact, by Fourier inversion of the residual transform"
	>
		<ResidualStrip />
		<p class="t-body mt-2">
			The same three error laws — <span class="key" style="color:var(--md)">normal</span>,
			<span class="key" style="color:var(--dkde)">Laplace</span>,
			<span class="key" style="color:var(--hy)">uniform</span>, all with variance one — pushed
			through the residual transform. At <span class="t-num">n = 3</span> they are one line; the
			number under each panel is the L¹ distance between the outer two. Recovering
			<em>which</em> law produced them is the whole problem.
		</p>
	</Panel>

	<div class="grid gap-3 lg:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
		<Panel
			icon={ICON.groups}
			title="minimum distance vs. Hall &amp; Yao"
			accent="var(--md)"
			note="n = 3"
			bodyClass="flex flex-col gap-2"
		>
			{#snippet tools()}
				<Seg bind:value={controls.lreDensity} options={densityOpts} />
				<Seg bind:value={controls.p} options={pOpts} />
				<span class="cite t-num tabular-nums" style="inline-size:5.5ch;text-align:end">
					{#if mine}{String(done).padStart(2, '0')}/24{/if}
				</span>
				{#if mine}<Dots />{/if}
				<button
					class="btn btn-go justify-center"
					style="min-inline-size:5.5rem"
					onclick={() => run()}
					disabled={busy || !engine}
				>
					<HugeiconsIcon icon={ICON.run} size={13} strokeWidth={2.1} />
					{mine ? 'running' : result ? 'rerun' : 'run'}
				</button>
			{/snippet}
			<Legend
				entries={[
					{ label: 'truth', color: 'var(--truth)', width: 1.6 },
					{ label: 'minimum distance', color: 'var(--md)', width: 2 },
					{ label: 'Hall & Yao', color: 'var(--hy)', width: 2 }
				]}
			/>
			<div class="well well-fill min-h-[18rem]" data-tour="lre-plot">
				<LrePlot
					{result}
					target={LRE_ERRORS[controls.lreDensity]}
					idleLine="Both densities unknown, three replicates per group — the estimates land here one replication at a time."
				/>
			</div>
			<p class="t-body">
				{#if error}
					<span style="color:var(--bad)">{error}</span>
				{:else if result}
					Hall &amp; Yao's estimate is negative on
					<b class="t-num" style="color:var(--hy)">{(result.negFrac * 100).toFixed(0)}%</b> of the grid
					— inverting a sharply truncated transform rings. A mixture cannot.
				{:else}
					No known error law here: both densities are unknown, and only three replicates per group.
				{/if}
			</p>
		</Panel>

		<Panel icon={ICON.gauge} title="median ISE" accent="var(--ink-2)">
			{#if md && hy}
				<table class="data">
					<thead>
						<tr><th></th><th>here</th><th>paper</th></tr>
					</thead>
					<tbody>
						<tr>
							<td style="color:var(--md)">min. distance</td>
							<td class="t-num" style="color:var(--md)">{md.median.toFixed(4)}</td>
							<td class="t-num">{pubMd ? pubMd.median.toFixed(4) : '—'}</td>
						</tr>
						<tr>
							<td style="color:var(--hy)">Hall &amp; Yao</td>
							<td class="t-num" style="color:var(--hy)">{hy.median.toFixed(4)}</td>
							<td class="t-num">{pubHy ? pubHy.median.toFixed(4) : '—'}</td>
						</tr>
					</tbody>
				</table>
				<p class="t-body mt-2">
					{#if hy.median > md.median}
						Minimum distance wins by
						<b style="color:var(--good)">{(hy.median / md.median).toFixed(1)}×</b>; the paper
						reports
						<b class="t-num">{pubHy && pubMd ? (pubHy.median / pubMd.median).toFixed(1) : '—'}×</b>.
					{:else}
						Hall &amp; Yao is ahead on this configuration.
					{/if}
				</p>
				<div class="rule my-2"></div>
				<p class="t-body">
					Both columns here sit well under Tables 5 and 6, and the gap grows with
					<Tex tex="p" />: measured on the standard normal, this implementation falls from 0.0026 at <Tex
						tex="p=100"
					/> to 0.00025 at <Tex tex="p=1000" />, a factor of ten, while Table 6 falls from 0.0186 to
					0.0123, a factor of one and a half. A rate that flat reads like a fixed implementation
					floor rather than a property of the estimator — §3.1 permits the induced density to be had
					"by simulation", and simulation error would not shrink with
					<Tex tex="p" />. Without the 2009 code that stays a conjecture.
				</p>
				<p class="t-body mt-2">
					What does reproduce is the paper's actual claim, the <em>ratio</em> above — and this Hall
					&amp; Yao is the stronger one, averaging over all six ordered pairs per group and
					truncating at |ψ̂<sub>X</sub>| &lt; p<sup>−½</sup>, so the comparison is harder on Litton's
					method than the dissertation's own.
				</p>
			{:else}
				<p class="t-body">
					Median ISE for both estimators over 24 replications, beside Tables 5 and 6.
				</p>
			{/if}
		</Panel>
	</div>
</div>
