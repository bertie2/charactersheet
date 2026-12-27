<script lang="ts">
	import { ChevronLeft, ChevronRight, Minus, Plus, QrCode, X } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import {
		clampModulePx,
		DEFAULT_MODULE_PX,
		defaultModulePx,
		maxModulePxForDisplay,
		MIN_CHUNK_CHARS,
		MIN_MODULE_PX,
		renderQrToCanvas,
		resolveChunkChars,
		sheetToQrChunks
	} from '#lib/qrCode.ts';
	import type { CharacterSheet } from '#lib/types.ts';
	import type { Writable } from 'svelte/store';

	let {
		characterSheet,
		onClose
	}: { characterSheet: Writable<CharacterSheet>; onClose: () => void } = $props();

	/** Frame padding (`p-3`) on each side, excluded from the usable QR width. */
	const FRAME_PADDING = 12;
	/** Widest the code is allowed to get, matching the dialog's `lg` layout width. */
	const MAX_DISPLAY_CSS = 640;

	let chunks = $state<string[]>([]);
	let current = $state(0);
	let canvasEl = $state<HTMLCanvasElement | undefined>(undefined);
	let frameEl = $state<HTMLDivElement | undefined>(undefined);
	let renderError = $state<string | null>(null);
	/** True while a bitmap render is in flight, so the overlay covers stale pixels. */
	let rendering = $state(false);
	/** Whether a bitmap has rendered successfully at least once. */
	let ready = $state(false);
	/** Scale the bitmap was last rendered at. */
	let renderedModulePx = $state(0);

	/** CSS pixels available for the code inside its frame. */
	let availableCss = $state(280);
	/** Device pixel ratio, tracked so the bitmap maps 1:1 to physical pixels. */
	let dpr = $state(1);
	/** Zoom: whole device pixels per QR module. */
	let modulePx = $state(DEFAULT_MODULE_PX);

	const availablePx = $derived(Math.max(64, Math.round(availableCss * dpr)));
	const maxModulePx = $derived(maxModulePxForDisplay(availablePx));
	const minModulePx = $derived(Math.min(MIN_MODULE_PX, maxModulePx));
	const canZoomIn = $derived(modulePx < maxModulePx);
	const canZoomOut = $derived(modulePx > minModulePx);

	/** Dots shown at once; the strip windows around `current` so it never overflows. */
	const MAX_DOTS = 9;
	const dotIndexes = $derived.by(() => {
		const count = Math.min(chunks.length, MAX_DOTS);
		const start = Math.max(0, Math.min(current - Math.floor(count / 2), chunks.length - count));
		return Array.from({ length: count }, (_, i) => start + i);
	});

	let buildToken = 0;
	let renderToken = 0;

	function measure(): void {
		const frame = frameEl;
		const modal = frame?.parentElement;
		if (!frame || !modal) return;
		// Available width inside the frame, and the height left in the dialog after
		// its header, counters, controls and footer (so the whole code stays on screen).
		const width = frame.getBoundingClientRect().width - FRAME_PADDING * 2;
		const maxModalHeight =
			parseFloat(getComputedStyle(modal).maxHeight) || window.innerHeight * 0.9;
		const chrome = modal.scrollHeight - frame.offsetHeight;
		const height = maxModalHeight - chrome - FRAME_PADDING * 2;
		const usable = Math.min(MAX_DISPLAY_CSS, width, height);
		availableCss = Math.max(96, Math.floor(usable));
	}

	$effect(() => {
		// Re-measure once the controls below the code appear (they change the height budget).
		if (ready) measure();
	});

	onMount(() => {
		dpr = window.devicePixelRatio || 1;
		measure();
		modulePx = defaultModulePx(Math.round(availableCss * dpr));

		const ro = new ResizeObserver(measure);
		if (frameEl) ro.observe(frameEl);
		window.addEventListener('resize', measure);

		// A monitor/zoom change can alter the pixel ratio without resizing the
		// frame, so re-register a one-shot matchMedia watcher each time it flips.
		let resolution = window.matchMedia(`(resolution: ${dpr}dppx)`);
		const onResolutionChange = () => {
			dpr = window.devicePixelRatio || 1;
			measure();
			resolution.removeEventListener('change', onResolutionChange);
			resolution = window.matchMedia(`(resolution: ${dpr}dppx)`);
			resolution.addEventListener('change', onResolutionChange);
		};
		resolution.addEventListener('change', onResolutionChange);

		return () => {
			ro.disconnect();
			window.removeEventListener('resize', measure);
			resolution.removeEventListener('change', onResolutionChange);
		};
	});

	$effect(() => {
		// Keep the zoom level inside what the display can show.
		const clamped = clampModulePx(modulePx, availablePx);
		if (clamped !== modulePx) modulePx = clamped;
	});

	let previousSheet: CharacterSheet | undefined;

	$effect(() => {
		const sheet = $characterSheet;
		const displayPx = availablePx;
		const scale = modulePx;
		const keepIndex = previousSheet === sheet;
		previousSheet = sheet;
		void rebuildChunks(sheet, displayPx, scale, keepIndex);
	});

	async function rebuildChunks(
		sheet: CharacterSheet,
		displayPx: number,
		modulePx: number,
		keepIndex: boolean
	): Promise<void> {
		const token = ++buildToken;
		let next: string[];
		try {
			const chars = await resolveChunkChars(displayPx, modulePx);
			// Defensive floor: the zoom bound already guarantees a usable budget, so
			// never let a degenerate size fall back to one-character chunks.
			next = sheetToQrChunks(sheet, Math.max(MIN_CHUNK_CHARS, chars));
		} catch {
			// Fall back to the default chunk size if the QR library fails to load.
			next = sheetToQrChunks(sheet);
		}
		if (token !== buildToken) return;
		chunks = next;
		current = keepIndex ? Math.min(current, next.length - 1) : 0;
	}

	$effect(() => {
		const c = canvasEl;
		const text = chunks[current];
		const scale = modulePx;
		const ratio = dpr;
		if (!c || !text) return;
		const token = ++renderToken;
		renderError = null;
		rendering = true;
		renderQrToCanvas(text, c, scale, ratio)
			.then(() => {
				if (token !== renderToken) return;
				rendering = false;
				renderedModulePx = scale;
				ready = true;
			})
			.catch(() => {
				if (token !== renderToken) return;
				rendering = false;
				renderError = 'Failed to render the QR code.';
			});
	});

	function zoomBy(delta: number): void {
		modulePx = clampModulePx(modulePx + delta, availablePx);
	}
</script>

<div
	class="fixed inset-0 z-50 flex items-center justify-center p-4"
	role="dialog"
	aria-modal="true"
	tabindex="-1"
>
	<button
		type="button"
		tabindex="-1"
		aria-hidden="true"
		class="absolute inset-0 cursor-default border-0 bg-black/75 p-0 backdrop-blur-sm"
		onclick={onClose}
	></button>
	<div
		class="parchment relative max-h-[90dvh] w-full max-w-md [scrollbar-gutter:stable] overflow-y-auto rounded-sm p-5 shadow-[0_0_0_3px_#43290f,0_0_0_4px_rgba(216,174,82,0.22),0_30px_60px_-20px_rgba(0,0,0,0.95)] sm:max-w-xl lg:max-w-3xl"
	>
		<div class="mb-4 flex items-center justify-between">
			<h2 class="flex items-center gap-2 font-display text-lg font-semibold text-ink-900">
				<QrCode class="h-5 w-5 text-brass-600" />
				Export as QR codes
			</h2>
			<button
				onclick={onClose}
				title="Close"
				aria-label="Close"
				class="rounded-sm p-1.5 text-ink-500 transition hover:bg-ink-700/10 hover:text-ink-900"
			>
				<X class="h-5 w-5" />
			</button>
		</div>

		<div
			bind:this={frameEl}
			class="relative flex items-center justify-center rounded-sm bg-white p-3 shadow-[0_0_0_1px_rgba(90,56,20,0.35),inset_0_0_12px_rgba(90,56,20,0.12)]"
		>
			<canvas
				bind:this={canvasEl}
				data-module-px={renderedModulePx}
				class="block"
				style="aspect-ratio: 1 / 1;"
			></canvas>
			{#if chunks.length === 0 || !ready || rendering}
				<div
					class="absolute inset-0 z-10 flex items-center justify-center rounded-sm bg-white text-sm text-ink-500"
				>
					Preparing QR codes…
				</div>
			{/if}
		</div>

		{#if chunks.length > 0 && ready}
			<p class="mt-3 text-center text-sm font-semibold tracking-wide text-ink-700 tabular-nums">
				QR {current + 1} of {chunks.length}
			</p>

			<div class="mt-4 flex items-center justify-center gap-4">
				<button
					onclick={() => (current = Math.max(0, current - 1))}
					disabled={current === 0}
					title="Previous QR code"
					aria-label="Previous QR code"
					class="btn-leather inline-flex h-9 w-9 items-center justify-center rounded-sm disabled:opacity-40"
				>
					<ChevronLeft class="h-5 w-5" />
				</button>

				{#if chunks.length > 1}
					<div class="flex items-center gap-1.5">
						{#each dotIndexes as index (index)}
							<span
								class="h-2 w-2 shrink-0 rounded-full transition {index === current
									? 'bg-brass-500'
									: 'bg-ink-700/25'}"
							></span>
						{/each}
					</div>
				{/if}

				<button
					onclick={() => (current = Math.min(chunks.length - 1, current + 1))}
					disabled={current === chunks.length - 1}
					title="Next QR code"
					aria-label="Next QR code"
					class="btn-leather inline-flex h-9 w-9 items-center justify-center rounded-sm disabled:opacity-40"
				>
					<ChevronRight class="h-5 w-5" />
				</button>
			</div>

			<div class="mt-3 flex items-center justify-center gap-3">
				<button
					onclick={() => zoomBy(-1)}
					disabled={!canZoomOut}
					title="Zoom out — smaller modules fit more data per code"
					aria-label="Zoom out"
					class="btn-leather inline-flex h-8 w-8 items-center justify-center rounded-sm disabled:opacity-40"
				>
					<Minus class="h-4 w-4" />
				</button>

				<span
					class="min-w-20 text-center text-xs font-semibold tracking-wide text-ink-700 tabular-nums"
				>
					Zoom {modulePx}×
				</span>

				<button
					onclick={() => zoomBy(1)}
					disabled={!canZoomIn}
					title="Zoom in — larger modules are easier to scan but need more codes"
					aria-label="Zoom in"
					class="btn-leather inline-flex h-8 w-8 items-center justify-center rounded-sm disabled:opacity-40"
				>
					<Plus class="h-4 w-4" />
				</button>
			</div>
		{/if}

		{#if renderError}
			<p class="mt-3 text-center text-xs font-semibold text-seal-600">{renderError}</p>
		{/if}

		<p class="mt-4 text-center text-xs leading-relaxed text-ink-500">
			On the receiving device, open the QR importer and scan each code in order to transfer this
			character without a server. If a code is hard to scan, zoom in — larger modules mean fewer
			bytes fit per code, so you will scan more of them.
		</p>
	</div>
</div>
