<script lang="ts">
	/* Act V. The same problem, with two axes instead of one.
	 *
	 * A picture is a density: non-negative, and it sums to one. A known blur is a
	 * known error law. So everything the page has argued in one dimension can be
	 * put to a test you can judge with your eyes rather than with a table of
	 * integrated squared errors — and the claim that survives is the one that
	 * matters most: an estimate constrained to be a density cannot ring, because
	 * ringing is negative light.
	 *
	 * The subject is the Cramér–Rao lower bound, typeset properly and rasterised
	 * onto the page's own background so nothing about the framing flatters
	 * anybody. Its fine rules — the fraction bars, the bracket stems, the hat —
	 * are precisely the high frequencies a convolution destroys first.
	 */

	import { HugeiconsIcon } from '@hugeicons/svelte';
	import Panel from '$lib/components/ui/Panel.svelte';
	import Dots from '$lib/components/ui/Dots.svelte';
	import Seg from '$lib/components/ui/Seg.svelte';
	import Tex from '$lib/components/ui/Tex.svelte';
	import { ICON } from '$lib/icons';
	import { token } from '$lib/viz/canvas';
	import { CRLB_SVG, CRLB_VIEWBOX } from '$lib/imaging/equation';
	import { deblurCache, deblurKey } from '$lib/engine/cache';
	import { nav } from '$lib/state.svelte';
	import type { Engine } from '$lib/engine/engine';
	import type { DeblurResult, DeblurPanel } from '$lib/imaging/deblur';

	let { engine, busy = $bindable(false) }: { engine: Engine | null; busy?: boolean } = $props();

	/* Power of two, because the two Fourier estimators need one — and 512 rather
	   than 256 because at 256 the equation is only about seventy pixels tall
	   before anything is done to it, and a subject that starts out soft cannot
	   demonstrate what a blur costs. */
	const N = 512;

	/* The equation is three and a half times wider than it is tall, so a square
	   frame is mostly empty sky. The estimators still work on the full square —
	   the transforms demand it — but the tiles show only the middle band. Nothing
	   is hidden by the crop: at these blur widths the ringing dies within a dozen
	   pixels of the ink, and the band leaves forty-odd clear on each side. */
	const BAND = 0.46;
	const ROW0 = Math.round(((1 - BAND) / 2) * N);
	const ROWS = Math.round(BAND * N);

	let psf = $state(2.2);
	let noise = $state(0.012);
	let mine = $state(false);
	let error = $state<string | null>(null);
	let truth: Float64Array | null = null;
	/** Bumped when a run lands, so the cache read below re-evaluates. */
	let filled = $state(0);
	/** Settings that have already failed once, so the prefetch below stops trying. */
	const refused: Record<string, true> = {};

	const key = $derived(deblurKey(psf, noise));
	const result = $derived.by<DeblurResult | null>(() => {
		void filled;
		return deblurCache.get(key) ?? null;
	});

	/**
	 * Typeset the equation into an n × n field of ink.
	 *
	 * Drawn white on black into an offscreen canvas and read back as a single
	 * channel, then normalised to sum one — at which point it is a density and
	 * every estimator on this page is entitled to an opinion about it. The tiles
	 * paint it back onto the site's own background, so the raster never shows a
	 * seam against the page.
	 */
	async function raster(): Promise<Float64Array> {
		const c = document.createElement('canvas');
		c.width = N;
		c.height = N;
		const ctx = c.getContext('2d')!;
		/* MathJax inks its glyphs with `currentColor`, and an SVG loaded as an
		   <img> has no CSS context to inherit from — `currentColor` resolves to
		   black, and the equation renders black on black. Substituting an explicit
		   white is the whole fix; the tiles recolour it afterwards anyway. */
		const svg = CRLB_SVG.replace(/currentColor/g, '#ffffff');
		const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
		const img = new Image();
		await new Promise<void>((res, rej) => {
			img.onload = () => res();
			img.onerror = () => rej(new Error('could not typeset the equation'));
			img.src = url;
		});
		// fit the equation across the frame with a margin, centred
		const margin = 0.035 * N;
		const w = N - 2 * margin;
		const h = (w * CRLB_VIEWBOX.h) / CRLB_VIEWBOX.w;
		ctx.fillStyle = '#000';
		ctx.fillRect(0, 0, N, N);
		ctx.drawImage(img, margin, (N - h) / 2, w, h);
		const px = ctx.getImageData(0, 0, N, N).data;
		const f = new Float64Array(N * N);
		let sum = 0;
		for (let i = 0; i < N * N; i++) {
			f[i] = px[i * 4] / 255;
			sum += f[i];
		}
		if (!(sum > 0)) throw new Error('the equation rasterised to nothing');
		for (let i = 0; i < f.length; i++) f[i] /= sum;
		return f;
	}

	/**
	 * A run owns the shared busy flag only if nothing else already held it.
	 *
	 * The flag exists so the two GPU acts do not start on top of each other. It
	 * used to gate this act's button as well, which meant a click landing while
	 * some other act was speculating in the background was silently dropped — the
	 * button sat there reading "run" and nothing happened. The worker serialises
	 * its own message queue, and `cancel` clears any speculative cell out of the
	 * way, so this act does not need the lock to behave.
	 */
	async function run(speculative = false) {
		if (!engine || mine) return;
		const k = key;
		if (speculative && deblurCache.has(k)) return;
		mine = true;
		const owned = !busy;
		if (owned) busy = true;
		error = null;
		try {
			if (!speculative) engine.cancel();
			truth ??= await raster();
			const res = await engine.image({
				truth: Float64Array.from(truth),
				n: N,
				psf,
				noise,
				seed: 20090801
			});
			deblurCache.set(k, res);
			filled++;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			refused[k] = true;
		} finally {
			mine = false;
			if (owned) busy = false;
		}
	}

	/* Work ahead, as the other acts do, so scrolling here finds the picture
	   already developed. It waits for the engine to go quiet first — `busy` is a
	   dependency, so the moment another act finishes, this reschedules. */
	$effect(() => {
		if (!engine || !nav.warmed || busy || mine) return;
		if (deblurCache.has(key) || refused[key]) return;
		const t = setTimeout(() => void run(true), 1400);
		return () => clearTimeout(t);
	});

	/** Paint the middle band of one field, with anything below zero in the alarm colour. */
	function paint(
		canvas: HTMLCanvasElement | null,
		field: Float64Array | undefined,
		ink: string,
		peak: number
	) {
		if (!canvas || !field || field.length === 0) return;
		canvas.width = N;
		canvas.height = ROWS;
		const ctx = canvas.getContext('2d')!;
		const out = ctx.createImageData(N, ROWS);
		const bg = hex(token('--void', '#06070a'));
		/* `ink` is a custom property *name*, not a colour. Passing `var(--truth)`
		   straight to the parser gave NaN, NaN painted black, and three of the six
		   tiles — the three whose ink was never the alarm colour — came out as bare
		   background. Resolve it against the document first. */
		const fg = hex(token(ink, '#ffffff'));
		const bad = hex(token('--bad', '#ff7d7d'));
		for (let i = 0; i < N * ROWS; i++) {
			const v = field[ROW0 * N + i] / peak;
			const t = Math.min(1, Math.max(0, v));
			// negative light is not dim, it is wrong — say so
			const c = v < 0 ? bad : fg;
			const a = v < 0 ? Math.min(1, -v * 6) : t;
			out.data[i * 4] = bg[0] + (c[0] - bg[0]) * a;
			out.data[i * 4 + 1] = bg[1] + (c[1] - bg[1]) * a;
			out.data[i * 4 + 2] = bg[2] + (c[2] - bg[2]) * a;
			out.data[i * 4 + 3] = 255;
		}
		ctx.putImageData(out, 0, 0);
	}

	const hex = (s: string): [number, number, number] => {
		const m = s.trim().replace('#', '');
		const v = parseInt(m.length === 3 ? m.replace(/./g, (c) => c + c) : m, 16);
		if (!Number.isFinite(v)) return [255, 255, 255];
		return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
	};

	let tiles: Record<string, HTMLCanvasElement | null> = $state({});

	/** In units of 1e-5, and in exponent form once a method has left the building. */
	const fmtRmse = (v: number) => {
		const u = v * 1e5;
		return u >= 9999 ? u.toExponential(1) : u.toFixed(2);
	};

	interface Tile {
		key: string;
		label: string;
		field: Float64Array;
		ink: string;
	}

	/* Five tiles, not six. The naive inverse is a solid field of noise at four
	   hundred thousand times everyone else's error: as a picture it is one red
	   rectangle that says nothing the number does not say better, and it drowned
	   the row it sat in. Its score stays in the table. */
	const PANELS = $derived<Tile[]>(
		result
			? [
					{ key: 'truth', label: 'the equation', field: result.truth, ink: '--truth' },
					{ key: 'observed', label: 'blurred, and noisy', field: result.observed, ink: '--obs' },
					{
						key: 'wiener',
						label: 'divide, damped',
						field: result.wiener.image,
						ink: '--dkde'
					},
					{ key: 'lucy', label: 'Richardson–Lucy', field: result.lucy.image, ink: '--hy' },
					{ key: 'minimum', label: 'minimum distance', field: result.minimum.image, ink: '--md' }
				]
			: []
	);

	const SCORES = $derived<{ label: string; ink: string; m: DeblurPanel; shown: boolean }[]>(
		result
			? [
					{ label: 'divide by the blur', ink: '--bad', m: result.inverse, shown: false },
					{ label: 'divide, damped', ink: '--dkde', m: result.wiener, shown: true },
					{ label: 'Richardson–Lucy', ink: '--hy', m: result.lucy, shown: true },
					{ label: 'minimum distance', ink: '--md', m: result.minimum, shown: true }
				]
			: []
	);

	const bestRmse = $derived(SCORES.length ? Math.min(...SCORES.map((s) => s.m.rmse)) : 0);

	/* One exposure for every tile, taken from the truth. Normalising each panel
	   to its own peak would flatter the estimator that blew up by a factor of a
	   thousand — it would come back looking like a picture of something. */
	const peak = $derived.by(() => {
		if (!result) return 1;
		let m = 0;
		for (let i = 0; i < result.truth.length; i++) m = Math.max(m, result.truth[i]);
		return Math.max(m, 1e-12);
	});

	$effect(() => {
		for (const p of PANELS) paint(tiles[p.key], p.field, p.ink, peak);
	});
</script>

<Panel
	icon={ICON.picture}
	title="the Cramér–Rao bound"
	accent="var(--md)"
	note="{N}×{N} · Gaussian blur of known width"
	bodyClass="flex flex-col gap-3"
>
	{#snippet tools()}
		<label class="ctl" title="width of the point spread function, in pixels">
			<span class="t-label">blur σ</span>
			<Seg
				bind:value={psf}
				options={[
					{ value: 1.6, label: '1.6' },
					{ value: 2.2, label: '2.2' },
					{ value: 3.2, label: '3.2' }
				]}
			/>
		</label>
		<label class="ctl" title="noise standard deviation, as a share of the blurred peak">
			<span class="t-label">noise</span>
			<Seg
				bind:value={noise}
				options={[
					{ value: 0.004, label: 'low' },
					{ value: 0.012, label: 'mid' },
					{ value: 0.03, label: 'high' }
				]}
			/>
		</label>
		{#if mine}<Dots />{/if}
		<button
			class="btn btn-go justify-center"
			style="min-inline-size:5rem"
			onclick={() => run()}
			disabled={mine || !engine}
		>
			<HugeiconsIcon icon={ICON.run} size={13} strokeWidth={2.1} />
			{mine ? 'running' : result ? 'rerun' : 'run'}
		</button>
	{/snippet}

	<!-- The subject, what was done to it, and the three honest attempts to undo
	     it — one row, read left to right, all on the same exposure. -->
	<div class="tiles" data-tour="image-tiles">
		{#each PANELS as p (p.key)}
			<figure class="tile">
				<canvas bind:this={tiles[p.key]} class="block w-full" style="aspect-ratio:{N}/{ROWS}"
				></canvas>
				<figcaption style="color:var({p.ink})">{p.label}</figcaption>
			</figure>
		{:else}
			{#each [0, 1, 2, 3, 4] as i (i)}
				<figure class="tile">
					<div class="slot" style="aspect-ratio:{N}/{ROWS}"></div>
					<figcaption>&nbsp;</figcaption>
				</figure>
			{/each}
		{/each}
	</div>

	<div class="under">
		<div class="act-caption grid gap-2">
			<p>
				Every field here is a density — non-negative, summing to one — and the blur is a known error
				law, so this is <Tex tex="Y = X \ast Z" /> with two axes. The estimators work on the full
				<span class="t-num">{N}×{N}</span> square; the strips show its middle band, where the equation
				is.
			</p>
			<p>
				Damping the division is what a bandwidth does, and it costs exactly the fine rules — the
				fraction bars and the bracket stems — while outlining every stroke in light below zero.
			</p>
		</div>

		<div class="act-caption grid gap-2">
			<p>
				Minimum distance cannot do that. It minimises <Tex tex="\|K p - y\|^2" /> over
				<Tex tex={String.raw`\{p \ge 0,\ \textstyle\sum p = 1\}`} /> — the same projected gradient the
				one-dimensional estimator runs on your GPU — and never forms a quotient at all. An answer that
				is a density by construction has nowhere to put a ringing artefact.
			</p>
			<p>
				Richardson–Lucy is here because leaving out the obvious non-negative baseline would rig the
				comparison. Its likelihood is Poisson and this noise is Gaussian, which is most of the gap.
			</p>
		</div>

		<div class="score">
			{#if result}
				<table class="data">
					<thead>
						<tr>
							<th></th>
							<th>rmse</th>
							<th>negative</th>
						</tr>
					</thead>
					<tbody>
						{#each SCORES as s (s.label)}
							<tr>
								<td style="color:var({s.ink});{s.shown ? '' : 'opacity:0.72'}">{s.label}</td>
								<td
									class="t-num"
									style={s.m.rmse === bestRmse ? 'color:var(--good);font-weight:650' : undefined}
									>{fmtRmse(s.m.rmse)}</td
								>
								<td
									class="t-num"
									style="color:{s.m.negative > 0.001 ? 'var(--bad)' : 'var(--good)'}"
									>{(s.m.negative * 100).toFixed(1)}%</td
								>
							</tr>
						{/each}
					</tbody>
				</table>
				<p class="t-body mt-2">
					RMSE against the truth, <span class="t-num">×1e-5</span>, and the share of the grid each
					estimate drives below zero. Red pixels in the strips are exactly that: light that is not
					there. The undamped division has no strip — at
					<span class="t-num">{Math.round(SCORES[0].m.rmse / bestRmse).toLocaleString()}×</span> the best
					error it is a rectangle of noise, and the number says it better than the picture does.
				</p>
			{:else}
				<p class="t-body">
					{#if error}
						<span style="color:var(--bad)">{error}</span>
					{:else if mine}
						typesetting and deblurring<Dots />
					{:else}
						A typeset equation, blurred by a kernel you know exactly, then recovered three ways.
					{/if}
				</p>
			{/if}
		</div>
	</div>
</Panel>

<style>
	.ctl {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.45rem;
		white-space: nowrap;
	}
	.ctl :global(.t-label) {
		color: var(--ink-4);
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 0.5rem;
	}
	@media (max-width: 1024px) {
		.tiles {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	@media (max-width: 760px) {
		.tiles {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	/* One per row on a phone. Two columns puts the equation in 155 pixels, which
	   is narrower than the thing it is a picture of — the fraction bars and the
	   bracket stems, the whole subject of the act, stop being visible at all. */
	@media (max-width: 560px) {
		.tiles {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.under {
		display: grid;
		gap: 0.75rem 2rem;
	}
	@media (min-width: 1024px) {
		.under {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 0.92fr);
		}
	}
	.tile {
		margin: 0;
		min-inline-size: 0;
	}
	.tile canvas,
	.tile .slot {
		border-radius: var(--r2);
		image-rendering: auto;
	}
	/* An empty frame, not a fake plot: the row keeps its shape before the first
	   run so nothing on the page moves when the strips arrive. */
	.tile .slot {
		border: 1px solid var(--hairline);
	}
	figcaption {
		margin-block-start: 0.35rem;
		font-size: 10.5px;
		font-weight: 550;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
