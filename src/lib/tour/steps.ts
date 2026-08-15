/* The tour: a reading of Litton (2009), delivered against the running app.
 *
 * Twenty-four steps, each anchored to the thing it is talking about. Equations
 * are written as `<span class="tex">…</span>` and `<div class="tex-block">…</div>`
 * holding raw LaTeX, which `renderTex` hands to KaTeX at display time — so the
 * source stays readable and the popovers set real mathematics rather than
 * unicode approximations of it.
 *
 * `String.raw` throughout, because every second character is a backslash.
 *
 * A few steps drive the app themselves. The three Act I steps switch the
 * transform panel between observe, divide and fit, because the argument is
 * about what changes between those three views and a reader who has to find
 * the control first has already lost the thread. Nothing else is touched: the
 * error law, the density and the sample size stay wherever the reader left
 * them, and the steps that want them changed say so in words.
 */

import type { TourStep } from './index';
import { controls } from '$lib/state.svelte';

export const TOUR: TourStep[] = [
	{
		anchor: 'center',
		title: 'Deconvolution, from the inside',
		html: String.raw`<p>This page is a working reproduction of <em>Deconvolution in Random Effects Models via Normal Mixtures</em> — Nathaniel A. Litton's 2009 Texas A&amp;M dissertation, advised by Jeffrey D. Hart. It attacks two problems in which the quantity you care about is never observed directly: the classical measurement error model <span class="tex">Y_i = X_i + Z_i</span>, where the error law is known, and a location random effects model where nothing is known at all.</p><p>One idea runs through both, and it is contrarian: refuse to invert. Propose a density, push it <em>forward</em> through the model, and measure how far the prediction lands from what was actually seen. Every figure ahead is computed live in your browser, from a seed you can read off the control bar.</p>`
	},
	{
		anchor: '[data-tour="controls"]',
		side: 'bottom',
		title: 'The problem, configured once',
		html: String.raw`<p>Four target densities <span class="tex">f_X</span>, in the paper's order of increasing difficulty (Figure 2): <span class="tex">N(0,1)</span>, <span class="tex">\chi^2(3)</span>, <span class="tex">\tfrac12 N(-3,1)+\tfrac12 N(2,1)</span>, and <span class="tex">\tfrac25\Gamma(5,1)+\tfrac35\Gamma(13,1)</span>. Two error laws, normal and Laplace, following Delaigle &amp; Gijbels (2004). Four sample sizes, 50 to 500.</p><p>The slider is the noise-to-signal ratio <span class="tex">\mathrm{Var}(Z)/\mathrm{Var}(X)</span>. The simulations fix that ratio rather than <span class="tex">\sigma_Z^2</span> itself: 0.25 for densities 1–3, and 0.10 for density 4, whose two unequal modes are subtler and would be erased at the higher level. Every act on this page reads from this one strip.</p>`
	},
	{
		anchor: '[data-tour="smear"]',
		side: 'right',
		title: 'The model, and the direction that is easy',
		html: String.raw`<p>The bright curve is the truth <span class="tex">f_X</span>. The faint hump at the mode is the error law <span class="tex">f_Z</span>. The filled curve is what actually reaches you, and the ticks along the axis are one sample of it. Because <span class="tex">X_i</span> and <span class="tex">Z_i</span> are independent, the observed density is an exact convolution:</p><div class="tex-block">f_Y = f_X * f_Z, \qquad f_Y(y)=\int_{-\infty}^{\infty} f_X(y-u)\,f_Z(u)\,du</div><p>Drag the noise slider up and watch the blur swallow the second mode. That direction is a smooth, stable, well-posed map. Undoing it is the entire dissertation.</p>`
	},
	{
		anchor: '#fourier',
		side: 'top',
		title: 'Convolution is multiplication',
		before: () => (controls.fourierMode = 'observe'),
		html: String.raw`<p>Take characteristic functions and the convolution collapses to a product:</p><div class="tex-block">\psi_Y(t) = \psi_X(t)\,\psi_Z(t)</div><p>So the obvious estimator solves for <span class="tex">\psi_X</span> and inverts. That is precisely the deconvoluting kernel density estimator of Stefanski &amp; Carroll (1990), the benchmark Chapter II measures itself against:</p><div class="tex-block">\hat f_X(x)=\frac{1}{2\pi}\int e^{-itx}\frac{\hat\psi_Y(t)}{\psi_Z(t)}\,dt</div><p>In practice a kernel factor <span class="tex">\psi_K(\lambda t)</span> is inserted to keep the integral finite. Nothing is wrong with the algebra. Everything is wrong with the denominator.</p>`
	},
	{
		anchor: '[data-tour="fourier-mag"]',
		side: 'right',
		title: 'Why it explodes',
		before: () => (controls.fourierMode = 'observe'),
		html: String.raw`<p>Log magnitudes over a fixed <span class="tex">t</span>-range. The observed transform sinks; the dashed error transform sinks faster. Now look at the dotted horizontal line. The empirical transform <span class="tex">\hat\psi_Y(t)=\frac1n\sum_j e^{itY_j}</span> is an average of unit-modulus terms, so it never decays past its own sampling noise, of order <span class="tex">n^{-1/2}</span>. Meanwhile <span class="tex">\psi_Z(t)\to 0</span>.</p><p>Dividing a floor that will not fall by a divisor that will is the whole difficulty. The <em>true</em> ratio <span class="tex">\psi_X\psi_Z/\psi_Z</span> is perfectly well behaved — it is just <span class="tex">\psi_X</span>. It is the empirical ratio that detonates.</p>`
	},
	{
		anchor: '[data-tour="fourier-mode"]',
		side: 'bottom',
		title: 'Divide, and watch',
		before: () => (controls.fourierMode = 'divide'),
		html: String.raw`<p>The panel is now on <strong>divide</strong>. The quotient <span class="tex">|\hat\psi_Y/\psi_Z|</span> descends, turns, and climbs — and the turning point is marked for you. Past it the estimator is amplifying sampling noise, not recovering signal.</p><p>This reframes what a bandwidth is for. It is not smoothing in the ordinary sense; it is <em>censoring</em>. With the Delaigle–Gijbels kernel used here, whose transform <span class="tex">\psi_K(t)=(1-t^2)^3</span> is supported on <span class="tex">[-1,1]</span>, the integration range is exactly <span class="tex">|t|\le 1/h</span>. Choosing <span class="tex">h</span> is choosing how much of the Fourier axis you dare to look at.</p>`
	},
	{
		anchor: '[data-tour="controls"]',
		side: 'bottom',
		title: 'Supersmooth against ordinary smooth',
		html: String.raw`<p>Now switch the error law to <strong>laplace</strong> and watch the turning point slide right. The two laws decay at incomparable speeds:</p><div class="tex-block">\text{normal:}\ \ \psi_Z(t)\sim e^{-\sigma^2t^2/2} \qquad \text{Laplace:}\ \ \psi_Z(t)\sim (1+b^2t^2)^{-1}</div><p>The first is <em>supersmooth</em>, the second <em>ordinary smooth</em>. Carroll &amp; Hall (1988) turned that into rates: for a target with <span class="tex">k</span> bounded derivatives, no estimator whatsoever can beat <span class="tex">(\log n)^{-k/2}</span> under normal error, while Laplace error permits <span class="tex">n^{-k/(2k+5)}</span>. Logarithmic against polynomial. This is why every Laplace column of the paper's tables beats its normal twin.</p>`
	},
	{
		anchor: '[data-tour="fourier-phase"]',
		side: 'left',
		title: 'The half nobody plots',
		html: String.raw`<p>The same curve seen down the <span class="tex">t</span>-axis: real part across, imaginary part up. Every characteristic function starts at <span class="tex">\psi(0)=1</span> — the marked point on the unit circle — and spirals inward as it decays. The radius is logarithmic over three decades, because on a linear radius the spiral collapses into a dot within two turns. The transform really does die that fast.</p><p><strong>Drag it.</strong> The third axis is <span class="tex">t</span>, and the spiral is really a helix; the camera is orthographic, so the radius you see is <span class="tex">|\psi|</span> and nothing else. The winding is the phase, and phase is where location and skewness live — a magnitude plot alone cannot tell <span class="tex">\chi^2(3)</span> from its mirror image.</p>`
	},
	{
		anchor: '[data-tour="fourier-mode"]',
		side: 'bottom',
		title: 'The move: stop dividing',
		before: () => (controls.fourierMode = 'fit'),
		html: String.raw`<p>Now the panel is on <strong>fit</strong>. The dashed curve is not a quotient — nothing has been divided. It is a candidate density for <span class="tex">X</span> pushed <em>forward</em> through the known error law, landing on top of the observed transform.</p><p>That is Litton's whole reorientation, and §2.1 states it plainly: obtain a kernel estimate <span class="tex">\hat f_Y</span> of the observed data, propose a candidate <span class="tex">\tilde f_X</span>, form the induced <span class="tex">\tilde f_Y = \tilde f_X * f_Z</span>, and keep the candidate whose induced density sits closest to <span class="tex">\hat f_Y</span>. The ill-posedness has not vanished. It is about to be confined.</p>`
	},
	{
		anchor: '#sample',
		side: 'top',
		title: 'A finite list of weights',
		html: String.raw`<p>The candidate is a normal mixture: <span class="tex">L</span> components at equally spaced means <span class="tex">\mu_1,\dots,\mu_L</span> sharing one scale <span class="tex">\sigma</span>,</p><div class="tex-block">f_X(x)=\sum_{j=1}^{L} p_j\,\phi_\sigma(x-\mu_j)</div><p>Push it through the error law and the induced transform is available in closed form — the paper's Eq. (2.6):</p><div class="tex-block">\tilde\psi_Y(t)=\psi_Z(t)\sum_{j} p_j e^{it\mu_j}e^{-\sigma^2t^2/2}</div><p>Only the weights <span class="tex">p</span> are free. The means come from a placement rule, <span class="tex">\sigma</span> from cross-validation. So the model is <em>linear</em> in its unknowns.</p>`
	},
	{
		anchor: '[data-tour="sample-plot"]',
		side: 'right',
		title: 'The criterion, and why it is easy',
		html: String.raw`<p>Compare the two densities in <span class="tex">L^2</span>, <span class="tex">\int|\hat f_Y - \tilde f_Y|^2 dy</span>, and Parseval moves the whole thing to Fourier space:</p><div class="tex-block">D^2=\frac{1}{2\pi}\int\left|\hat\psi_Y(t)-\tilde\psi_Y(t)\right|^2 dt</div><p>Replace the integral by a Riemann sum on <span class="tex">m</span> frequencies and it becomes <span class="tex">\Delta t\,|y-Hp|^2</span> with <span class="tex">H_{ij}=\psi_j(t_i)\psi_Z(t_i)</span> — a convex quadratic program in <span class="tex">p</span> over the simplex <span class="tex">\{p: p_j\ge 0,\ \sum_j p_j = 1\}</span>. Convex, tiny, no local minima. The truncation point is Eq. (2.9), chosen by a Cauchy–Schwarz bound so the discarded tail contributes under 0.001.</p>`
	},
	{
		anchor: '[data-tour="sample-plot"]',
		side: 'top',
		title: 'The comb is the estimate',
		html: String.raw`<p>Under the axis, one bar per mixture component, height proportional to <span class="tex">\hat p_j</span>. That comb <em>is</em> the estimator — not a curve that happens to be smooth, but a finite list of weights. Components placed too far out receive exactly zero, so the program chooses its own support; §2.2.5 notes there is no cost to being generous with the interval, which is why Eq. (2.10) sets it conservatively from the smallest and largest observations shifted by error quantiles.</p><p>Notice what the constraints buy. <span class="tex">p_j\ge 0</span> and <span class="tex">\sum_j p_j = 1</span> make the estimate a probability density by construction. It cannot go negative. It cannot ripple.</p>`
	},
	{
		anchor: '[data-tour="selection"]',
		side: 'left',
		title: 'Choosing the scale',
		html: String.raw`<p>Top curve: cross-validated log-likelihood against <span class="tex">\sigma</span>, with <span class="tex">L</span> pinned at a deliberately excessive 20. §2.2.4's recipe is exactly that — fix <span class="tex">L</span> almost certainly too large, fold the data, fit <span class="tex">p</span> on the training part, score the induced <span class="tex">\tilde f_Y</span> on the held-out part, and take the maximiser.</p><p>The curve climbs steeply, then flattens. The climb is doing real work: §2.2.4 warns that the ruinous estimates live at small <span class="tex">\sigma</span>, where densities utterly unlike <span class="tex">f_X</span> still convolve to something very close to <span class="tex">f_Y</span>. The plateau is that near-identifiability made visible — over that stretch the data genuinely cannot tell the scales apart.</p>`
	},
	{
		anchor: '[data-tour="selection"]',
		side: 'left',
		title: 'Choosing the number of components',
		html: String.raw`<p>Bottom curve: the metric against <span class="tex">L</span> — the paper's Figure 1. It falls sharply, then levels off, and §2.2.5 takes the knee. Once <span class="tex">L^*</span> components suffice, further ones are redundant rather than harmful: the quadratic program simply assigns them zero weight.</p><p>That inverts ordinary nonparametric intuition, where more parameters means a rougher fit. Here <span class="tex">\sigma</span> controls smoothness and <span class="tex">L</span> controls only expressiveness, so overshooting is safe while undershooting is ruinous. Litton reports five to eight components sufficing across all four targets; this page lands in the same range.</p>`
	},
	{
		anchor: '[data-tour="sample-ise"]',
		side: 'left',
		title: 'The score',
		html: String.raw`<p>Every number in every table of the dissertation is integrated squared error against the known truth,</p><div class="tex-block">\mathrm{ISE}(\hat f_X, f_X)=\int(\hat f_X(x)-f_X(x))^2 dx</div><p>reported as a median with an interquartile range over replications — never a mean, because the tail of the ISE distribution is heavy and real.</p><p>Turn on <strong>kernel, oracle bandwidth</strong> in the figure's legend. That dashed curve uses the bandwidth minimising true ISE for this exact sample: an upper bound on what the kernel family could achieve if it were told the answer. It still ripples in the tails. The comparison is not being rigged.</p>`
	},
	{
		anchor: '#ensemble',
		side: 'top',
		title: 'One sample proves nothing',
		html: String.raw`<p>Litton runs 100 replications per cell. Press <strong>run</strong> and this page runs its own, each replication cross-validating its own <span class="tex">\sigma</span> and sweeping its own <span class="tex">L</span> — roughly ten thousand simplex-constrained least-squares problems per cell, batched onto the GPU.</p><p>What is drawn is the pointwise median and interquartile range of the estimated curves, which is exactly how Figures 3–10 of the dissertation are drawn: first quartile, median, third quartile, evaluated at each <span class="tex">x</span>.</p>`
	},
	{
		anchor: '[data-tour="ensemble-fans"]',
		side: 'top',
		title: 'The shape of the difference',
		html: String.raw`<p>Same vertical scale, same replications, two estimators. The kernel band is wider and it dips below zero in the tails — inverting a truncated transform rings, and a ringing estimate is not a density. The mixture band cannot do this, because it is a convex combination of normals.</p><p>This is the qualitative claim behind the numbers, and it survives contact with real data: applying the method to 2,888 NHANES observations of log daily saturated fat, §2.4 reports estimates free of the wiggly tails typical of methods built on a ratio of two characteristic functions.</p>`
	},
	{
		anchor: '[data-tour="table-repro"]',
		side: 'top',
		title: 'Tables 1 through 4, live',
		html: String.raw`<p>Sixteen cells, each a full replication study, with the printed median and interquartile range under every live one. Run it and read the verdict straight off the page.</p><p>The paper's own summary is measured: minimum distance is <em>comparable</em> to the deconvoluting kernel estimator — slightly better on <span class="tex">N(0,1)</span>, level on the <span class="tex">\chi^2</span> and the gamma mixture, and substantially better on the bimodal normal mixture, where the lower median is paid for with an interquartile range roughly twice as wide. Then switch the error law to Laplace and rerun: every cell improves, for the reason Act I showed.</p>`
	},
	{
		anchor: '#effects',
		side: 'top',
		title: 'Now take away the error law',
		html: String.raw`<p>Chapter III changes the problem. The data are <span class="tex">p</span> groups of <span class="tex">n</span> replicates,</p><div class="tex-block">X_{ij}=\alpha_i+\gamma Z_{ij},\qquad i=1,\dots,p,\ \ j=1,\dots,n</div><p>with <span class="tex">f_\alpha</span> and <span class="tex">f_Z</span> <em>both</em> unknown, and <span class="tex">f_Z</span> now the target. The regime that matters is many groups with very few replicates each — microarray experiments, where <span class="tex">p</span> runs to thousands while <span class="tex">n</span> stays tiny. With <span class="tex">n</span> fixed, the ordinary within-group residuals are not distributed as <span class="tex">Z</span>, so they do not consistently estimate <span class="tex">f_Z</span> however large <span class="tex">p</span> grows.</p>`
	},
	{
		anchor: '[data-tour="residual-strip"]',
		side: 'top',
		title: 'Differencing kills the offset and mangles the evidence',
		html: String.raw`<p>The leave-one-out residual <span class="tex">\varepsilon_{ij0}=X_{ij}-\bar X_{i(j)}=Z_{ij}-\bar Z_{i(j)}</span> is free of <span class="tex">\alpha_i</span> by construction, so it identifies <span class="tex">f_Z</span> alone — Hart &amp; Cañette (2009) prove identifiability for <span class="tex">n\ge 3</span>. But it is not distributed as <span class="tex">Z</span>. Its transform is</p><div class="tex-block">\psi_{\varepsilon_0}(t)=\psi_Z(t)\,\psi_Z^{\,n-1}\!\left(-t/(n-1)\right)</div><p>These six panels are Figure 12: a normal, a Laplace and a uniform error law, all of variance one, pushed through that map. At <span class="tex">n=3</span> they are one line — the figure under each panel is the <span class="tex">L^1</span> gap between the outer two. Identifiable in principle, nearly invisible in practice.</p>`
	},
	{
		anchor: '[data-tour="lre-plot"]',
		side: 'right',
		title: 'Hall and Yao, and what inversion costs',
		html: String.raw`<p>The competitor here is Hall &amp; Yao's (2003) explicit characteristic function inversion. Kotlarski's identity writes both unknown transforms in closed form from the joint law of a pair of replicates; you then invert a truncated <span class="tex">\hat\psi_Z</span>. Exact, explicit, assumption-light — and it places a ratio of two <em>estimated</em> transforms inside an integral of a ratio.</p><p>Press <strong>run</strong>. Estimates arrive one replication at a time. The shaded region below zero is where a density estimate has no business being, and the caption reports what fraction of the grid Hall &amp; Yao spends there. §3.4.1's own verdict is that the estimates can oscillate substantially and in some cases go negative.</p>`
	},
	{
		anchor: '[data-tour="lre-plot"]',
		side: 'bottom',
		title: 'The comparison the abstract turns on',
		html: String.raw`<p>Litton's conclusion is deliberately asymmetric. Against the deconvoluting kernel estimator the method is <em>comparable</em>; against explicit characteristic function inversion it <em>wins</em>, on all four error densities at every group count (Tables 5 and 6).</p><p>Try the hard cases. Set the error density to <strong>exp</strong> and rerun: both methods struggle, because a jump discontinuity cannot be assembled from smooth pieces. Then try <strong>bimodal</strong>, where inversion is at its worst — §3.4.1 judges the method too crude when the target may be discontinuous or multimodal, and useful mainly for smooth unimodal shapes.</p>`
	},
	{
		anchor: '#image',
		side: 'top',
		title: 'The same argument, in a picture',
		html: String.raw`<p>An image on a grid is a density — non-negative, summing to one — and a known blur is a known error law, so Chapter II lifts to two dimensions with nothing changed but the number of axes. The subject is the Cramér–Rao lower bound, typeset and rasterised onto the page's own background; its fine rules are exactly the high frequencies a convolution destroys first.</p><p>Read the strips left to right. Damping the division — a Wiener filter, which is what a bandwidth is — brings the equation back and outlines every stroke in <em>negative light</em>; red marks values below zero, which no photograph has. Minimum distance minimises <span class="tex">\|Kp-y\|^2</span> over <span class="tex">\{p \ge 0,\ \sum p = 1\}</span> and cannot produce it at all. The undamped division, Act I's mistake made literal, is in the table only: at a hundred thousand times everyone else's error its picture is a rectangle of noise.</p>`
	},
	{
		anchor: '#colophon',
		side: 'top',
		title: 'What the paper leaves open',
		html: String.raw`<p>Litton specifies the estimator completely and the search only partly, so any reproduction must decide things for itself: the bandwidth for <span class="tex">\hat f_Y</span>, the <span class="tex">\sigma</span> grid, the exact elbow rule, the competitors' tuning. All six such choices are listed here.</p><p>Two limitations belong on the record. Consistency, in Appendix A, is an existence argument — a ratchet in which <span class="tex">n\to\infty</span>, <span class="tex">L\to\infty</span> and <span class="tex">\sigma\to 0</span> together, with the component spacing shrinking and the support expanding — and it yields no rates, because <span class="tex">\hat p</span> comes from an optimiser rather than a formula. And whether the bivariate residual <span class="tex">(\varepsilon_1,\varepsilon_2)</span> ever beats the univariate one is left explicitly open.</p>`
	},
	{
		anchor: 'center',
		title: 'What you now know',
		html: String.raw`<p>Deconvolution is hard because <span class="tex">\psi_Y(t)=\psi_X(t)\psi_Z(t)</span> invites a division, and the divisor goes to zero while the numerator's sampling error, of order <span class="tex">n^{-1/2}</span>, does not. Litton's answer is never to form that quotient: approximate <span class="tex">f_X(x)=\sum_{j=1}^{L} p_j\,\phi_\sigma(x-\mu_j)</span>, push it forward through the known error law, and minimise <span class="tex">D^2</span> — a convex quadratic program over the simplex, whose constraints alone guarantee the answer is a density.</p><p>Tune <span class="tex">\sigma</span> by cross-validation, <span class="tex">L</span> by an elbow, and score everything by median ISE. It ties the kernel estimator where the kernel estimator is strong, and beats characteristic function inversion where inversion rings.</p>`
	}
];
