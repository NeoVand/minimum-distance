/* The guided tour.
 *
 * Not a feature tour — a reading of the dissertation, delivered against the
 * running app. Each step highlights the thing it is talking about and explains
 * the mathematics behind it, with the paper's own equations set properly. A
 * reader who follows it end to end should understand what deconvolution is,
 * why dividing by a characteristic function is hopeless, what Litton does
 * instead, and how the two comparisons come out.
 *
 * Steps may set the app's controls before they appear (`before`), because
 * several of them are about what happens when you switch the error law or the
 * Fourier mode, and a tour that says "now switch it yourself" loses half its
 * readers.
 */

import { driver, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { renderTex } from './render';
import { TOUR } from './steps';

export interface TourStep {
	/** CSS selector, or 'center' for a step with no anchor. */
	anchor: string;
	side?: 'top' | 'bottom' | 'left' | 'right';
	title: string;
	html: string;
	/** Run before the step is shown — used to put the app in the right state. */
	before?: () => void;
}

let active: Driver | null = null;

export function tourIsOpen() {
	return active !== null;
}

export function startTour(from = 0) {
	active?.destroy();

	// A step whose element is not on the page would abort the run; drop it and
	// keep going rather than stranding the reader mid-argument.
	const steps = TOUR.filter((s) => s.anchor === 'center' || document.querySelector(s.anchor));

	const d = driver({
		showProgress: true,
		animate: true,
		smoothScroll: true,
		allowClose: true,
		overlayColor: '#020306',
		overlayOpacity: 0.78,
		stagePadding: 8,
		stageRadius: 12,
		popoverClass: 'md-tour',
		nextBtnText: 'next →',
		prevBtnText: '← back',
		doneBtnText: 'close',
		progressText: '{{current}} / {{total}}',
		onDestroyed: () => {
			active = null;
		},
		steps: steps.map((s) => ({
			element: s.anchor === 'center' ? undefined : s.anchor,
			popover: {
				title: s.title,
				description: renderTex(s.html),
				side: s.side ?? 'bottom',
				align: 'start',
				onPopoverRender: () => s.before?.()
			}
		}))
	});

	active = d;
	d.drive(from);
	return d;
}
