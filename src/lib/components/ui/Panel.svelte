<script lang="ts">
	/* The only container on the page.
	   An icon, a title, optional trailing controls, a body. Every panel is the
	   same object, so the eye stops re-learning the layout at every act. */
	import type { Snippet } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import type { Icon } from '$lib/icons';

	let {
		icon,
		title,
		note,
		accent = 'var(--ink-3)',
		tools,
		children,
		bodyClass = '',
		flush = false
	}: {
		icon?: Icon;
		title?: string;
		note?: string;
		accent?: string;
		tools?: Snippet;
		children: Snippet;
		bodyClass?: string;
		flush?: boolean;
	} = $props();
</script>

<section class="panel">
	{#if title || tools}
		<header class="panel-head">
			{#if icon}
				<HugeiconsIcon {icon} size={18} strokeWidth={1.6} color={accent} class="shrink-0" />
			{/if}
			{#if title}
				<h3 class="t-label" style="color:{accent};letter-spacing:0.11em">{title}</h3>
			{/if}
			{#if note}
				<span class="cite truncate">{note}</span>
			{/if}
			{#if tools}
				<!-- Wraps, and may wrap inside itself. Act IV carries two segmented
				     controls and a run button here; on a phone that is wider than the
				     panel, and a tools row that cannot wrap is a tools row that hangs
				     off the side of the page. -->
				<div class="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
					{@render tools()}
				</div>
			{/if}
		</header>
	{/if}
	<div class="panel-body {bodyClass}" style={flush ? 'padding:0' : undefined}>
		{@render children()}
	</div>
</section>
