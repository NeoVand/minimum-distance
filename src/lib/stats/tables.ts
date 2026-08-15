/* The dissertation's printed results, transcribed.
 *
 * Every number here is read off Litton (2009). They are the app's yardstick:
 * whenever a study finishes, its live median ISE and IQR are shown next to the
 * corresponding cell, so the reader can see whether the browser reproduced the
 * paper or not. Blanks are cells the source did not report — Delaigle & Gijbels
 * published only part of the grid, and the dissertation marks the gaps.
 *
 *   Table 1  minimum distance, normal measurement error       (p. 25)
 *   Table 2  deconvoluting KDE, normal error, Delaigle-Gijbels (p. 26)
 *   Table 3  minimum distance, Laplace measurement error      (p. 31)
 *   Table 4  deconvoluting KDE, Laplace error, Delaigle-Gijbels (p. 32)
 *   Table 5  Hall & Yao explicit CF inversion, LRE model      (p. 57)
 *   Table 6  minimum distance from univariate residuals, LRE  (p. 63)
 *   Table 7  minimum distance from bivariate residuals, LRE   (p. 64)
 *
 * Tables 1-4 report 100 replications for minimum distance and 500 for the
 * deconvoluting kernel estimator; 5-7 report 100 each.
 */

export type Cell = { median: number; iqr: number } | null;

export interface PublishedTable {
	readonly id: string;
	readonly caption: string;
	readonly source: string;
	/** Sample sizes — n for Chapter II, p for Chapter III. */
	readonly sizes: readonly number[];
	readonly sizeLabel: string;
	readonly replications: number;
	/** rows = sizes, cols = the four densities. */
	readonly cells: readonly (readonly Cell[])[];
}

const c = (median: number, iqr: number): Cell => ({ median, iqr });

export const TABLE_1: PublishedTable = {
	id: 'md-normal',
	caption: 'Minimum distance, normal measurement error',
	source: 'Litton (2009), Table 1, p. 25',
	sizes: [50, 100, 250, 500],
	sizeLabel: 'n',
	replications: 100,
	cells: [
		[c(0.0098, 0.0146), c(0.0213, 0.0154), c(0.0346, 0.0235), c(0.0052, 0.0035)],
		[c(0.0062, 0.0083), c(0.0176, 0.0106), c(0.0228, 0.0248), c(0.0033, 0.0022)],
		[c(0.0029, 0.0044), c(0.0143, 0.0094), c(0.0139, 0.0229), c(0.0022, 0.0013)],
		[c(0.0018, 0.0024), c(0.0114, 0.0035), c(0.0086, 0.0142), c(0.0017, 0.001)]
	]
};

export const TABLE_2: PublishedTable = {
	id: 'dkde-normal',
	caption: 'Deconvoluting kernel estimator, normal measurement error',
	source: 'Delaigle & Gijbels (2004), via Litton Table 2, p. 26',
	sizes: [50, 100, 250, 500],
	sizeLabel: 'n',
	replications: 500,
	cells: [
		[c(0.011, 0.012), null, null, null],
		[c(0.008, 0.0075), c(0.018, 0.0084), c(0.027, 0.013), null],
		[c(0.0051, 0.0042), null, c(0.02, 0.011), c(0.0023, 0.0011)],
		[null, null, null, null]
	]
};

export const TABLE_3: PublishedTable = {
	id: 'md-laplace',
	caption: 'Minimum distance, Laplace measurement error',
	source: 'Litton (2009), Table 3, p. 31',
	sizes: [50, 100, 250, 500],
	sizeLabel: 'n',
	replications: 100,
	cells: [
		[c(0.0098, 0.015), c(0.0181, 0.0086), c(0.0224, 0.02), c(0.0043, 0.0029)],
		[c(0.0058, 0.0089), c(0.0168, 0.0089), c(0.0153, 0.0108), c(0.003, 0.0017)],
		[c(0.0027, 0.0041), c(0.0109, 0.0047), c(0.0088, 0.0098), c(0.002, 0.0013)],
		[c(0.0018, 0.0019), c(0.0083, 0.0044), c(0.0056, 0.0064), c(0.0015, 0.0012)]
	]
};

export const TABLE_4: PublishedTable = {
	id: 'dkde-laplace',
	caption: 'Deconvoluting kernel estimator, Laplace measurement error',
	source: 'Delaigle & Gijbels (2004), via Litton Table 4, p. 32',
	sizes: [50, 100, 250, 500],
	sizeLabel: 'n',
	replications: 500,
	cells: [
		[c(0.011, 0.011), null, null, null],
		[c(0.0071, 0.008), c(0.015, 0.0063), c(0.018, 0.012), null],
		[c(0.0041, 0.0035), null, c(0.011, 0.0074), c(0.0021, 0.0011)],
		[null, null, null, null]
	]
};

export const TABLE_5: PublishedTable = {
	id: 'hallyao',
	caption: 'Hall & Yao explicit characteristic function inversion',
	source: 'Litton (2009), Table 5, p. 57',
	sizes: [100, 250, 500, 1000],
	sizeLabel: 'p',
	replications: 100,
	cells: [
		[c(0.2452, 0.0412), c(0.0906, 0.0219), c(0.3991, 0.271), c(0.0978, 0.0104)],
		[c(0.0727, 0.0106), c(0.0843, 0.0122), c(0.391, 0.1801), c(0.097, 0.01)],
		[c(0.0563, 0.0042), c(0.0853, 0.0094), c(0.3843, 0.1529), c(0.097, 0.0104)],
		[c(0.0427, 0.0038), c(0.0767, 0.0062), c(0.2644, 0.0934), c(0.0713, 0.0056)]
	]
};

export const TABLE_6: PublishedTable = {
	id: 'md-lre-uni',
	caption: 'Minimum distance from the univariate residual distribution',
	source: 'Litton (2009), Table 6, p. 63',
	sizes: [100, 250, 500, 1000],
	sizeLabel: 'p',
	replications: 100,
	cells: [
		[c(0.0186, 0.0134), c(0.0827, 0.0251), c(0.3079, 0.0181), c(0.0276, 0.008)],
		[c(0.0173, 0.0141), c(0.0731, 0.0214), c(0.2813, 0.0145), c(0.0234, 0.009)],
		[c(0.0158, 0.0112), c(0.0676, 0.0194), c(0.2771, 0.0132), c(0.0207, 0.0057)],
		[c(0.0123, 0.0108), c(0.0592, 0.0188), c(0.2548, 0.0142), c(0.0181, 0.0048)]
	]
};

export const TABLE_7: PublishedTable = {
	id: 'md-lre-bi',
	caption: 'Minimum distance from the bivariate residual distribution',
	source: 'Litton (2009), Table 7, p. 64',
	sizes: [100, 250, 500, 1000],
	sizeLabel: 'p',
	replications: 100,
	cells: [
		[c(0.0192, 0.0122), c(0.0791, 0.0281), c(0.3295, 0.0173), c(0.0256, 0.0099)],
		[c(0.0179, 0.0119), c(0.0717, 0.0202), c(0.305, 0.0157), c(0.0219, 0.0085)],
		[c(0.0133, 0.0106), c(0.0682, 0.0189), c(0.284, 0.0112), c(0.0193, 0.0068)],
		[c(0.0107, 0.0101), c(0.0572, 0.0163), c(0.2441, 0.0109), c(0.0185, 0.0051)]
	]
};

/** Look up a published cell by (table, sample size, density index). */
export function lookup(table: PublishedTable, size: number, density: number): Cell {
	const row = table.sizes.indexOf(size);
	if (row < 0) return null;
	return table.cells[row][density] ?? null;
}

export const MEASUREMENT_TABLES = { normal: [TABLE_1, TABLE_2], laplace: [TABLE_3, TABLE_4] };
export const LRE_TABLES = [TABLE_6, TABLE_5, TABLE_7];
