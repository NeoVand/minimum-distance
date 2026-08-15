<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ICON } from '$lib/icons';
	import { nav, ACTS } from '$lib/state.svelte';
	import { startTour } from '$lib/tour';

	/* One glyph per act, in the colour that act uses in its figures. */
	const NAV = [
		{ icon: ICON.smear, color: 'var(--obs)' },
		{ icon: ICON.divide, color: 'var(--bad)' },
		{ icon: ICON.mixture, color: 'var(--md)' },
		{ icon: ICON.replicate, color: 'var(--md)' },
		{ icon: ICON.groups, color: 'var(--hy)' },
		{ icon: ICON.picture, color: 'var(--truth)' }
	] as const;
</script>

<header
	class="sticky top-0 z-50 border-b border-[var(--hairline)]"
	style="background:var(--frost);backdrop-filter:var(--frost-blur);-webkit-backdrop-filter:var(--frost-blur)"
>
	<div class="shell flex items-center gap-4" style="height:var(--head-h)">
		<!-- A prism, not a division sign: light in, its components out. Dividing is
		     the thing this method refuses to do. -->
		<a href="#top" class="flex shrink-0 items-center gap-2 no-underline">
			<span class="mark"><HugeiconsIcon icon={ICON.mark} size={21} strokeWidth={1.7} /></span>
			<!-- Below 640 the wordmark goes and the prism stands in for it. The act
			     nav is the page's table of contents and earns the room more than the
			     title does on a phone, where the title is also the browser tab. -->
			<span class="hidden text-[13px] font-semibold tracking-tight text-[var(--ink)] sm:inline"
				>Minimum Distance</span
			>
			<span class="cite hidden lg:inline">Litton 2009</span>
		</a>

		<nav class="ms-auto flex items-center gap-0.5">
			{#each ACTS as a, i (a.id)}
				<a
					href="#{a.id}"
					title="{a.n} — {a.label}"
					aria-current={nav.act === i ? 'true' : undefined}
					class="flex items-center gap-1.5 rounded-[var(--r1)] px-2 py-1.5 no-underline transition-colors"
					style="color:{nav.act === i ? NAV[i].color : 'var(--ink-4)'};background:{nav.act === i
						? 'var(--surface-2)'
						: 'transparent'}"
				>
					<HugeiconsIcon icon={NAV[i].icon} size={18} strokeWidth={1.7} />
					<span
						class="hidden text-[11px] font-medium xl:inline"
						style="color:{nav.act === i ? 'var(--ink)' : 'inherit'}">{a.label}</span
					>
				</a>
			{/each}
		</nav>

		<!-- This slot used to hold a badge reading "webgpu", which answered a
		     question nobody had. The device is now a row in the colophon, and the
		     slot holds the one control a first-time reader actually needs. -->
		<button
			class="btn ms-2 shrink-0"
			onclick={() => startTour()}
			data-tour="guide-button"
			title="A guided reading of the dissertation, against the running app"
		>
			<HugeiconsIcon icon={ICON.guide} size={15} strokeWidth={1.8} color="var(--md)" />
			<span class="hidden sm:inline">guide</span>
		</button>
	</div>
</header>

<style>
	.mark {
		display: block;
		color: var(--md);
		filter: drop-shadow(0 0 9px color-mix(in srgb, var(--md) 55%, transparent));
	}
</style>
