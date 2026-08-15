<script lang="ts" generics="T extends string | number">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import type { Icon } from '$lib/icons';

	let {
		value = $bindable(),
		options,
		onSelect
	}: {
		value: T;
		options: { value: T; label: string; title?: string; icon?: Icon }[];
		onSelect?: (v: T) => void;
	} = $props();
</script>

<div class="seg" role="group">
	{#each options as o (o.value)}
		<button
			type="button"
			aria-pressed={value === o.value}
			title={o.title}
			onclick={() => {
				value = o.value;
				onSelect?.(o.value);
			}}
		>
			{#if o.icon}
				<HugeiconsIcon icon={o.icon} size={13} strokeWidth={1.9} />
			{/if}
			{o.label}
		</button>
	{/each}
</div>
