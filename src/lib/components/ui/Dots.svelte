<script lang="ts">
	/* The only animation on the page that is not a figure being drawn.
	   Three periods, staggered — it occupies a fixed box, so nothing around it
	   reflows while it runs. */
</script>

<span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>

<style>
	.dots {
		display: inline-block;
		inline-size: 1.1em;
		letter-spacing: 0.06em;
	}
	.dots i {
		font-style: normal;
		animation: dot 1.25s ease-in-out infinite;
		opacity: 0.2;
	}
	.dots i:nth-child(2) {
		animation-delay: 0.18s;
	}
	.dots i:nth-child(3) {
		animation-delay: 0.36s;
	}
	@keyframes dot {
		30% {
			opacity: 1;
		}
	}
</style>
