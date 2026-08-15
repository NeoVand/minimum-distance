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
	   count on the table.

	   ── Narrowing ───────────────────────────────────────────────────────────
	   The strip is one row and stays one row, at every width, on every device.
	   It used to be `flex-wrap`, which meant the first control to run out of
	   space dropped to a second line and took the resample button with it — the
	   bar looked broken a hundred pixels before it had actually run out of room,
	   and the sticky header changed height as you resized.

	   It now sheds in a fixed order, each step measured rather than guessed:

	     ≥1380  everything, labelled
	     <1380  the four written labels go, leaving the icons that carried the
	            recognition anyway. Each control keeps a `title`.       ~330px
	     <1000  the resample button drops to its icon.                   ~62px
	     <720   the controls fold into a sheet behind a summary line. Five
	            controls whose segments are already at their minimum need 900px;
	            a phone has 375. Shrinking type until they fit would make the bar
	            unreadable, and scrolling them sideways hides controls behind an
	            invisible gesture — so on a phone the bar states the current
	            problem in words and opens a proper panel when you tap it.

	   The first three thresholds are container queries, so the bar responds to
	   the space it actually has. */

	import { HugeiconsIcon } from '@hugeicons/svelte';
	import Seg from './Seg.svelte';
	import { ICON } from '$lib/icons';
	import { controls } from '$lib/state.svelte';
	import { TARGETS } from '$lib/stats/densities';

	const SHORT = ['normal', 'χ²', 'bimodal', 'γ-mix'];
	const densityOpts = TARGETS.map((d, i) => ({ value: i, label: SHORT[i], title: d.label }));
	const nOpts = [50, 100, 250, 500].map((n) => ({ value: n, label: String(n) }));

	/** Phone only: is the sheet open? */
	let open = $state(false);

	/* What the bar says when the controls are folded away. The reader needs to
	   know which problem is on screen even when the controls that set it are
	   not — otherwise a figure two acts down has no caption. */
	const summary = $derived(
		`${SHORT[controls.density]} · ${controls.error} · n ${controls.n} · ${controls.effectiveNsr.toFixed(2)}`
	);
</script>

<div
	class="frame sticky z-40 border-b border-[var(--hairline)]"
	style="top:var(--head-h);background:var(--frost);backdrop-filter:var(--frost-blur);-webkit-backdrop-filter:var(--frost-blur)"
	data-tour="controls"
>
	<div class="shell bar" style="min-height:var(--bar-h)">
		<!-- Phone: one line that names the problem and opens the sheet. -->
		<button class="summary" onclick={() => (open = !open)} aria-expanded={open}>
			<HugeiconsIcon icon={ICON.target} size={15} strokeWidth={1.7} color="var(--ink-3)" />
			<span class="t-num">{summary}</span>
			<HugeiconsIcon
				icon={ICON.chevron}
				size={14}
				strokeWidth={2}
				color="var(--ink-4)"
				class={open ? 'flip' : ''}
			/>
		</button>

		<div class="rail">
			<div class="ctl" title="the density being recovered">
				<HugeiconsIcon icon={ICON.target} size={16} strokeWidth={1.7} color="var(--ink-3)" />
				<span class="t-label lbl">density f<sub>X</sub></span>
				<Seg
					bind:value={controls.density}
					options={densityOpts}
					onSelect={(i) => controls.setDensity(i)}
				/>
			</div>

			<div class="ctl" title="the known error law the observations came through">
				<HugeiconsIcon icon={ICON.wave} size={16} strokeWidth={1.7} color="var(--ink-3)" />
				<span class="t-label lbl">error law f<sub>Z</sub></span>
				<Seg
					bind:value={controls.error}
					options={[
						{ value: 'normal' as const, label: 'normal', title: 'supersmooth — the hard case' },
						{ value: 'laplace' as const, label: 'laplace', title: 'ordinary smooth' }
					]}
				/>
			</div>

			<div class="ctl" title="observations per sample">
				<HugeiconsIcon icon={ICON.count} size={16} strokeWidth={1.7} color="var(--ink-3)" />
				<span class="t-label lbl">sample size n</span>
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
				<span class="t-label lbl">noise / signal</span>
				<input
					type="range"
					min="0.02"
					max="1"
					step="0.01"
					bind:value={controls.nsr}
					oninput={() => (controls.nsrTouched = true)}
				/>
				<span class="t-num nsr" style="color:var(--md)">{controls.effectiveNsr.toFixed(2)}</span>
			</label>
		</div>

		<button class="btn resample" onclick={() => controls.reseed()} title="Draw a fresh sample">
			<HugeiconsIcon icon={ICON.reseed} size={15} strokeWidth={1.8} />
			<span class="btn-lbl">resample</span>
		</button>
	</div>

	<!-- The sheet. Rendered only on phones, and only when asked for. -->
	{#if open}
		<div class="sheet shell">
			<div class="row">
				<span class="t-label">density f<sub>X</sub></span>
				<Seg
					bind:value={controls.density}
					options={densityOpts}
					onSelect={(i) => controls.setDensity(i)}
				/>
			</div>
			<div class="row">
				<span class="t-label">error law f<sub>Z</sub></span>
				<Seg
					bind:value={controls.error}
					options={[
						{ value: 'normal' as const, label: 'normal' },
						{ value: 'laplace' as const, label: 'laplace' }
					]}
				/>
			</div>
			<div class="row">
				<span class="t-label">sample size n</span>
				<Seg bind:value={controls.n} options={nOpts} />
			</div>
			<label class="row">
				<span class="t-label">noise / signal</span>
				<span class="slide">
					<input
						type="range"
						min="0.02"
						max="1"
						step="0.01"
						bind:value={controls.nsr}
						oninput={() => (controls.nsrTouched = true)}
					/>
					<span class="t-num nsr" style="color:var(--md)">{controls.effectiveNsr.toFixed(2)}</span>
				</span>
			</label>
		</div>
	{/if}
</div>

<style>
	.frame {
		container-type: inline-size;
		container-name: bar;
	}
	.bar {
		display: flex;
		align-items: center;
		flex-wrap: nowrap;
		gap: 0.75rem;
		padding-block: 0.5rem;
	}
	.rail {
		display: flex;
		align-items: center;
		flex-wrap: nowrap;
		gap: 1.25rem;
		min-inline-size: 0;
		flex: 1 1 auto;
	}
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
	.resample {
		flex: none;
	}
	/* Fixed, not 100%. This is an unlayered rule and Tailwind's utilities are in
	   @layer utilities, so an element selector here would beat a `w-*` class on
	   the element — which is how a 96px slider once became 440px wide. */
	input[type='range'] {
		inline-size: 7.5rem;
		flex: none;
	}
	.nsr {
		inline-size: 2.25rem;
		flex: none;
		font-size: 11px;
	}
	/* The phone summary is absent until it is needed. */
	.summary {
		display: none;
	}

	/* Both desktop thresholds are measured in the browser, not estimated. Laid
	   out in full the four controls need 1177px, the labels inside them account
	   for 377px of that, the button is 97px, and the gutter and gaps add 70px:

	     labels + full button   1344px
	     icons  + full button    967px
	     icons  + icon button    900px

	   The first number is the one that mattered. The old bar wrapped the moment
	   the window fell under it, which on a 1440 plate is a nudge — hence "squeeze
	   the window a little and resample falls onto a new line". Shedding at 1380
	   puts the step comfortably before the cliff rather than after it. */
	@container bar (max-width: 1380px) {
		.lbl {
			display: none;
		}
	}
	/* Below 1000 the button gives up its word as well. The icon is a circular
	   arrow carrying `title="Draw a fresh sample"`, and by this width the reader
	   has had it spelled out for a full screen already. */
	@container bar (max-width: 1000px) {
		.btn-lbl {
			display: none;
		}
		.resample {
			padding-inline: 0.5rem;
		}
	}
	/* Phone. The rail cannot fit and will not be made to; it folds into a sheet
	   and the bar states the problem in words instead. */
	@container bar (max-width: 720px) {
		.rail {
			display: none;
		}
		.summary {
			display: flex;
			flex: 1 1 auto;
			align-items: center;
			gap: 0.5rem;
			min-inline-size: 0;
			padding: 0.35rem 0.5rem;
			border-radius: var(--r1);
			border: 1px solid var(--hairline);
			background: none;
			color: var(--ink-2);
			font-size: 11px;
			cursor: pointer;
			text-align: start;
		}
		.summary .t-num {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.summary :global(.flip) {
			transform: rotate(180deg);
		}
		.summary :global(svg:last-child) {
			margin-inline-start: auto;
			flex: none;
		}
	}

	/* The sheet itself. Full-width rows, one control each, tap targets left at
	   their normal size rather than shrunk to fit. */
	.sheet {
		display: none;
	}
	@container bar (max-width: 720px) {
		.sheet {
			display: grid;
			gap: 0.6rem;
			padding-block: 0.25rem 0.75rem;
			border-block-start: 1px solid var(--hairline);
		}
		.row {
			display: grid;
			gap: 0.3rem;
		}
		.row :global(.t-label) {
			color: var(--ink-4);
		}
		/* The segments share the width evenly instead of hugging their text, so
		   every option is the same size and none is a two-character target. */
		.row :global(.seg) {
			display: grid;
			grid-auto-flow: column;
			grid-auto-columns: 1fr;
		}
		.row :global(.seg button) {
			justify-content: center;
			padding-block: 0.45rem;
		}
		.slide {
			display: flex;
			align-items: center;
			gap: 0.6rem;
		}
		.slide input[type='range'] {
			inline-size: auto;
			flex: 1 1 auto;
		}
	}
</style>
