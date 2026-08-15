<script lang="ts">
	/* Act III.
	 *
	 * The run does not block and it does not spin: the worker hands back each
	 * batch of replications as it lands, and the figure is redrawn from twenty
	 * fits, then forty, then sixty. Watching the band narrow *is* the progress
	 * indicator, and it happens to be the act's own argument — one sample proves
	 * nothing, and you can see how little it proves while the rest arrive.
	 */

	import { HugeiconsIcon } from '@hugeicons/svelte';
	import Panel from '$lib/components/ui/Panel.svelte';
	import Dots from '$lib/components/ui/Dots.svelte';
	import EnsembleFan from './EnsembleFan.svelte';
	import IseStrip from './IseStrip.svelte';
	import TableRepro from './TableRepro.svelte';
	import { token } from '$lib/viz/canvas';
	import { ICON } from '$lib/icons';
	import { controls, nav } from '$lib/state.svelte';
	import { studyCache, studyKey } from '$lib/engine/cache';
	import { summarize } from '$lib/stats/ise';
	import { lookup, TABLE_1, TABLE_2, TABLE_3, TABLE_4 } from '$lib/stats/tables';
	import type { Engine } from '$lib/engine/engine';
	import type { StudyResult } from '$lib/engine/protocol';

	let { engine, busy = $bindable(false) }: { engine: Engine | null; busy?: boolean } = $props();

	let study = $state<StudyResult | null>(null);
	let error = $state<string | null>(null);
	/* `busy` is the whole engine — the table below shares it, and only one run can
	   own the worker. This is *this* panel's run, so a table reproduction greys
	   the button out without claiming these figures are being redrawn. */
	let mine = $state(false);

	const spec = $derived({
		density: controls.density,
		error: controls.error,
		n: controls.n,
		replications: controls.replications,
		seed: controls.seed,
		nsr: controls.effectiveNsr
	});

	/* What is on screen is whatever has been computed for the *current* settings,
	   and nothing else. Changing a control does not blank the figure by hand —
	   the cache lookup simply misses, and a miss is an empty well. Changing it
	   back is a hit, and instant. */
	const cached = $derived(studyCache.get(studyKey(spec)) ?? null);
	$effect(() => {
		study = cached;
		if (cached) error = null;
	});

	async function run(speculative = false) {
		if (!engine || busy) return;
		const asked = { ...spec };
		const key = studyKey(asked);
		// Speculative work never redoes what is already known; an explicit press
		// always does, because "run" that does nothing is not a button.
		if (speculative && studyCache.has(key)) return;
		if (!speculative) studyCache.drop(key);
		busy = true;
		mine = !speculative;
		error = null;
		try {
			engine.cancel();
			const r = await engine.study(asked);
			studyCache.set(key, r);
			if (key === studyKey(spec)) study = r;
		} catch (e) {
			if (!speculative) error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
			mine = false;
		}
	}

	/* Work ahead. A cell is about four seconds, so a reader who changes the
	   density and keeps reading finds Act III already drawn by the time they
	   scroll to it. Debounced, because dragging the noise slider walks through
	   a hundred configurations nobody wants computed. */
	$effect(() => {
		const key = studyKey(spec);
		if (!engine || !nav.warmed || studyCache.has(key)) return;
		const t = setTimeout(() => void run(true), 900);
		return () => clearTimeout(t);
	});

	const stats = $derived(study ? summarize(study.iseMd) : null);
	const dkdeStats = $derived(study?.iseDkde ? summarize(study.iseDkde) : null);
	const pub = $derived(
		lookup(controls.error === 'normal' ? TABLE_1 : TABLE_3, controls.n, controls.density)
	);
	const pubDkde = $derived(
		lookup(controls.error === 'normal' ? TABLE_2 : TABLE_4, controls.n, controls.density)
	);
</script>

<div class="grid gap-3 lg:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
	<Panel
		icon={ICON.replicate}
		title="{controls.replications} replications"
		accent="var(--md)"
		note="pointwise median and interquartile band"
		bodyClass="flex flex-col gap-2"
	>
		{#snippet tools()}
			{#if mine}
				<span class="cite">fitting {controls.replications} replications<Dots /></span>
			{:else if study}
				<span class="cite t-num"
					>{study.solves.toLocaleString()} solves · {(study.elapsedMs / 1000).toFixed(2)}s</span
				>
			{/if}
			<button
				class="btn btn-go justify-center"
				style="min-inline-size:5.5rem"
				onclick={() => run()}
				disabled={busy || !engine}
			>
				<HugeiconsIcon icon={ICON.run} size={13} strokeWidth={2.1} />
				{mine ? 'running' : study ? 'rerun' : 'run'}
			</button>
		{/snippet}

		<div class="grid min-h-[15rem] flex-1 gap-2 sm:grid-cols-2" data-tour="ensemble-fans">
			<EnsembleFan
				x={study?.x ?? new Float64Array()}
				truth={study?.truth ?? new Float64Array()}
				curves={study?.mdCurves ?? null}
				color={token('--md', '#5fe8d0')}
				label="minimum distance"
				idleLine="{controls.replications} mixture fits, drawn as a median and an interquartile band."
			/>
			<EnsembleFan
				x={study?.x ?? new Float64Array()}
				truth={study?.truth ?? new Float64Array()}
				curves={study?.dkdeCurves ?? null}
				color={token('--dkde', '#ffb15e')}
				label="deconvoluting kernel"
				idleLine="The same replications, run through the kernel estimator."
			/>
		</div>
		<p class="t-body">
			{#if error}
				<span style="color:var(--bad)">{error}</span>
			{:else}
				Same vertical scale. The kernel estimator's band is wider and dips below zero in the tails;
				a mixture cannot, because it is a density by construction.
			{/if}
		</p>
	</Panel>

	<!-- One panel, so let it take the row's full height rather than leaving a
	     ragged gap beside a tall figure. -->
	<div class="grid gap-3">
		<Panel icon={ICON.paper} title="against the paper" accent="var(--ink-2)">
			{#if stats}
				<table class="data">
					<thead>
						<tr><th></th><th>here</th><th>paper</th></tr>
					</thead>
					<tbody>
						<tr>
							<td style="color:var(--md)">min. distance</td>
							<td class="t-num" style="color:var(--md)">{stats.median.toFixed(4)}</td>
							<td class="t-num">{pub ? pub.median.toFixed(4) : '—'}</td>
						</tr>
						{#if dkdeStats}
							<tr>
								<td style="color:var(--dkde)">kernel</td>
								<td class="t-num" style="color:var(--dkde)">{dkdeStats.median.toFixed(4)}</td>
								<td class="t-num">{pubDkde ? pubDkde.median.toFixed(4) : '—'}</td>
							</tr>
						{/if}
					</tbody>
				</table>
				{#if pub}
					{@const r = stats.median / pub.median}
					<p class="t-body mt-2">
						Within <b style="color:{r > 0.6 && r < 1.7 ? 'var(--good)' : 'var(--warn)'}"
							>{r < 1 ? `${(1 / r).toFixed(2)}×` : `${r.toFixed(2)}×`}</b
						> of the printed median.
					</p>
				{/if}
				<div class="rule my-2"></div>
				<IseStrip values={study!.iseMd} color={token('--md', '#5fe8d0')} />
			{:else}
				<p class="t-body">
					Median ISE over the whole run, beside the number printed in the dissertation.
				</p>
			{/if}
		</Panel>
	</div>
</div>

<div class="mt-3">
	<Panel
		icon={ICON.table}
		title="reproduce the table"
		accent="var(--truth)"
		note="live medians beside the printed ones"
	>
		<TableRepro {engine} bind:locked={busy} />
	</Panel>
</div>
