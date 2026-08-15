/* Results, kept.
 *
 * Every cell on this page is a deterministic function of its settings — the
 * seed is one of them — so a cell that has been computed once never needs
 * computing again. Without this, changing the density and changing it back
 * threw away thirty seconds of arithmetic and left the reader looking at an
 * empty well and a run button, which is the worst possible answer to "what
 * does this configuration look like?" when the app already knew.
 *
 * It also lets the page work ahead: the acts run their current configuration
 * speculatively in the background, so scrolling down finds the figures drawn
 * rather than waiting. A cache hit is what makes that free on the way back.
 *
 * Deliberately not reactive state. The panels hold what they display; this
 * holds what has been computed.
 */

import type { StudyRequest, StudyResult } from './protocol';
import type { LreCellSpec } from '$lib/stats/study-lre';
import type { LreResult } from './engine';

/** Stable key for a spec — property order is fixed by the writer, not the caller. */
export const studyKey = (s: StudyRequest) =>
	[s.density, s.error, s.n, s.replications, s.seed, s.nsr ?? 'default'].join('|');

export const lreKey = (s: LreCellSpec) => [s.density, s.p, s.n, s.replications, s.seed].join('|');

/**
 * Bounded, because a cell is a few megabytes of curves and a reader can visit a
 * lot of configurations. Oldest out first; the numbers are cheap to recompute.
 */
export class Store<T> {
	private map = new Map<string, T>();
	constructor(private limit: number) {}

	get(key: string) {
		const hit = this.map.get(key);
		// touch, so the least *recently used* is the one evicted
		if (hit !== undefined) {
			this.map.delete(key);
			this.map.set(key, hit);
		}
		return hit;
	}
	has(key: string) {
		return this.map.has(key);
	}
	drop(key: string) {
		this.map.delete(key);
	}
	set(key: string, value: T) {
		this.map.delete(key);
		this.map.set(key, value);
		while (this.map.size > this.limit) this.map.delete(this.map.keys().next().value!);
	}
}

export const studyCache = new Store<StudyResult>(24);
export const lreCache = new Store<LreResult>(16);

/** Six 256×256 fields is three megabytes a settling, so this one is kept short. */
export const deblurCache = new Store<import('$lib/imaging/deblur').DeblurResult>(4);
export const deblurKey = (psf: number, noise: number) => `${psf}|${noise}`;
