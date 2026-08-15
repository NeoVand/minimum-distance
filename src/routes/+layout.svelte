<script lang="ts">
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Minimum Distance — deconvolution without dividing</title>
	<meta
		name="description"
		content="An interactive reading of Litton (2009), Deconvolution in Random Effects Models via Normal Mixtures: minimum distance against the deconvoluting kernel estimator and Hall & Yao's characteristic function inversion, run live in your browser."
	/>
</svelte:head>

{@render children()}
