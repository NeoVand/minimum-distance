/* The worker that owns jax-js.
 *
 * Everything expensive happens here so the page never drops a frame: the
 * batched studies, the single-sample fits behind Act II, and the random effects
 * comparison. Devices do not cross threads, so `init()` and `defaultDevice()`
 * are called in here, not on the page.
 */

import { init, defaultDevice } from '@jax-js/jax';
import { runStudyGpu, makeContext, type GpuContext } from './study-gpu';
import { runLreCell, type LreCellSpec, type LreReplication } from '$lib/stats/study-lre';
import { fitMd, DEFAULT_MD_OPTIONS } from '$lib/stats/md';
import { dkdeOnGrid, pluginBandwidth, oracleBandwidth } from '$lib/stats/dkde';
import { mixtureOnGrid } from '$lib/stats/convolve';
import { ise } from '$lib/stats/ise';
import { studyGrid, drawSample } from '$lib/stats/study';
import { makeError } from '$lib/stats/errors';
import { TARGETS, DEFAULT_NSR } from '$lib/stats/densities';
import { Rng } from '$lib/stats/rng';
import { runDeblur, type DeblurRequest } from '$lib/imaging/deblur';
import type { RpcRequest, StudyRequest, StudyResult } from './protocol';

const post = (msg: unknown, transfer?: Transferable[]) =>
	(self as unknown as Worker).postMessage(msg, { transfer: transfer ?? [] });

/** Everything in a study result worth moving rather than copying. */
const curveBuffers = (r: StudyResult): Transferable[] =>
	[
		r.x.buffer,
		r.truth.buffer,
		r.mdCurves.buffer,
		r.iseMd.buffer,
		r.sigma.buffer,
		r.L.buffer,
		r.firstP.buffer,
		r.firstMu.buffer,
		r.dkdeCurves?.buffer,
		r.iseDkde?.buffer
	].filter(Boolean) as Transferable[];

/**
 * The wire shape of a random-effects cell, complete or still running.
 *
 * `x` and `truth` are copied rather than referenced because a preview's buffers
 * are transferred, and the loop that produced them is still using the originals.
 */
function lreShape(c: {
	x: Float64Array;
	dx: number;
	truth: Float64Array;
	reps: readonly LreReplication[];
	elapsedMs?: number;
}) {
	const nx = c.x.length;
	const R = c.reps.length;
	const mdCurves = new Float64Array(R * nx);
	const hyCurves = new Float64Array(R * nx);
	for (let r = 0; r < R; r++) {
		mdCurves.set(c.reps[r].md, r * nx);
		hyCurves.set(c.reps[r].hy, r * nx);
	}
	return {
		x: c.x.slice(),
		dx: c.dx,
		truth: c.truth.slice(),
		mdCurves,
		hyCurves,
		iseMd: Float64Array.from(c.reps.map((r) => r.iseMd)),
		iseHy: Float64Array.from(c.reps.map((r) => r.iseHy)),
		iseHyOracle: Float64Array.from(c.reps.map((r) => r.iseHyOracle)),
		negFrac: c.reps.reduce((a, r) => a + r.negativeFraction, 0) / R,
		elapsedMs: c.elapsedMs ?? 0
	};
}

const lreBuffers = (r: ReturnType<typeof lreShape>): Transferable[] => [
	r.x.buffer,
	r.truth.buffer,
	r.mdCurves.buffer,
	r.hyCurves.buffer,
	r.iseMd.buffer,
	r.iseHy.buffer,
	r.iseHyOracle.buffer
];

let ctx: GpuContext | null = null;
let available: string[] = [];

/* Speculative work — the cells run in the background so a reader scrolling down
   finds the figures already drawn — must never make the app feel stuck. Any
   real request cancels it first, and because the random effects cell yields
   between replications the worker is actually listening when that arrives. */
let cancelled = false;

async function ensure(preferred?: string) {
	if (ctx && (!preferred || ctx.device === preferred)) return ctx;
	if (!available.length) available = await init();
	const device =
		preferred && available.includes(preferred)
			? preferred
			: available.includes('webgpu')
				? 'webgpu'
				: 'wasm';
	defaultDevice(device as 'cpu' | 'wasm' | 'webgpu' | 'webgl');
	ctx = makeContext(device);
	return ctx;
}

const handlers: Record<string, (req: RpcRequest) => Promise<unknown> | unknown> = {
	async init(req) {
		const c = await ensure(req.device as string | undefined);
		return { device: c.device, available, webgpu: available.includes('webgpu') };
	},

	/**
	 * Compile the FISTA kernel before anyone asks for a study. The first traced
	 * call costs several seconds; doing it while the reader is still on Act 0
	 * means the first "run" they trigger feels instant.
	 */
	async warm(req) {
		const c = await ensure(req.device as string | undefined);
		const t0 = performance.now();
		await runStudyGpu({ density: 0, error: 'normal', n: 50, replications: 2, seed: 1 }, c, {
			...DEFAULT_MD_OPTIONS,
			sigmaGrid: DEFAULT_MD_OPTIONS.sigmaGrid.slice(0, 4),
			lGrid: [4, 8]
		});
		return { device: c.device, compileMs: performance.now() - t0 };
	},

	/**
	 * A full cell, batched on device, in one message.
	 *
	 * Delivering it in slices so the figure could build was tried and measured at
	 * roughly four times the wall clock — the run is dispatch-bound, and slicing
	 * multiplies the kernel launches without reducing them. See study-gpu.ts.
	 */
	async study(req) {
		const c = await ensure(req.device as string | undefined);
		const spec = req.spec as StudyRequest;
		const res = await runStudyGpu(spec, c, DEFAULT_MD_OPTIONS, (p) =>
			post({ id: req.id, event: 'progress', p })
		);
		return { ...res, __transfer: curveBuffers(res) };
	},

	/**
	 * One replication, with every intermediate the figures need: the estimate,
	 * both competitors, the mixture atoms, and the two selection curves.
	 */
	sample(req) {
		const spec = req.spec as StudyRequest;
		const target = TARGETS[spec.density];
		const nsr = spec.nsr ?? DEFAULT_NSR[spec.density];
		const err = makeError(spec.error, nsr * target.variance);
		const { x, dx } = studyGrid(target, spec.xPoints ?? 512);
		const truth = new Float64Array(x.length);
		for (let i = 0; i < x.length; i++) truth[i] = target.pdf(x[i]);

		const rng = new Rng(spec.seed);
		const { x: latent, y } = drawSample(target, err, spec.n, rng);
		const fit = fitMd(y, err);
		const md = mixtureOnGrid(x, fit.p, fit.mu, fit.sigma);
		const hp = pluginBandwidth(y, err);
		const dkde = dkdeOnGrid(x, y, err, hp);
		const ho = oracleBandwidth(y, err, x, dx, truth, Math.sqrt(target.variance));
		const dkdeOracle = dkdeOnGrid(x, y, err, ho);

		return {
			x,
			dx,
			truth,
			latent,
			y,
			md,
			dkde,
			dkdeOracle,
			p: fit.p,
			mu: fit.mu,
			sigma: fit.sigma,
			L: fit.L,
			h: fit.h,
			hPlugin: hp,
			hOracle: ho,
			elbow: fit.elbow,
			sigmaCurve: fit.sigmaCurve,
			iseMd: ise(md, truth, dx),
			iseDkde: ise(dkde, truth, dx),
			iseDkdeOracle: ise(dkdeOracle, truth, dx),
			__transfer: [
				x.buffer,
				truth.buffer,
				latent.buffer,
				y.buffer,
				md.buffer,
				dkde.buffer,
				dkdeOracle.buffer,
				fit.p.buffer,
				fit.mu.buffer
			]
		};
	},

	/** The measurement error model with two axes instead of one. */
	image(req) {
		const spec = req.spec as DeblurRequest;
		const res = runDeblur(spec);
		return {
			...res,
			__transfer: [
				res.truth.buffer,
				res.observed.buffer,
				res.inverse.image.buffer,
				res.wiener.image.buffer,
				res.lucy.image.buffer,
				res.minimum.image.buffer
			]
		};
	},

	/** Drop whatever speculative cell is in flight. Fire and forget. */
	cancel() {
		cancelled = true;
		return { ok: true };
	},

	/**
	 * Chapter III: minimum distance against Hall & Yao.
	 *
	 * A plain host loop, one replication at a time, so every pass has a complete
	 * answer to hand back. Each one is posted as it finishes and the figure grows
	 * a replication at a time — which is the act's own argument made visible.
	 */
	async lre(req) {
		cancelled = false;
		const spec = req.spec as LreCellSpec;
		const res = await runLreCell(
			spec,
			(p) => {
				if (p.done >= p.total) return;
				const partial = lreShape(p);
				post(
					{ id: req.id, event: 'slice', done: p.done, total: p.total, result: partial },
					lreBuffers(partial)
				);
			},
			() => cancelled
		);
		const done = lreShape(res);
		return { ...done, cancelled, __transfer: lreBuffers(done) };
	}
};

self.onmessage = async (e: MessageEvent<RpcRequest>) => {
	const req = e.data;
	try {
		const handler = handlers[req.op];
		if (!handler) throw new Error(`unknown op: ${req.op}`);
		const result = (await handler(req)) as Record<string, unknown> & {
			__transfer?: Transferable[];
		};
		const transfer = result?.__transfer;
		if (transfer) delete result.__transfer;
		post({ id: req.id, ok: true, result }, transfer);
	} catch (err) {
		post({
			id: req.id,
			ok: false,
			error: err instanceof Error ? `${err.name}: ${err.message}` : String(err)
		});
	}
};
