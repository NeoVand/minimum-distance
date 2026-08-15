<script lang="ts">
	/* The key and the switch, in one control.
	 *
	 * These used to be a plain segmented control reading "min. distance / kernel
	 * / oracle", which told you the names of three curves and nothing about which
	 * curve was which — the only way to find out was to switch one off and watch
	 * what disappeared. Each entry now carries a sample of the actual stroke, at
	 * the actual colour, dash and weight the figure draws, so the control reads
	 * as the legend it always should have been. Entries without a toggle are
	 * legend only.
	 */

	export interface Entry {
		label: string;
		color: string;
		/** Matches the figure's own stroke. */
		width?: number;
		dash?: string;
		/** Omit for a fixed legend entry; supply for one that can be switched off. */
		on?: boolean;
		toggle?: () => void;
		title?: string;
	}

	let { entries }: { entries: Entry[] } = $props();
</script>

<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
	{#each entries as e (e.label)}
		{@const dim = e.on === false}
		{#if e.toggle}
			<button
				class="key-item"
				aria-pressed={e.on}
				title={e.title ?? (e.on ? `hide ${e.label}` : `show ${e.label}`)}
				onclick={e.toggle}
			>
				<svg width="20" height="8" aria-hidden="true" class="shrink-0">
					<line
						x1="1"
						y1="4"
						x2="19"
						y2="4"
						stroke={e.color}
						stroke-width={e.width ?? 2}
						stroke-dasharray={e.dash}
						stroke-linecap="round"
						opacity={dim ? 0.45 : 1}
					/>
				</svg>
				<span style="color:{dim ? 'var(--ink-4)' : e.color}">{e.label}</span>
			</button>
		{:else}
			<span class="key-item" aria-hidden="true">
				<svg width="20" height="8" aria-hidden="true" class="shrink-0">
					<line
						x1="1"
						y1="4"
						x2="19"
						y2="4"
						stroke={e.color}
						stroke-width={e.width ?? 2}
						stroke-dasharray={e.dash}
						stroke-linecap="round"
					/>
				</svg>
				<span style="color:{e.color}">{e.label}</span>
			</span>
		{/if}
	{/each}
</div>

<style>
	.key-item {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-family: var(--font-sans);
		font-size: 0.6875rem;
		font-weight: 550;
		background: none;
		border: none;
		padding: 0;
		white-space: nowrap;
	}
	button.key-item {
		cursor: pointer;
	}
	/* Off is dim, not struck through. A line drawn through a legend entry reads
	   as "this is wrong" rather than "this is hidden", and the swatch already
	   says everything by going faint. */
	button.key-item[aria-pressed='false'] {
		opacity: 0.55;
	}
	button.key-item:hover {
		opacity: 1;
	}
</style>
