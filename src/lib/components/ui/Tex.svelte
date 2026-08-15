<script lang="ts">
	import katex from 'katex';
	import 'katex/dist/katex.min.css';

	let { tex, display = false }: { tex: string; display?: boolean } = $props();

	const html = $derived(
		katex.renderToString(tex, {
			displayMode: display,
			throwOnError: false,
			output: 'html',
			macros: {
				'\\psihat': '\\hat{\\psi}',
				'\\fhat': '\\hat{f}',
				'\\ftil': '\\tilde{f}',
				'\\psitil': '\\tilde{\\psi}'
			}
		})
	);
</script>

<!-- The only input is a TeX string written in this repository, rendered by
     KaTeX with throwOnError off. No user or network content reaches it. -->
{#if display}
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	<div class="katex-display-wrap">{@html html}</div>
{:else}
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	<span>{@html html}</span>
{/if}

<style>
	.katex-display-wrap {
		overflow-x: auto;
		overflow-y: hidden;
	}
</style>
