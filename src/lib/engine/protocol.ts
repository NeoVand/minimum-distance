/* Wire format between the page and the worker that owns jax-js. */

import type { ErrorKind } from '$lib/stats/errors';

export interface RpcRequest {
	id: number;
	op: string;
	[k: string]: unknown;
}

export interface StudyRequest {
	/** Index into TARGETS. */
	density: number;
	error: ErrorKind;
	n: number;
	replications: number;
	seed: number;
	nsr?: number;
	xPoints?: number;
	/** Include the deconvoluting kernel estimator alongside minimum distance. */
	withDkde?: boolean;
}

export interface StudyProgress {
	stage: 'sampling' | 'fitting' | 'scoring' | 'done';
	done: number;
	total: number;
}

export interface StudyResult {
	/** Shared x-grid, length nx. */
	x: Float64Array;
	dx: number;
	truth: Float64Array;
	/** Estimates, R × nx, row-major. */
	mdCurves: Float64Array;
	dkdeCurves: Float64Array | null;
	iseMd: Float64Array;
	iseDkde: Float64Array | null;
	sigma: Float64Array;
	L: Int32Array;
	/** Mixing weights of the first replication, for the atom comb. */
	firstP: Float64Array;
	firstMu: Float64Array;
	firstSigma: number;
	/** Wall clock inside the worker, and where it went. */
	elapsedMs: number;
	solves: number;
	device: string;
}

export interface DeviceInfo {
	device: string;
	available: string[];
	webgpu: boolean;
}
