<script lang="ts">
	/* Act I. The transform, by magnitude and by phase.
	 *
	 *   left   magnitude on a log axis, over a FIXED t-range shared by both error
	 *          laws. |ψ_Y| dies, |ψ_Z| dies faster, and the quotient — their
	 *          ratio — turns and climbs. On a log scale that turn is a straight
	 *          line going up, and it is unmistakable.
	 *
	 *   right  the complex plane, in three dimensions: Re and Im across, and t
	 *          into the screen. It opens looking straight down the t axis
	 *          through an orthographic camera, which is exactly the flat polar
	 *          picture — every characteristic function starts on the unit circle
	 *          at ψ(0)=1 and spirals in. Drag it and the third axis appears, and
	 *          the spiral becomes the helix it always was.
	 *
	 *          Orthographic and not perspective on purpose: a perspective camera
	 *          would make the near turns of the helix larger than the far ones,
	 *          and the whole point of the picture is that the radius is |ψ| and
	 *          nothing else.
	 */

	import { onMount, untrack } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ICON } from '$lib/icons';
	import { surface, linear, ticks, token, type Surface } from '$lib/viz/canvas';
	import { controls } from '$lib/state.svelte';
	import { Rng } from '$lib/stats/rng';

	let { mode, height = 340 }: { mode: 'observe' | 'divide' | 'fit'; height?: number } = $props();

	let magCanvas: HTMLCanvasElement;
	let phaseCanvas: HTMLCanvasElement;
	let wrap: HTMLDivElement;

	const N = 420;
	/** Decades of |ψ| the log-radial axis spans, from the unit circle inwards. */
	const DEC = 3;

	/* Camera: a trackball, which is the only rotation anyone expects.
	   Dragging sideways turns the scene about the screen's *vertical* axis, so
	   the object follows the pointer left and right; dragging up and down tips
	   it about the screen's horizontal axis. Both start at zero, which is the
	   view straight down the t axis — the flat polar picture.

	   The previous version drove a single elevation angle from the horizontal
	   drag, so pulling sideways tipped the scene top-over-bottom. */
	let yaw = $state(0);
	let pitch = $state(0);
	let dragged = $state(false);

	const data = $derived.by(() => {
		const target = controls.target;
		const err = controls.errorLaw;
		const sd = Math.sqrt(target.variance);
		// A fixed range in units of 1/sd, so the two error laws are compared on
		// the same axis and switching between them does not move the goalposts.
		const tMax = 9 / sd;

		// A real sample, seeded from the control bar. This matters: the divergence
		// Act I is about is NOT a property of the true transform — ψ_X·ψ_Z / ψ_Z is
		// just ψ_X, which is perfectly well behaved. It is a property of the
		// *empirical* transform, which cannot decay below its own sampling noise
		// floor of roughly n^{−1/2}. Dividing that floor by a ψ_Z heading for zero
		// is what actually explodes, and it is why the bandwidth exists at all.
		const rng = new Rng(controls.seed);
		const n = controls.n;
		const y = new Float64Array(n);
		for (let i = 0; i < n; i++) y[i] = target.sample(rng) + err.sample(rng);

		const t = new Float64Array(N);
		const psiY = new Float64Array(N);
		const psiZ = new Float64Array(N);
		const quot = new Float64Array(N);
		const re = new Float64Array(N);
		const im = new Float64Array(N);
		for (let i = 0; i < N; i++) {
			const tv = (i / (N - 1)) * tMax;
			t[i] = tv;
			// empirical characteristic function of the observed data
			let sr = 0;
			let si = 0;
			for (let k = 0; k < n; k++) {
				const a = tv * y[k];
				sr += Math.cos(a);
				si += Math.sin(a);
			}
			sr /= n;
			si /= n;
			const wz = Math.abs(err.cfReal(tv));
			psiY[i] = Math.hypot(sr, si);
			psiZ[i] = wz;
			quot[i] = psiY[i] / Math.max(wz, 1e-300);
			re[i] = sr;
			im[i] = si;
		}
		const floor = 1 / Math.sqrt(n);
		// where the quotient turns back up — the point past which the estimator is
		// amplifying noise rather than recovering signal
		let turn = -1;
		for (let i = 2; i < N; i++)
			if (quot[i] > quot[i - 1] && quot[i - 1] <= quot[i - 2] && quot[i] > 1) {
				turn = i;
				break;
			}
		// One vertical range for all three modes, so switching mode never moves the
		// axis. The floor is fixed at 1e-6 (below that the transform is gone); the
		// ceiling follows how far the quotient actually climbs for this error law.
		let qMax = 1;
		for (let i = 0; i < N; i++) if (quot[i] > qMax && quot[i] < 1e30) qMax = quot[i];
		const HI = Math.min(12, Math.max(2, Math.ceil(Math.log10(qMax))));
		return { t, psiY, psiZ, quot, re, im, tMax, turn, floor, LO: -4, HI };
	});

	/** Log-magnitude panel, drawn for one face at one opacity. */
	function drawMag(s: Surface, face: 'observe' | 'divide' | 'fit', alpha: number, chrome: boolean) {
		const { t, psiY, psiZ, quot, tMax, turn, floor, LO, HI } = data;
		const pad = { t: 12, r: 12, b: 22, l: 38 };
		const x = linear([0, tMax], [pad.l, s.w - pad.r]);
		const y = linear([LO, HI], [s.h - pad.b, pad.t]);
		const lg = (v: number) => Math.log10(Math.max(v, 1e-300));

		// Decade labels, no decade rules. The one horizontal line that survives is
		// the sampling noise floor, and it survives because it is a finding rather
		// than a ruler.
		if (chrome) {
			s.ctx.font = '9px var(--font-mono), monospace';
			s.ctx.fillStyle = token('--ink-4');
			s.ctx.textAlign = 'right';
			s.ctx.textBaseline = 'middle';
			const dStep = Math.max(1, Math.round((HI - LO) / 6));
			for (let d = LO; d <= HI; d += dStep)
				s.ctx.fillText(d === 0 ? '1' : `1e${d}`, pad.l - 5, y(d));
			s.ctx.textAlign = 'center';
			s.ctx.textBaseline = 'top';
			for (const tv of ticks(0, tMax, 5))
				if (tv > 0) s.ctx.fillText(String(+tv.toFixed(1)), x(tv), s.h - pad.b + 5);
			s.ctx.textAlign = 'right';
			s.ctx.textBaseline = 'bottom';
			s.ctx.font = '9px var(--font-sans), sans-serif';
			s.ctx.fillText('t', s.w - pad.r, s.h - 2);
		}

		const line = (v: Float64Array, color: string, w: number, dash?: number[], a = 1) => {
			s.ctx.save();
			s.ctx.beginPath();
			s.ctx.rect(pad.l, pad.t - 2, s.w - pad.l - pad.r, s.h - pad.t - pad.b + 4);
			s.ctx.clip();
			s.ctx.beginPath();
			for (let i = 0; i < N; i++) {
				const py = y(lg(v[i]));
				if (i === 0) s.ctx.moveTo(x(t[i]), py);
				else s.ctx.lineTo(x(t[i]), py);
			}
			s.ctx.globalAlpha = a * alpha;
			if (dash) s.ctx.setLineDash(dash);
			s.ctx.strokeStyle = color;
			s.ctx.lineWidth = w;
			s.ctx.lineJoin = 'round';
			s.ctx.shadowColor = color;
			s.ctx.shadowBlur = w > 1.6 ? 7 : 0;
			s.ctx.stroke();
			s.ctx.restore();
		};

		// the sampling noise floor of the empirical transform, n^{−1/2}
		if (chrome) {
			s.ctx.save();
			s.ctx.strokeStyle = token('--ink-4');
			s.ctx.globalAlpha = 0.55;
			s.ctx.setLineDash([1, 4]);
			s.ctx.beginPath();
			s.ctx.moveTo(pad.l, y(Math.log10(floor)));
			s.ctx.lineTo(s.w - pad.r, y(Math.log10(floor)));
			s.ctx.stroke();
			s.ctx.restore();
			s.ctx.font = '9px var(--font-mono), monospace';
			s.ctx.fillStyle = token('--ink-4');
			s.ctx.textAlign = 'left';
			s.ctx.textBaseline = 'bottom';
			s.ctx.fillText('n^-1/2 noise floor', pad.l + 3, y(Math.log10(floor)) - 2);
		}

		line(psiZ, token('--ink-4'), 1.2, [4, 3]);
		line(
			psiY,
			token('--obs'),
			face === 'observe' ? 2.2 : 1.6,
			undefined,
			face === 'divide' ? 0.5 : 1
		);
		if (face === 'divide') {
			line(quot, token('--bad'), 2.4);
			if (turn > 0) {
				const px = x(t[turn]);
				s.ctx.save();
				s.ctx.strokeStyle = token('--bad');
				s.ctx.globalAlpha = 0.45;
				s.ctx.setLineDash([2, 3]);
				s.ctx.beginPath();
				s.ctx.moveTo(px, pad.t);
				s.ctx.lineTo(px, s.h - pad.b);
				s.ctx.stroke();
				s.ctx.restore();
				s.ctx.font = '9px var(--font-mono), monospace';
				s.ctx.fillStyle = token('--bad');
				s.ctx.textAlign = px > s.w * 0.6 ? 'right' : 'left';
				s.ctx.textBaseline = 'top';
				s.ctx.fillText(
					`amplifying past t=${t[turn].toFixed(1)}`,
					px + (px > s.w * 0.6 ? -5 : 5),
					pad.t + 2
				);
			}
		}
		if (face === 'fit') line(psiY, token('--md'), 1.4, [5, 4]);
		s.ctx.globalAlpha = 1;
	}

	/* ── the phase view, in three dimensions ─────────────────────────────────
	   Orthographic: rotate the world, then throw away the depth coordinate.
	   World axes are Re across, Im up, t toward the viewer, so yaw = pitch = 0
	   is the flat polar picture. */
	function project(x: number, y: number, z: number) {
		const cy = Math.cos(yaw);
		const sy = Math.sin(yaw);
		// about the screen's vertical axis
		const x1 = x * cy + z * sy;
		const z1 = -x * sy + z * cy;
		const cp = Math.cos(pitch);
		const sp = Math.sin(pitch);
		// about the screen's horizontal axis
		return { x: x1, y: y * cp - z1 * sp, depth: y * sp + z1 * cp };
	}

	/** True while the camera is off the t axis, so the third axis is worth drawing. */
	const tilted = $derived(Math.abs(yaw) > 0.02 || Math.abs(pitch) > 0.02);

	function drawPhase() {
		const s: Surface | null = surface(phaseCanvas);
		if (!s) return;
		const { re, im, t, tMax } = data;
		const R = Math.min(s.w, s.h) / 2 - 18;
		/** How far the t axis reaches once the view is off that axis. */
		const DEPTH = R * 1.25;
		// Turning swings the helix out of the t = 0 plane in whatever direction
		// the camera now points, so the origin shifts by half the projected axis
		// and the whole thing stays centred however it is turned.
		const axis = project(0, 0, DEPTH);
		const cx = s.w / 2 - axis.x / 2;
		const cy = s.h / 2 + axis.y / 2;
		// Radius is logarithmic, three decades from the unit circle inwards. On a
		// linear radius the spiral collapses into a dot within a couple of turns —
		// the transform really does die that fast — and the phase, which is the
		// entire reason to draw this panel, becomes invisible.
		const rad = (m: number) =>
			Math.max(0, Math.min(1, 1 + Math.log10(Math.max(m, 1e-12)) / DEC)) * R;
		const zOf = (tv: number) => (tv / tMax) * DEPTH;
		const to = (x: number, y: number, z: number) => {
			const p = project(x, y, z);
			return [cx + p.x, cy - p.y, p.depth] as const;
		};

		const ring = (r: number, colour: string, dash: number[] | null, alpha: number) => {
			s.ctx.save();
			s.ctx.strokeStyle = colour;
			s.ctx.globalAlpha = alpha;
			s.ctx.lineWidth = 1;
			if (dash) s.ctx.setLineDash(dash);
			s.ctx.beginPath();
			for (let a = 0; a <= 64; a++) {
				const th = (a / 64) * Math.PI * 2;
				const [px, py] = to(r * Math.cos(th), r * Math.sin(th), 0);
				if (a === 0) s.ctx.moveTo(px, py);
				else s.ctx.lineTo(px, py);
			}
			s.ctx.stroke();
			s.ctx.restore();
		};

		// the t axis, out of the t = 0 plane
		if (tilted) {
			const [ax, ay] = to(0, 0, 0);
			const [bx, by] = to(0, 0, DEPTH);
			s.ctx.save();
			s.ctx.strokeStyle = token('--ink-4');
			s.ctx.globalAlpha = 0.5;
			s.ctx.setLineDash([2, 3]);
			s.ctx.beginPath();
			s.ctx.moveTo(ax, ay);
			s.ctx.lineTo(bx, by);
			s.ctx.stroke();
			s.ctx.restore();
			s.ctx.font = '9px var(--font-mono), monospace';
			s.ctx.fillStyle = token('--ink-4');
			s.ctx.textAlign = 'center';
			s.ctx.textBaseline = 'bottom';
			s.ctx.fillText('t', bx, by - 4);
		}

		// the decade rings, then the unit circle on top of them
		for (let d = 1; d < DEC; d++) ring(rad(Math.pow(10, -d)), token('--line'), null, 1);
		ring(R, token('--ink-3'), [3, 4], 1);

		// the Re and Im axes, in the t = 0 plane
		s.ctx.save();
		s.ctx.strokeStyle = token('--line');
		s.ctx.beginPath();
		for (const [x0, y0, x1, y1] of [
			[-R - 8, 0, R + 8, 0],
			[0, -R - 8, 0, R + 8]
		] as const) {
			const [ax, ay] = to(x0, y0, 0);
			const [bx, by] = to(x1, y1, 0);
			s.ctx.moveTo(ax, ay);
			s.ctx.lineTo(bx, by);
		}
		s.ctx.stroke();
		s.ctx.restore();

		/* Ring labels sat on top of the dashes and were unreadable. They now hang
		   off the +Re axis with the surface punched out behind them, so the dashed
		   circle passes behind the text instead of through it. */
		const tag = (text: string, r: number) => {
			const [px, py] = to(r, 0, 0);
			s.ctx.font = '9px var(--font-mono), monospace';
			s.ctx.textAlign = 'center';
			s.ctx.textBaseline = 'middle';
			const w = s.ctx.measureText(text).width + 6;
			s.ctx.fillStyle = token('--void');
			s.ctx.fillRect(px - w / 2, py - 12, w, 11);
			s.ctx.fillStyle = token('--ink-4');
			s.ctx.fillText(text, px, py - 6.5);
		};
		tag('|ψ|=1', R);
		tag('1e-3', rad(1e-3));

		// the spiral, in log radius, fading as the transform dies
		const pt = (i: number) => {
			const m = Math.hypot(re[i], im[i]);
			const r = rad(m);
			return to((re[i] / (m || 1)) * r, (im[i] / (m || 1)) * r, zOf(t[i]));
		};
		s.ctx.lineJoin = 'round';
		for (let i = 1; i < N; i++) {
			if (Math.hypot(re[i], im[i]) < 1e-3) break;
			const a = 1 - i / N;
			const [ax, ay] = pt(i - 1);
			const [bx, by] = pt(i);
			s.ctx.beginPath();
			s.ctx.moveTo(ax, ay);
			s.ctx.lineTo(bx, by);
			s.ctx.strokeStyle = token('--obs');
			s.ctx.globalAlpha = 0.25 + 0.75 * a;
			s.ctx.lineWidth = 1 + 1.4 * a;
			s.ctx.stroke();
		}
		s.ctx.globalAlpha = 1;

		// ψ(0) = 1, on the circle
		const [zx, zy] = to(R, 0, 0);
		s.ctx.beginPath();
		s.ctx.arc(zx, zy, 3, 0, Math.PI * 2);
		s.ctx.fillStyle = token('--truth');
		s.ctx.shadowColor = token('--truth');
		s.ctx.shadowBlur = 8;
		s.ctx.fill();
		s.ctx.shadowBlur = 0;

		s.ctx.font = '9px var(--font-mono), monospace';
		s.ctx.fillStyle = token('--ink-4');
		s.ctx.textAlign = 'left';
		s.ctx.textBaseline = 'top';
		s.ctx.fillText('Re', to(R + 10, 0, 0)[0] - 2, to(R + 10, 0, 0)[1] + 3);
		s.ctx.fillText('Im', to(0, R + 10, 0)[0] + 4, to(0, R + 10, 0)[1] - 4);

		if (!dragged) {
			s.ctx.fillStyle = token('--ink-4');
			s.ctx.globalAlpha = 0.75;
			s.ctx.textAlign = 'center';
			s.ctx.textBaseline = 'bottom';
			s.ctx.fillText('drag to turn — the third axis is t', s.w / 2, s.h - 4);
			s.ctx.globalAlpha = 1;
		}
	}

	function draw() {
		if (!magCanvas) return;
		const s = surface(magCanvas);
		if (s) {
			// the outgoing face underneath, the incoming one over it
			if (fading) drawMag(s, fading, 1 - blend, true);
			drawMag(s, shown, blend, !fading);
		}
		drawPhase();
	}

	/* Switching face used to be a cut: the quotient simply appeared, four decades
	   tall, in one frame. It now crossfades over a fifth of a second, which is
	   long enough to see *which* curve arrived and where it came from.

	   `mode` is the only thing this effect may depend on. Reading `shown` here as
	   well made the effect a dependency of its own `shown = mode` write: Svelte
	   re-ran it immediately, the re-run's cleanup cancelled the frame that had
	   just been scheduled, and the fade stopped dead at blend = 0 — which drew the
	   outgoing face at full strength and the incoming one at nothing. Clicking
	   "divide" appeared to do nothing at all. */
	let shown = $state<'observe' | 'divide' | 'fit'>('observe');
	let blend = $state(1);
	let raf = 0;
	$effect(() => {
		const to = mode;
		return untrack(() => {
			if (to === shown) return;
			const from = shown;
			const t0 = performance.now();
			cancelAnimationFrame(raf);
			const step = (now: number) => {
				const u = Math.min(1, (now - t0) / 260);
				// ease-in-out, so the incoming curve does not snap at either end
				blend = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
				if (u < 1) raf = requestAnimationFrame(step);
				else {
					blend = 1;
					fading = null;
				}
			};
			fading = from;
			shown = to;
			blend = 0;
			raf = requestAnimationFrame(step);
			return () => cancelAnimationFrame(raf);
		});
	});
	/** The face on its way out, drawn under the incoming one while it fades. */
	let fading = $state<'observe' | 'divide' | 'fit' | null>(null);

	let drag = $state<{ x: number; y: number } | null>(null);
	function down(e: PointerEvent) {
		drag = { x: e.clientX, y: e.clientY };
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	const CLAMP = Math.PI / 2 - 0.06;
	function move(e: PointerEvent) {
		if (!drag) return;
		yaw = Math.max(-CLAMP, Math.min(CLAMP, yaw + (e.clientX - drag.x) * 0.006));
		/* A finger gets the horizontal axis only. The canvas is 368px tall in the
		   middle of a long page, and `touch-action: none` over that much of a phone
		   screen means a vertical swipe there does nothing — the reader is stuck on
		   a figure with no way to scroll past it but to find its edge. Vertical
		   belongs to the page; horizontal still turns the helix, which is the axis
		   that shows the third dimension anyway. */
		if (e.pointerType !== 'touch') {
			pitch = Math.max(-CLAMP, Math.min(CLAMP, pitch + (e.clientY - drag.y) * 0.006));
		}
		drag = { x: e.clientX, y: e.clientY };
		dragged = true;
	}
	const up = () => (drag = null);

	function reset() {
		yaw = 0;
		pitch = 0;
		dragged = false;
	}

	onMount(() => {
		const ro = new ResizeObserver(draw);
		ro.observe(wrap);
		draw();
		return () => ro.disconnect();
	});

	$effect(() => {
		void [data, shown, fading, blend, yaw, pitch, dragged];
		draw();
	});
</script>

<!-- The phase box is square, and exactly as wide as it is tall. A fractional
     column made it far wider than the circle inside it, so a third of the panel
     was empty air either side; a *fixed* column did the same thing in reverse
     on a narrow window and squeezed the magnitude plot to nothing. Square at md
     and up, stacked below it. -->
<div
	bind:this={wrap}
	class="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]"
	data-tour="fourier-figures"
>
	<div class="well" data-tour="fourier-mag">
		<canvas bind:this={magCanvas} class="block w-full" style="height:{height}px"></canvas>
	</div>
	<div class="well relative md:w-[var(--phase)]" data-tour="fourier-phase">
		<canvas
			bind:this={phaseCanvas}
			class="turnable block w-full select-none"
			style="height:{height}px;cursor:{drag ? 'grabbing' : 'grab'}"
			onpointerdown={down}
			onpointermove={move}
			onpointerup={up}
			onpointercancel={up}
		></canvas>
		{#if dragged}
			<button
				class="reset-cam absolute end-2 top-2"
				onclick={reset}
				aria-label="Look straight down the t axis again"
				title="Look straight down the t axis again"
			>
				<HugeiconsIcon icon={ICON.reset} size={13} strokeWidth={2} />
			</button>
		{/if}
	</div>
</div>

<style>
	/* Horizontal drags are ours, vertical belongs to the page. */
	.turnable {
		touch-action: pan-y;
	}
	.reset-cam {
		display: grid;
		place-items: center;
		inline-size: 22px;
		block-size: 22px;
		border-radius: 50%;
		border: none;
		background: color-mix(in srgb, var(--surface-3) 80%, transparent);
		color: var(--ink-3);
		cursor: pointer;
		transition:
			background 0.14s,
			color 0.14s;
	}
	.reset-cam:hover {
		background: var(--surface-3);
		color: var(--ink);
	}
</style>
