<script lang="ts">
	/* The problem, configured once, in one horizontal strip that follows you down
	   the page.

	   Every control is named. They used to be four bare icons — a crosshair, a
	   waveform, a hash and a pair of faders — which is fine once you know the
	   page and useless the first time you see it: nobody guesses that the faders
	   set Var(Z)/Var(X). The icon still carries the recognition, the word carries
	   the meaning, and the units sit next to the number they belong to.

	   These four are deliberately global. They define the *problem* — which
	   density is being recovered, through which error law, from how many
	   observations, at what noise level — and Acts 0 through III are four views
	   of that one problem, so a per-panel copy would be the same control drawn
	   four times. Settings that belong to a single figure live on that figure:
	   the curve switches in Act II, the group count in Act IV, the replication
	   count on the table. */

	import { HugeiconsIcon } from '@hugeicons/svelte';
	import Seg from './Seg.svelte';
	import { ICON } from '$lib/icons';
	import { controls } from '$lib/state.svelte';
	import { TARGETS } from '$lib/stats/densities';

	const densityOpts = TARGETS.map((d, i) => ({
		value: i,
		label: ['normal', 'χ²', 'bimodal', 'γ-mix'][i],
		title: d.label
	}));
	const nOpts = [50, 100, 250, 500].map((n) => ({ value: n, label: String(n) }));
</script>

<div
	class="sticky z-40 border-b border-[var(--hairline)]"
	style="top:var(--head-h);background:var(--frost);backdrop-filter:var(--frost-blur);-webkit-backdrop-filter:var(--frost-blur)"
	data-tour="controls"
>
	<div
		class="shell flex flex-wrap items-center gap-x-5 gap-y-2 py-2"
		style="min-height:var(--bar-h)"
	>
		<div class="ctl">
			<HugeiconsIcon icon={ICON.target} size={16} strokeWidth={1.7} color="var(--ink-3)" />
			<span class="t-label">density f<sub>X</sub></span>
			<Seg
				bind:value={controls.density}
				options={densityOpts}
				onSelect={(i) => controls.setDensity(i)}
			/>
		</div>

		<div class="ctl">
			<HugeiconsIcon icon={ICON.wave} size={16} strokeWidth={1.7} color="var(--ink-3)" />
			<span class="t-label">error law f<sub>Z</sub></span>
			<Seg
				bind:value={controls.error}
				options={[
					{ value: 'normal' as const, label: 'normal', title: 'supersmooth — the hard case' },
					{ value: 'laplace' as const, label: 'laplace', title: 'ordinary smooth' }
				]}
			/>
		</div>

		<div class="ctl">
			<HugeiconsIcon icon={ICON.count} size={16} strokeWidth={1.7} color="var(--ink-3)" />
			<span class="t-label">sample size n</span>
			<Seg bind:value={controls.n} options={nOpts} />
		</div>

		<label class="ctl" title="Var(Z) / Var(X) — how much of what you see is noise">
			<HugeiconsIcon
				icon={ICON.noise}
				size={16}
				strokeWidth={1.7}
				color="var(--ink-3)"
				class="shrink-0"
			/>
			<span class="t-label">noise / signal</span>
			<input
				class="w-24 shrink-0"
				type="range"
				min="0.02"
				max="1"
				step="0.01"
				bind:value={controls.nsr}
				oninput={() => (controls.nsrTouched = true)}
			/>
			<span class="t-num w-9 shrink-0 text-[11px]" style="color:var(--md)"
				>{controls.effectiveNsr.toFixed(2)}</span
			>
		</label>

		<button class="btn ms-auto" onclick={() => controls.reseed()} title="Draw a fresh sample">
			<HugeiconsIcon icon={ICON.reseed} size={15} strokeWidth={1.8} />
			resample
		</button>
	</div>
</div>

<style>
	/* Every control is one unbreakable row. "noise / signal" used to wrap onto
	   two lines at anything under a very wide window, which pushed the resample
	   button onto a row of its own and made the whole strip look broken. */
	.ctl {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.5rem;
		white-space: nowrap;
	}
	.ctl :global(.t-label) {
		color: var(--ink-4);
		white-space: nowrap;
	}
</style>
