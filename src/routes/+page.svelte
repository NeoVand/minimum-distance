<script lang="ts">
	import { onMount } from 'svelte';
	import { ICON } from '$lib/icons';
	import Header from '$lib/components/ui/Header.svelte';
	import ActHead from '$lib/components/ui/ActHead.svelte';
	import ControlBar from '$lib/components/ui/ControlBar.svelte';
	import Panel from '$lib/components/ui/Panel.svelte';
	import Seg from '$lib/components/ui/Seg.svelte';
	import Tex from '$lib/components/ui/Tex.svelte';
	import SmearPlot from '$lib/components/acts/SmearPlot.svelte';
	import FourierPanel from '$lib/components/acts/FourierPanel.svelte';
	import ActSample from '$lib/components/acts/ActSample.svelte';
	import ActEnsemble from '$lib/components/acts/ActEnsemble.svelte';
	import ActEffects from '$lib/components/acts/ActEffects.svelte';
	import ActImage from '$lib/components/acts/ActImage.svelte';
	import Colophon from '$lib/components/acts/Colophon.svelte';
	import { controls, nav, ACTS } from '$lib/state.svelte';
	import { Engine } from '$lib/engine/engine';

	let engine: Engine | null = $state(null);
	/** One worker, one GPU context: only one heavy run at a time. */
	let running = $state(false);

	onMount(() => {
		const e = new Engine();
		engine = e;
		e.start()
			.then((info) => {
				nav.device = info.device;
				nav.webgpu = info.webgpu;
				return e.warm();
			})
			.then(() => (nav.warmed = true))
			.catch(() => (nav.device = 'unavailable'));

		const io = new IntersectionObserver(
			(entries) => {
				for (const en of entries)
					if (en.isIntersecting) nav.act = Number((en.target as HTMLElement).dataset.act);
			},
			{ rootMargin: '-40% 0px -55% 0px' }
		);
		document.querySelectorAll('section[data-act]').forEach((s) => io.observe(s));
		return () => {
			io.disconnect();
			e.dispose();
		};
	});
</script>

<Header />
<ControlBar />

<main id="top">
	<!-- ── act 0 ──────────────────────────────────────────────────────────── -->
	<section class="band shell" id="setup" data-act="0">
		<ActHead
			icon={ICON.smear}
			color="var(--obs)"
			n={ACTS[0].n}
			label={ACTS[0].label}
			title="What you see is not what you want"
		>
			{#snippet lead()}
				A quantity you care about, a noise you can characterise but never observe, and their sum —
				which is all that ever reaches you. <Tex tex="Y_i = X_i + Z_i" />.
			{/snippet}
		</ActHead>

		<div class="grid gap-3 lg:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
			<Panel
				icon={ICON.smear}
				title="the smear"
				accent="var(--obs)"
				note="{controls.target.label} ⊛ {controls.errorLaw.label}"
			>
				<div class="well" data-tour="smear">
					<SmearPlot height={276} />
				</div>
			</Panel>
			<Panel icon={ICON.model} title="the model" accent="var(--ink-2)">
				<p class="t-body">
					The <span class="key" style="color:var(--truth)">truth</span> is what you want. The
					<span class="key" style="color:var(--obs)">observed</span> density is that truth blurred by
					the error law, drawn faint below at the mode. Ticks along the axis are the sample.
				</p>
				<div class="rule my-2"></div>
				<p class="t-body">
					Blurring is easy — <Tex tex="f_Y = f_X * f_Z" />. Unblurring is the hard direction, and
					how hard depends entirely on which error law you pick.
				</p>
				<div class="rule my-2"></div>
				<table class="data">
					<tbody>
						<tr
							><td>target</td><td class="t-num" style="color:var(--truth)"
								>{controls.target.label}</td
							></tr
						>
						<tr><td>error</td><td class="t-num">{controls.errorLaw.label}</td></tr>
						<tr><td>smoothness</td><td class="t-num">{controls.errorLaw.smoothness}</td></tr>
						<tr><td>noise / signal</td><td class="t-num">{controls.effectiveNsr.toFixed(2)}</td></tr
						>
					</tbody>
				</table>
			</Panel>
		</div>
	</section>

	<!-- ── act I ──────────────────────────────────────────────────────────── -->
	<section class="band shell" id="fourier" data-act="1">
		<ActHead
			icon={ICON.divide}
			color="var(--bad)"
			n={ACTS[1].n}
			label={ACTS[1].label}
			title="The difficulty is a division"
		>
			{#snippet lead()}
				Convolution is multiplication in Fourier space, so the obvious inverse is to divide. The
				denominator goes to zero.
			{/snippet}
		</ActHead>

		<Panel
			icon={ICON.transform}
			title="the transform, by magnitude and by phase"
			accent="var(--bad)"
			note="fixed t-range — both error laws share this axis"
		>
			{#snippet tools()}
				<div data-tour="fourier-mode">
					<Seg
						bind:value={controls.fourierMode}
						options={[
							{ value: 'observe' as const, label: 'observe', icon: ICON.observe },
							{ value: 'divide' as const, label: 'divide', icon: ICON.divideOp },
							{ value: 'fit' as const, label: 'fit', icon: ICON.fit }
						]}
					/>
				</div>
			{/snippet}
			<FourierPanel mode={controls.fourierMode} height={368} />
			<!-- Wider columns and a larger face than the house body size: these two
			     paragraphs carry the whole argument of the act, and the width freed
			     by squaring the phase box is theirs. -->
			<div class="act-caption mt-3 grid gap-x-8 gap-y-2 md:grid-cols-2">
				<p>
					{#if controls.fourierMode === 'observe'}
						Left: magnitudes on a log axis. The observed transform dies, and the error transform
						dies faster. Right: the same curve in the complex plane, starting on the unit circle at
						<Tex tex="\psi(0)=1" /> and spiralling in as it decays.
					{:else if controls.fourierMode === 'divide'}
						The quotient turns and climbs. Past the marked point the estimator is amplifying noise,
						not recovering signal — and the bandwidth's only real job is to cut the integral off
						before that. Switch the error law: under a normal it climbs almost at once.
					{:else}
						No division. A mixture is pushed <em>forward</em> through the known error law, and the fitted
						transform lands on the observed one. The gap between them, integrated, is the metric being
						minimised.
					{/if}
				</p>
				<p>
					A normal error is <em>supersmooth</em> —
					<Tex tex={String.raw`\psi_Z \sim e^{-\sigma^2t^2/2}`} /> — so the quotient explodes almost immediately.
					A Laplace is <em>ordinary smooth</em>,
					<Tex tex={String.raw`\psi_Z \sim 1/(1+b^2t^2)`} />, and survives far further out. That one
					difference is why the paper's Laplace results are better in fourteen of the sixteen cells
					of Tables 1 and 3, and never worse — the two ties are the standard normal at
					<Tex tex="n=50" /> and <Tex tex="n=500" />.
				</p>
			</div>
		</Panel>
	</section>

	<!-- ── act II ─────────────────────────────────────────────────────────── -->
	<section class="band shell" id="sample" data-act="2">
		<ActHead
			icon={ICON.mixture}
			color="var(--md)"
			n={ACTS[2].n}
			label={ACTS[2].label}
			title="A finite list of weights"
		>
			{#snippet lead()}
				Model the target as a mixture of normals, push it forward, and choose the weights that make
				the prediction closest to what was seen — a convex least-squares problem over the simplex.
			{/snippet}
		</ActHead>
		<ActSample {engine} />
	</section>

	<!-- ── act III ────────────────────────────────────────────────────────── -->
	<section class="band shell" id="ensemble" data-act="3">
		<ActHead
			icon={ICON.replicate}
			color="var(--md)"
			n={ACTS[3].n}
			label={ACTS[3].label}
			title="One sample proves nothing"
		>
			{#snippet lead()}
				Each replication cross-validates its own scale and sweeps its own component count — about
				ten thousand tiny constrained least-squares problems per cell, batched onto your GPU.
			{/snippet}
		</ActHead>
		<ActEnsemble {engine} bind:busy={running} />
	</section>

	<!-- ── act IV ─────────────────────────────────────────────────────────── -->
	<section class="band shell" id="effects" data-act="4">
		<ActHead
			icon={ICON.groups}
			color="var(--hy)"
			n={ACTS[4].n}
			label={ACTS[4].label}
			title="No known error law at all"
		>
			{#snippet lead()}
				<Tex tex={String.raw`X_{ij} = \alpha_i + \gamma Z_{ij}`} /> — both densities unknown, many groups,
				three replicates each. Differencing kills the offset but mangles the evidence.
			{/snippet}
		</ActHead>
		<ActEffects {engine} bind:busy={running} />
	</section>

	<!-- ── act V ──────────────────────────────────────────────────────────── -->
	<section class="band shell" id="image" data-act="5">
		<ActHead
			icon={ICON.picture}
			color="var(--truth)"
			n={ACTS[5].n}
			label={ACTS[5].label}
			title="The same argument, in two dimensions"
		>
			{#snippet lead()}
				<b style="color:var(--warn)">Not in the dissertation.</b> Litton works in one dimension throughout;
				this act is an extension, because an image is a density and a blur is an error law, so Chapter
				II lifts to a picture unchanged — and there you can judge the answer by looking at it.
			{/snippet}
		</ActHead>
		<ActImage {engine} bind:busy={running} />
	</section>

	<Colophon />
</main>
