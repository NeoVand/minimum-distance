/* Main-thread client for the worker. A plain class, deliberately not reactive
 * state — the UI holds results, never the engine.
 */

import type {
	DeviceInfo,
	StudyProgress,
	StudyRequest,
	StudyResult as StudyResultT
} from './protocol';
import type { LreCellSpec } from '$lib/stats/study-lre';

type Pending = {
	resolve: (v: unknown) => void;
	reject: (e: Error) => void;
	onProgress?: (p: StudyProgress) => void;
	onSlice?: (result: unknown, done: number, total: number) => void;
};

export interface SampleResult {
	x: Float64Array;
	dx: number;
	truth: Float64Array;
	latent: Float64Array;
	y: Float64Array;
	md: Float64Array;
	dkde: Float64Array;
	dkdeOracle: Float64Array;
	p: Float64Array;
	mu: Float64Array;
	sigma: number;
	L: number;
	h: number;
	hPlugin: number;
	hOracle: number;
	elbow: { L: number; metric: number }[];
	sigmaCurve: { sigma: number; logLik: number; se: number }[];
	iseMd: number;
	iseDkde: number;
	iseDkdeOracle: number;
}

export interface LreResult {
	x: Float64Array;
	dx: number;
	truth: Float64Array;
	mdCurves: Float64Array;
	hyCurves: Float64Array;
	iseMd: Float64Array;
	iseHy: Float64Array;
	iseHyOracle: Float64Array;
	negFrac: number;
	elapsedMs: number;
}

export class Engine {
	private worker: Worker;
	private pending = new Map<number, Pending>();
	private nextId = 1;
	info: DeviceInfo | null = null;

	constructor() {
		this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
		this.worker.onmessage = (e) => this.onMessage(e);
	}

	private onMessage(e: MessageEvent) {
		const msg = e.data;
		const p = this.pending.get(msg.id);
		if (!p) return;
		if (msg.event === 'progress') {
			p.onProgress?.(msg.p);
			return;
		}
		// A run in flight, handing back everything it has finished so far.
		if (msg.event === 'slice') {
			p.onSlice?.(msg.result, msg.done, msg.total);
			return;
		}
		this.pending.delete(msg.id);
		if (msg.ok) p.resolve(msg.result);
		else p.reject(new Error(msg.error));
	}

	private call<T>(
		op: string,
		payload = {},
		onProgress?: (p: StudyProgress) => void,
		onSlice?: (result: unknown, done: number, total: number) => void
	): Promise<T> {
		const id = this.nextId++;
		return new Promise<T>((resolve, reject) => {
			this.pending.set(id, {
				resolve: resolve as (v: unknown) => void,
				reject,
				onProgress,
				onSlice
			});
			this.worker.postMessage({ id, op, ...payload });
		});
	}

	async start(device?: string): Promise<DeviceInfo> {
		this.info = await this.call<DeviceInfo>('init', { device });
		return this.info;
	}

	/** Pay the tracing cost up front, while the reader is still reading. */
	warm(device?: string) {
		return this.call<{ device: string; compileMs: number }>('warm', { device });
	}

	study(spec: StudyRequest, onProgress?: (p: StudyProgress) => void) {
		return this.call<StudyResultT>('study', { spec }, onProgress);
	}

	/**
	 * Ask the worker to abandon whatever speculative cell it is in.
	 *
	 * Fire and forget: the worker processes messages in order, and the random
	 * effects cell yields between replications, so this lands mid-cell and the
	 * cell returns early. Send it before any request the reader is waiting on.
	 */
	cancel() {
		this.worker.postMessage({ id: 0, op: 'cancel' });
	}

	/** Deblur one rasterised image through all four estimators. */
	image(spec: import('$lib/imaging/deblur').DeblurRequest) {
		return this.call<import('$lib/imaging/deblur').DeblurResult>('image', { spec });
	}

	sample(spec: StudyRequest) {
		return this.call<SampleResult>('sample', { spec });
	}

	/** Chapter III, one replication at a time — `onSlice` fires after each. */
	lre(spec: LreCellSpec, onSlice?: (partial: LreResult, done: number, total: number) => void) {
		return this.call<LreResult>(
			'lre',
			{ spec },
			undefined,
			onSlice as ((r: unknown, d: number, t: number) => void) | undefined
		);
	}

	dispose() {
		this.worker.terminate();
		this.pending.clear();
	}
}
