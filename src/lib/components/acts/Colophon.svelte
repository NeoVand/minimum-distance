<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import Panel from '$lib/components/ui/Panel.svelte';
	import Tex from '$lib/components/ui/Tex.svelte';
	import { ICON } from '$lib/icons';
	import { nav } from '$lib/state.svelte';

	/* Not behind a disclosure. These are the difference between a reimplementation
	   you can check and one you have to trust, and a reader who has to press a
	   button to find out what was assumed will not press it. */
	const CHOICES = [
		[
			ICON.choiceBandwidth,
			'bandwidth for the KDE of the observed data',
			'The paper says "some well established method", citing Jones et al. (1996). Silverman’s rule is used; the metric is insensitive to it.'
		],
		[
			ICON.choiceGrid,
			'the σ search grid and rule',
			'Eighteen scales log-spaced over 0.08–1.4 × the moment estimate of SD(X), selected by plain argmax of the cross-validated log-likelihood as §2.2.4 states. Two more elaborate rules were tried and neither beat it.'
		],
		[
			ICON.choiceElbow,
			'the elbow rule for L',
			'The metric is not monotone in L — Eq. (2.11) re-spaces the means for every L, so consecutive designs are not nested and a "first small step" rule fires at L = 2. Levelling-off is measured against the achievable floor instead. Selected L lands at 4–9, matching the paper’s own remark that five to eight components suffice.'
		],
		[
			ICON.choiceSolver,
			'the quadratic program',
			'§2.2.3 names a quadratic programming routine without naming one. Here it is accelerated projected gradient (FISTA) with a closed-form projection onto the simplex — the same optimum, since the problem is convex, and the only kind that vectorises across ten thousand replications at once. Chapter III’s objective is not convex, so that one gets its analytic gradient descended instead.'
		],
		[
			ICON.choiceKernel,
			'the deconvoluting kernel',
			'The Delaigle–Gijbels kernel, ψₖ(t) = (1−t²)³ on [−1,1], at the normal-reference plug-in bandwidth. An oracle bandwidth is shown alongside — it minimises true ISE, which no analyst has.'
		],
		[
			ICON.choiceTruncation,
			'Hall & Yao’s truncation',
			'Transforms averaged over all n(n−1) ordered pairs per group; inversion truncated where |ψ̂ₓ| first falls below p^(−½). This lands well below the ISE reported in Table 5 — a stronger competitor than the 2009 benchmark.'
		],
		[
			ICON.choiceBatching,
			'batching',
			'One shared frequency grid across replications, taken from the smallest min(h, σₘᵢₙ) in the batch with the point count scaled to preserve Δt. Checked against the serial reference replication by replication: identical σ, identical L, ISE agreeing to float32.'
		]
	] as const;
</script>

<section class="band shell" id="colophon">
	<div class="grid gap-3 lg:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
		<Panel icon={ICON.notes} title="what had to be decided" accent="var(--ink-2)">
			<p class="t-body">
				Litton (2009) specifies the estimator completely and the search incompletely. Every choice
				this reimplementation made on its own is below. Run at a hundred replications a cell, live
				medians land within a factor of two of
				<b style="color:var(--good)">29 of the 32</b> printed cells of Tables 1 and 3. The three
				misses are all the same target — the normal mixture, at
				<Tex tex="n \ge 250" />, where this search runs 2.0× to 2.9× the printed median. That is the
				density the paper sharpens fastest as data arrives, and this σ and L search does not keep up
				with it. Everywhere else the agreement is close, and both comparisons the paper argues for
				come out the same way here.
			</p>
			<dl class="mt-3 grid gap-x-6 gap-y-3 md:grid-cols-2">
				{#each CHOICES as [icon, term, detail] (term)}
					<div class="choice">
						<HugeiconsIcon {icon} size={17} strokeWidth={1.6} color="var(--ink-3)" />
						<dt>{term}</dt>
						<dd class="t-body">{detail}</dd>
					</div>
				{/each}
			</dl>
		</Panel>

		<Panel icon={ICON.device} title="built with" accent="var(--ink-2)">
			<table class="data">
				<tbody>
					<tr><td>estimation</td><td class="t-num">jax-js · worker</td></tr>
					<tr
						><td>this browser ran on</td><td class="t-num" style="color:var(--md)">{nav.device}</td
						></tr
					>
					<tr><td>figures</td><td class="t-num">canvas 2D</td></tr>
					<tr><td>page</td><td class="t-num">SvelteKit · Tailwind · KaTeX</td></tr>
					<tr><td>server</td><td class="t-num">none</td></tr>
				</tbody>
			</table>
			<div class="rule my-2"></div>
			<p class="t-body">
				Every figure comes from a seed you can read off the control bar. Nothing is precomputed,
				nothing is fetched, and no data leaves the page.
			</p>
			<div class="rule my-2"></div>
			<p class="t-body">
				<em>Deconvolution in Random Effects Models via Normal Mixtures</em>, Nathaniel A. Litton,
				Texas A&amp;M, August 2009 — advised by Jeffrey D. Hart. Measured against Stefanski &amp;
				Carroll (1990), bandwidths after Delaigle &amp; Gijbels (2004), and Hall &amp; Yao (2003).
			</p>
		</Panel>
	</div>
</section>

<style>
	/* Glyph in its own column, spanning both rows, so the term and its detail
	   share one left edge and the six read as a list rather than six boxes. */
	.choice {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		column-gap: 0.6rem;
		row-gap: 0.15rem;
		align-items: start;
	}
	.choice :global(svg) {
		grid-row: 1;
		margin-block-start: 1px;
	}
	.choice dt {
		grid-column: 2;
		font-size: 11.5px;
		font-weight: 600;
		color: var(--ink);
	}
	.choice dd {
		grid-column: 2;
		margin: 0;
		font-size: 11.5px;
	}
</style>
