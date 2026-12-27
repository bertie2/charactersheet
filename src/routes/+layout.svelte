<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { onMount } from 'svelte';
	import { isMobileViewport, viewport } from '#lib/utils.ts';

	onMount(() => {
		const updateViewport = () => {
			viewport.set({
				width: window.innerWidth,
				height: window.innerHeight,
				isMobile: isMobileViewport(window.innerWidth, window.innerHeight)
			});
		};

		updateViewport(); // Check on mount

		window.addEventListener('resize', updateViewport); // Listen for window resize
		// Entering/leaving fullscreen can change the viewport without a resize event.
		document.addEventListener('fullscreenchange', updateViewport);

		return () => {
			window.removeEventListener('resize', updateViewport); // Clean up the event listener on unmount
			document.removeEventListener('fullscreenchange', updateViewport);
		};
	});

	let { children } = $props();
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>
<div class="app-shell min-h-dvh text-parchment-100">
	<!-- ambient candlelight and vignette over the oak desk -->
	<div class="app-glow" aria-hidden="true"></div>
	{@render children()}
</div>
