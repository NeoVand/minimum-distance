<script lang="ts">
	/* The heading of an act: a glyph, an eyebrow, a title, and the lead.
	 *
	 * Three alignment facts it exists to get right, all of which the ad-hoc
	 * version got wrong:
	 *
	 *   the glyph   centres on the *title* alone, not on the eyebrow-plus-title
	 *               block. Centred on the block it floated six pixels high and
	 *               its foot sat nine pixels above the title's, which reads as a
	 *               mistake even when you cannot say why.
	 *   the eyebrow clears the title. It was sitting on it with a measured zero
	 *               pixels between them.
	 *   the lead    starts on the same vertical line as the text in the right
	 *               hand panel below it. It used to be pushed to the right by
	 *               `justify-between`, landing 47px inboard of that line — an
	 *               indent that belonged to nothing.
	 */

	import { HugeiconsIcon } from '@hugeicons/svelte';
	import type { Snippet } from 'svelte';
	import type { Icon } from '$lib/icons';

	let {
		icon,
		color,
		n,
		label,
		title,
		lead
	}: {
		icon: Icon;
		color: string;
		n: string;
		label: string;
		title: string;
		lead: Snippet;
	} = $props();
</script>

<div class="mb-3 grid gap-3 lg:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
	<div class="head">
		<p class="t-label eyebrow">{n} · {label}</p>
		<span class="glyph"><HugeiconsIcon {icon} size={36} strokeWidth={1.35} {color} /></span>
		<h2 class="t-display title">{title}</h2>
	</div>
	<p class="t-lead lead">{@render lead()}</p>
</div>

<style>
	.head {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		column-gap: 0.8rem;
		align-content: start;
	}
	.eyebrow {
		grid-area: 1 / 2;
		margin-block-end: 0.45rem;
	}
	/* Row 2 is the title's row, and the glyph is centred in it. */
	.glyph {
		grid-area: 2 / 1;
		align-self: center;
		display: block;
	}
	.title {
		grid-area: 2 / 2;
	}
	/* Sits on the same left edge as the panel text below, which means matching
	   the panel body's own inset, not just the grid column. */
	.lead {
		align-self: end;
		padding-inline: 0.85rem;
	}
</style>
