<script lang="ts">
	/* Reproduce Tables 1 and 3, cell by cell, live.
	 *
	 * Sixteen cells per error law, a hundred replications each. That is
	 * ~150 000 constrained least-squares problems for one table, which is a
	 * ludicrous thing to ask of a web page and takes about half a minute here.
	 *
	 * It is also the only claim on the page that cannot be argued with. Either
	 * the numbers land next to the printed ones or they do not.
	 */

	import { HugeiconsIcon } from '@hugeicons/svelte';
	import Dots from '$lib/components/ui/Dots.svelte';
	import { ICON } from '$lib/icons';
	import { TABLE_1, TABLE_3 } from '$lib/stats/tables';
	import { TARGETS } from '$lib/stats/densities';
	import { summarize } from '$lib/stats/ise';
	import { controls } from '$lib/state.svelte';
	import { studyCache, studyKey } from '$lib/engine/cache';
	import type { Engine } from '$lib/engine/engine';

	let { engine, locked = $bindable(false) }: { engine: Engine | null; locked?: boolean } = $props();

	type Cell = { median: number; iqr: number } | null;
	/** Bumped whenever a cell lands, to re-read the cache. */
	let filled = $state(0);
	let running = $state(false);
	let doneCells = $state(0);
	let elapsed = $state(0);
	let solves = $state(0);
	let reps = $state(40);
	let failure = $state<string | null>(null);
	/** Which error law the displayed numbers actually came from. */
	let ranLaw = $state<'normal' | 'laplace' | null>(null);
	/** The cell being computed right now, so the table shows where it is. */
	let at = $state<[number, number] | null>(null);
	let cancel = false;

	const table = $derived(
		ranLaw
			? ranLaw === 'normal'
				? TABLE_1
				: TABLE_3
			: controls.error === 'normal'
				? TABLE_1
				: TABLE_3
	);

	const specOf = (law: 'normal' | 'laplace', n: number, d: number) => ({
		density: d,
		error: law,
		n,
		replications: reps,
		seed: 20090801
	});

	/* Read straight out of the shared results cache rather than a local copy.
	   Sixteen cells is half a minute of arithmetic; throwing it away because the
	   reader scrolled off and back, or because they changed the replication count
	   and changed it back, was indefensible. A cell that has been computed shows
	   in full colour whether it was computed just now or ten minutes ago. */
	const live = $derived.by(() => {
		void filled;
		const law = ranLaw ?? controls.error;
		return table.sizes.map((n) =>
			[0, 1, 2, 3].map((d) => {
				const hit = studyCache.get(studyKey(specOf(law, n, d)));
				if (!hit) return null;
				const s = summarize(hit.iseMd);
				return { median: s.median, iqr: s.iqr } as Cell;
			})
		);
	});

	async function runAll() {
		if (!engine || running || locked) return;
		running = true;
		locked = true;
		// pin the error law for the whole run: switching it mid-flight would
		// relabel finished cells with the wrong source table
		const law = controls.error;
		const src = law === 'normal' ? TABLE_1 : TABLE_3;
		cancel = false;
		doneCells = 0;
		solves = 0;
		failure = null;
		ranLaw = law;
		const t0 = performance.now();
		try {
			engine.cancel();
			outer: for (let row = 0; row < src.sizes.length; row++) {
				for (let d = 0; d < 4; d++) {
					if (cancel) break outer;
					const spec = specOf(law, src.sizes[row], d);
					const key = studyKey(spec);
					if (studyCache.has(key)) {
						doneCells++;
						continue;
					}
					at = [row, d];
					const res = await engine.study(spec);
					studyCache.set(key, res);
					solves += res.solves;
					doneCells++;
					filled++;
					elapsed = performance.now() - t0;
				}
			}
		} catch (e) {
			failure = e instanceof Error ? e.message : String(e);
		} finally {
			running = false;
			locked = false;
			at = null;
		}
	}

	const ratio = (a: Cell, b: Cell) => (a && b && b.median > 0 ? a.median / b.median : null);
	/* Exactly a factor of two, because that is what the caption says. The band
	   used to be (0.55, 1.85), which is stricter than the words under it — a cell
	   at 1.9× read as a miss while the sentence called it a hit. */
	const tone = (r: number | null) =>
		r === null ? 'var(--ink-3)' : r >= 0.5 && r <= 2 ? 'var(--good)' : 'var(--dkde)';
</script>

<div data-tour="table-repro">
	<div class="mb-3 flex flex-wrap items-center justify-end gap-2">
		<span class="cite me-auto">{table.caption} · {table.source}</span>
		<label class="t-body flex items-center gap-1.5">
			reps
			<select
				class="btn"
				bind:value={reps}
				disabled={running}
				style="appearance:none;-webkit-appearance:none;padding-inline:0.5rem"
			>
				<option value={25}>25</option>
				<option value={40}>40</option>
				<option value={100}>100</option>
			</select>
		</label>
		<button class="btn btn-go" onclick={runAll} disabled={running || locked || !engine}>
			<HugeiconsIcon icon={ICON.run} size={13} strokeWidth={2.1} />
			{running ? `${doneCells} / 16 cells` : 'run all 16 cells'}
		</button>
		{#if running}
			<button class="btn" onclick={() => (cancel = true)}>
				<HugeiconsIcon icon={ICON.stop} size={13} strokeWidth={2.1} />
				stop
			</button>
		{/if}
	</div>

	<div class="overflow-x-auto">
		<table class="data repro">
			<thead>
				<tr>
					<th>{table.sizeLabel}</th>
					{#each TARGETS as t, i (t.id)}
						<th title={t.label}
							><span class="hd-long">{i + 1} — {t.label}</span><span class="hd-short">{i + 1}</span
							></th
						>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each table.sizes as size, row (size)}
					<tr>
						<td class="t-num">{size}</td>
						{#each [0, 1, 2, 3] as d (d)}
							{@const pub = table.cells[row][d]}
							{@const got = live[row][d]}
							{@const r = ratio(got, pub)}
							{@const here = at?.[0] === row && at?.[1] === d}
							<td>
								<div class="flex flex-col items-end gap-0.5 py-0.5">
									<!-- The waiting mark sits exactly where the number will land, so a
									     cell filling in does not shift its own line. -->
									<span style="color:{got ? tone(r) : 'var(--ink-4)'}">
										{#if got}{got.median.toFixed(4)}<span class="iqr opacity-45"
												>&nbsp;({got.iqr.toFixed(4)})</span
											>{:else if here}<span style="color:var(--md)"><Dots /></span>{:else}<span
												class="opacity-30">·</span
											>{/if}
									</span>
									<span class="text-[10px] opacity-45">
										{#if pub}{pub.median.toFixed(4)}<span class="iqr"
												>&nbsp;({pub.iqr.toFixed(4)})</span
											>{:else}—{/if}
									</span>
								</div>
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<!-- The columns are numbered rather than named at this width, and a `title`
	     is not reachable by touch, so the key is spelled out here instead. -->
	<p class="colkey t-body mt-3">
		{#each TARGETS as t, i (t.id)}<span class="me-3"
				><b style="color:var(--ink-3)">{i + 1}</b> {t.label}</span
			>{/each}
	</p>

	<p class="t-body mt-4 flex flex-wrap items-baseline gap-x-5 gap-y-1">
		<span
			>Top line is this browser, bottom line is the dissertation. <span style="color:var(--good)"
				>Green</span
			> means within a factor of two.</span
		>
		{#if failure}
			<span style="color:var(--bad)">{failure}</span>
		{:else if ranLaw && ranLaw !== controls.error}
			<span style="color:var(--warn)"
				>Showing <b>{ranLaw}</b> results — rerun for {controls.error}.</span
			>
		{/if}
		{#if doneCells}
			<span class="t-num ms-auto"
				>{solves.toLocaleString()} solves · {(elapsed / 1000).toFixed(1)}s</span
			>
		{/if}
	</p>
</div>

<style>
	/* Fixed layout. The columns are sized once from the header and never again,
	   so a cell going from a dot to 0.0143 (0.0091) does not widen its column and
	   shove every other number sideways — which it did, sixteen times a run. */
	.repro {
		table-layout: fixed;
		min-inline-size: 38rem;
	}
	.hd-short,
	.colkey {
		display: none;
	}
	/* On a phone the interquartile ranges come off and the density names shrink
	   to their numbers, which takes the table from 608px to about 280 — narrow
	   enough to read whole. The alternative was a sideways scroll inside the
	   panel, which hides half the comparison behind a gesture and makes the one
	   figure on the page that is a *table* the one you cannot see at a glance.
	   The medians are what the eye compares anyway; the spreads are still there
	   at any width worth reading them on. */
	@media (max-width: 720px) {
		.repro {
			min-inline-size: 0;
		}
		.repro .iqr {
			display: none;
		}
		.hd-long {
			display: none;
		}
		.hd-short {
			display: inline;
		}
		.colkey {
			display: block;
			font-size: 10.5px;
			line-height: 1.7;
			color: var(--ink-4);
		}
	}
</style>
