<script lang="ts">
	import { FileText, PencilLine, Printer, X } from '@lucide/svelte';
	import { tick } from 'svelte';
	import { printMode, type PrintMode } from './print';
	import type { CharacterSheet } from './types';
	import type { Writable } from 'svelte/store';

	let {
		characterSheet,
		onClose
	}: { characterSheet: Writable<CharacterSheet>; onClose: () => void } = $props();

	let mode = $state<PrintMode>('current');
	let printing = $state(false);

	async function print() {
		if (printing) return;
		printing = true;
		printMode.set(mode);
		// Let the print-only copy mount and lay out before the browser snapshots it.
		await tick();
		await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

		const cleanup = () => {
			printMode.set(null);
			printing = false;
			window.removeEventListener('afterprint', cleanup);
			onClose();
		};
		window.addEventListener('afterprint', cleanup);
		window.print();
		// Some browsers return from print() before firing afterprint; clean up anyway.
		setTimeout(cleanup, 1000);
	}
</script>

<div
	class="fixed inset-0 z-50 flex items-center justify-center p-4"
	role="dialog"
	aria-modal="true"
	aria-labelledby="print-dialog-title"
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
		class="parchment relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-sm p-5 shadow-[0_0_0_3px_#43290f,0_0_0_4px_rgba(216,174,82,0.22),0_30px_60px_-20px_rgba(0,0,0,0.95)]"
	>
		<div class="mb-4 flex items-center justify-between">
			<h2
				id="print-dialog-title"
				class="flex items-center gap-2 font-display text-lg font-semibold text-ink-900"
			>
				<Printer class="h-5 w-5 text-brass-600" />
				Print character sheet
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

		{#if $characterSheet.name?.trim()}
			<p class="mb-4 text-sm text-ink-600">
				<span class="font-semibold text-ink-800">{$characterSheet.name}</span>
			</p>
		{/if}

		<fieldset class="flex flex-col gap-2.5">
			<legend class="sr-only">Print version</legend>

			<label
				class="flex cursor-pointer items-start gap-3 rounded-sm border-2 p-3 transition {mode ===
				'current'
					? 'border-brass-500 bg-brass-200/40'
					: 'border-ink-400/30 hover:border-ink-400/60 hover:bg-white/40'}"
			>
				<input
					type="radio"
					name="print-mode"
					value="current"
					bind:group={mode}
					class="mt-0.5 h-4 w-4 accent-brass-600"
				/>
				<span class="min-w-0">
					<span class="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
						<FileText class="h-4 w-4 text-ink-500" />
						Current state
					</span>
					<span class="mt-1 block text-xs leading-relaxed text-ink-600">
						Prints everything exactly as it is now, including current hit points, expended spell
						slots and other tracked state.
					</span>
				</span>
			</label>

			<label
				class="flex cursor-pointer items-start gap-3 rounded-sm border-2 p-3 transition {mode ===
				'modifiable'
					? 'border-brass-500 bg-brass-200/40'
					: 'border-ink-400/30 hover:border-ink-400/60 hover:bg-white/40'}"
			>
				<input
					type="radio"
					name="print-mode"
					value="modifiable"
					bind:group={mode}
					class="mt-0.5 h-4 w-4 accent-brass-600"
				/>
				<span class="min-w-0">
					<span class="flex items-center gap-1.5 text-sm font-semibold text-ink-900">
						<PencilLine class="h-4 w-4 text-ink-500" />
						Modifiable version
					</span>
					<span class="mt-1 block text-xs leading-relaxed text-ink-600">
						Leaves out ephemeral state — current HP, temp HP, spent hit dice, heroic inspiration and
						expended spell slots — so you can pencil it in by hand.
					</span>
				</span>
			</label>
		</fieldset>

		<div class="mt-5 flex items-center justify-end gap-2">
			<button
				onclick={onClose}
				class="btn-leather inline-flex h-9 items-center rounded-md px-3 text-sm font-medium"
			>
				Cancel
			</button>
			<button
				onclick={print}
				disabled={printing}
				class="btn-brass inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold disabled:opacity-60"
			>
				<Printer class="h-4 w-4" />
				Print
			</button>
		</div>
	</div>
</div>
