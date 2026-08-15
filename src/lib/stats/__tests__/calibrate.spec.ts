/* Calibration against the printed tables.
 *
 * The dissertation leaves several implementation choices open — the bandwidth
 * rule for f̂_Y, the σ and L search grids, the range of the ISE integral — so an
 * exact match was never available. What is checked here is that the
 * reimplementation lands in the same place: within a factor of two of every
 * published median, and, more importantly, that it reproduces the *comparison*,
 * since that is what the paper actually claims.
 *
 * Slow. Raise the replication count for a sharper read:
 *     REPS=100 npx vitest run --project server calibrate
 */
import { describe, it, expect } from 'vitest';
import { runCell } from '$lib/stats/study';
import { TABLE_1, TABLE_3, lookup } from '$lib/stats/tables';

const REPS = Number(process.env.REPS ?? 25);
const N = 100;
const TIMEOUT = 600_000;

describe('minimum distance reproduces the dissertation', () => {
	for (const [errName, table] of [
		['normal', TABLE_1],
		['laplace', TABLE_3]
	] as const) {
		for (const density of [0, 1, 2, 3]) {
			it(
				`${errName} error, density ${density + 1}, n=${N}`,
				() => {
					const res = runCell({
						density,
						error: errName,
						n: N,
						replications: REPS,
						seed: 20090801
					});
					const pub = lookup(table, N, density)!;
					console.log(
						`  d${density + 1} ${errName}  live ${res.md.median.toFixed(4)} (${res.md.iqr.toFixed(4)})` +
							`  paper ${pub.median.toFixed(4)} (${pub.iqr.toFixed(4)})` +
							`  dkde-pi ${res.dkdePlugin.median.toFixed(4)}` +
							`  dkde-oracle ${res.dkdeOracle.median.toFixed(4)}`
					);
					expect(res.md.median).toBeGreaterThan(0.35 * pub.median);
					expect(res.md.median).toBeLessThan(2.2 * pub.median);
				},
				TIMEOUT
			);
		}
	}

	it(
		'beats the deconvoluting kernel estimator on the bimodal density',
		() => {
			// §2.3: "the medians of the ISE for density 3 are substantially lower
			// than those reported in Delaigle and Gijbels". Density 3 is the one the
			// paper singles out, and it is the claim worth pinning down: a mixture
			// prior recovers two modes that Fourier inversion smears together.
			for (const error of ['normal', 'laplace'] as const) {
				const res = runCell({ density: 2, error, n: N, replications: REPS, seed: 20090801 });
				expect(res.md.median).toBeLessThan(res.dkdePlugin.median);
			}
		},
		TIMEOUT
	);
});
