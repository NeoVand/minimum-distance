# Minimum Distance

**Deconvolution without dividing** — an interactive reading of Nathaniel A. Litton,
_Deconvolution in Random Effects Models via Normal Mixtures_ (Texas A&M, 2009,
advised by Jeffrey D. Hart).

**→ [neovand.github.io/minimum-distance](https://neovand.github.io/minimum-distance/)**

You are handed numbers that are each wrong by an unknown amount. You know the law
the errors came from. Recover the density of the thing you actually care about.

Every classical estimator does this by dividing in Fourier space — and the
denominator goes to zero. Litton's answer is to refuse the division: model the
target as a mixture of normals, push it _forward_ through the known error law,
and pick the mixing weights that make the prediction closest to what was
observed. That turns an ill-posed inverse problem into a convex least-squares
problem over the probability simplex.

The page runs both his method and the two it is measured against, live, on your
own GPU. Nothing is precomputed and nothing is fetched.

## The acts

|     | Act            | What it shows                                                                                                                           |
| --- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | The smear      | the measurement error model, exactly, with the paper's four target densities                                                            |
| I   | The division   | the empirical transform on a log axis, its n^(−1/2) noise floor, and the quotient climbing off it — plus the phase spiral on log radius |
| II  | One sample     | minimum distance vs. the deconvoluting kernel, and the mixture atoms as a comb                                                          |
| III | A hundred      | both ensembles as pointwise quartile fans on one scale, and Tables 1–4 live                                                             |
| IV  | Random effects | Figure 12 as small multiples over n, then minimum distance vs. Hall & Yao                                                               |
| V   | A picture      | the same argument in two dimensions — a typeset equation blurred by a known kernel, and what four estimators make of it                 |

Every figure is 2-D canvas. An earlier version rendered three of them in three.js
on WebGPU; all three were removed. They cost more screen area than they earned,
the shelf's depth axis carried an unordered nuisance index that occluded the very
tails it claimed to show, and the phase helix auto-ranged itself so switching the
error law destroyed the comparison the act exists to make.

## What is actually computed

Three estimators, all from scratch:

- **Minimum distance** (Litton 2009) — mixture over the simplex, σ by k-fold
  cross-validated log-likelihood, L by the elbow in the metric.
- **The deconvoluting kernel estimator** (Stefanski & Carroll 1990) with the
  Delaigle–Gijbels kernel, at both its plug-in bandwidth and an oracle bandwidth
  no analyst could have.
- **Explicit characteristic function inversion** (Hall & Yao 2003) for the
  location random effects model.

`src/lib/stats/` is the reference implementation — plain arrays, one replication
at a time, deliberately literal, and calibrated against the printed tables in
`src/lib/stats/__tests__/calibrate.spec.ts`.

## Why a GPU

One cell of Table 1 is 100 replications × (18 scales × 5 folds + 12 component
counts) ≈ **10 000 constrained least-squares problems**, each at most 20 × 20.
No single problem justifies a kernel launch; ten thousand at once saturate the
machine. `src/lib/engine/` batches them with [jax-js](https://jax-js.com) on
WebGPU inside a worker, using two structural facts:

- the Gram matrix is **Toeplitz** (equally spaced means ⇒ `G[j][k]` depends only
  on `|j−k|`), so an L×L matrix collapses to L numbers;
- neither basis depends on σ, so the whole scale sweep is one batched matmul.

The simplex projection is written branch-free and of constant graph depth, so
every problem in the batch does identical work.

`src/lib/engine/__tests__/parity.spec.ts` runs the batched and serial paths on
the same seed and checks them replication by replication: identical σ, identical
L, ISE agreeing to float32 precision.

## Develop

```sh
npm install
npm run dev
```

```sh
npm run check                       # types
npm run lint                        # eslint + prettier
npx vitest run --project server      # 31 tests, ~1 min
REPS=100 npx vitest run --project server calibrate   # the slow calibration
npm run build                        # static site into build/
```

Figures need nothing but a 2-D canvas. jax-js falls back to WASM where WebGPU is
missing — slower, same numbers.

## Fidelity

The dissertation specifies the estimator completely and the search grids
incompletely. Every choice this reimplementation had to make on its own is
listed in the page's colophon, with what it cost.

At 100 replications a cell, live medians land within a factor of two of **29 of
the 32** printed cells of Tables 1 and 3. The three misses are all density 3, the
normal mixture, at n ≥ 250, where this search runs 2.0–2.9× the printed median:
that target is the one the paper sharpens fastest with more data, and the σ and L
search here does not keep up. Both comparisons the paper argues for come out the
same way regardless.

Chapter III goes the other way. This implementation's LRE error falls by a factor
of ten from p = 100 to p = 1000 while Table 6 falls by one and a half, so its
figures sit well under the printed ones and the gap widens with p. A rate that
flat reads like a fixed implementation floor rather than a property of the
estimator — §3.1 permits the induced density to be obtained "by simulation", and
simulation error would not shrink with p. Without the 2009 code that stays a
conjecture; what does reproduce is the ratio the chapter actually argues for.

The dissertation itself is not redistributed here — it is Litton's work, not
mine. Obtain it from Texas A&M's OAKTrust repository and drop it in
`reference/`, which this repository ignores.
