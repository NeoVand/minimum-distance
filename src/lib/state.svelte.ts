/* The one piece of shared state: what problem the reader is currently looking
 * at. Every act reads from this, so changing the target density in Act 0
 * changes the Fourier ribbon, the single-sample comparison and the ensemble
 * shelf together. That coupling is the point — the reader should be able to feel
 * one setting propagate through the whole argument.
 */

import { TARGETS, DEFAULT_NSR } from './stats/densities';
import { makeError, type ErrorKind } from './stats/errors';

export const SAMPLE_SIZES = [50, 100, 250, 500] as const;
export const GROUP_COUNTS = [100, 250, 500, 1000] as const;

/** The five acts, named once, used by the header and every act heading. */
export const ACTS = [
	{ id: 'setup', n: '0', label: 'the smear' },
	{ id: 'fourier', n: 'I', label: 'the division' },
	{ id: 'sample', n: 'II', label: 'one sample' },
	{ id: 'ensemble', n: 'III', label: 'a hundred' },
	{ id: 'effects', n: 'IV', label: 'random effects' },
	{ id: 'image', n: 'V', label: 'a picture' }
] as const;

class Controls {
	/** Index into TARGETS — the four targets of Chapter II. */
	density = $state(2);
	error = $state<ErrorKind>('normal');
	n = $state(100);
	/** Var(Z)/Var(X). Starts at the paper's value for the chosen density. */
	nsr = $state(0.25);
	seed = $state(20090801);
	/** Whether the reader has overridden the paper's noise level. */
	nsrTouched = $state(false);

	/** Which face of the transform Act I is showing. Shared rather than local so
	    the guided tour can walk the reader through observe → divide → fit. */
	fourierMode = $state<'observe' | 'divide' | 'fit'>('observe');

	/** Chapter III. */
	lreDensity = $state(0);
	p = $state(250);
	reps = $state(3);

	replications = $state(60);

	get target() {
		return TARGETS[this.density];
	}
	get paperNsr() {
		return DEFAULT_NSR[this.density];
	}
	get errorLaw() {
		return makeError(this.error, this.effectiveNsr * this.target.variance);
	}
	get effectiveNsr() {
		return this.nsrTouched ? this.nsr : DEFAULT_NSR[this.density];
	}

	setDensity(i: number) {
		this.density = i;
		if (!this.nsrTouched) this.nsr = DEFAULT_NSR[i];
	}

	/** Draw a new sample without changing anything else. */
	reseed() {
		this.seed = (this.seed * 1103515245 + 12345) % 2147483647;
	}
}

export const controls = new Controls();

/** Where the reader is, so the header can show it and the scenes can idle. */
class Progress {
	act = $state(0);
	device = $state('…');
	webgpu = $state(false);
	warmed = $state(false);
}

export const nav = new Progress();
