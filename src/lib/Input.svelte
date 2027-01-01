<script lang="ts">
	import { printMode } from './print';

	export let type: 'text' | 'number' | 'checkbox' | 'textArea' = 'text';
	export let width: number;
	export let height: number;
	export let x: number;
	export let y: number;
	export let value: string | number = '';
	export let checked: boolean = false;
	export let fontSize: number = 10;
	export let signNumber: boolean = false;
	export let centerText: boolean = false;
	/** Optional field id — emitted as `name` + `data-testid` for styling/tests. */
	export let name: string | undefined = undefined;
	/** Optional accessible name, for fields the printed sheet labels visually. */
	export let label: string | undefined = undefined;
	/**
	 * Owns the checked state when supplied, instead of `bind:checked`: the box
	 * stays a dumb view of `checked` and reports intended flips through here. Used
	 * by the spell-slot tally, where the tick count (not a lone boolean) is the
	 * value that actually changes.
	 */
	export let onToggle: ((next: boolean) => void) | undefined = undefined;
	/**
	 * Ephemeral state (current HP, expended slots, …) that the "modifiable"
	 * print version leaves blank so it can be pencilled in by hand.
	 */
	export let ephemeral: boolean = false;

	$: printing = $printMode !== null;
	$: blankForPrint = $printMode === 'modifiable' && ephemeral;

	/**
	 * Field sizes arrive in the artwork's design units (1000 = sheet height) and
	 * are rendered in container units. Alegreya Sans sets ~5% narrower than the
	 * serif it replaced, so `--sheet-font-scale` buys back that height without
	 * pushing any value past the printed box it sits in — see `layout.css`.
	 */
	const sheetSize = (units: number) => `calc(${units / 10.0}cqh * var(--sheet-font-scale, 1))`;
</script>

{#if !printing && signNumber && type === 'number' && typeof value === 'number' && value > 0}
	<p
		class="sheet-sign"
		style="position: absolute; top: {y / 10.0}cqh; left: {(x - width * 0.2) /
			10.0}cqh; width: {width / 10.0}cqh; height: {height / 10.0}cqh; font-size: {sheetSize(
			fontSize
		)}; line-height: {height /
			10.0}cqh; display: flex; align-items: center; justify-content: center;"
	>
		+
	</p>
{/if}
{#if printing}
	{#if type === 'checkbox'}
		{#if !blankForPrint}
			<span
				class="input sheet-checkbox sheet-print-checkbox {checked ? 'is-checked' : ''}"
				data-testid={name}
				style="position: absolute; top: {y / 10.0}cqh; left: {x / 10.0}cqh; width: {width /
					10.0}cqh; height: {height / 10.0}cqh;"
			>
				{#if checked}
					<!--
						Draw the tick as real SVG rather than a CSS background image:
						browsers drop background graphics when "Background graphics" is
						off in the print dialog, which would leave every tick blank.
					-->
					<svg viewBox="0 0 10 10" aria-hidden="true" class="sheet-print-tick">
						<rect x="0" y="0" width="10" height="10" rx="1.6" fill="#33210f" />
						<path
							d="M1 5.5 4 8 9 2.5"
							fill="none"
							stroke="#e9cb7d"
							stroke-width="1.6"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
				{/if}
			</span>
		{/if}
	{:else if type === 'textArea'}
		<div
			class="input sheet-print sheet-print-textarea"
			data-testid={name}
			style="position: absolute; top: {y / 10.0}cqh; left: {x / 10.0}cqh; width: {width /
				10.0}cqh; height: {height / 10.0}cqh; font-size: {sheetSize(
				fontSize
			)}; line-height: {sheetSize(fontSize)};"
		>
			{blankForPrint ? '' : value}
		</div>
	{:else}
		{@const signed = signNumber && type === 'number' && typeof value === 'number' && value > 0}
		{#if signed}
			<span
				class="input sheet-sign sheet-print-sign"
				style="position: absolute; top: {y / 10.0}cqh; left: {(x - width * 0.2) /
					10.0}cqh; width: {width / 10.0}cqh; height: {height / 10.0}cqh; font-size: {sheetSize(
					fontSize
				)}; line-height: {height / 10.0}cqh;"
			>
				+
			</span>
		{/if}
		<div
			class="input sheet-print sheet-print-field {type === 'number'
				? 'sheet-print-number'
				: ''} {centerText ? 'text-center' : ''}"
			data-testid={name}
			style="position: absolute; top: {y / 10.0}cqh; left: {(signed ? x + width * 0.1 : x) /
				10.0}cqh; width: {width / 10.0}cqh; height: {height / 10.0}cqh; font-size: {sheetSize(
				fontSize
			)}; line-height: {height / 10.0}cqh;"
		>
			{blankForPrint ? '' : value}
		</div>
	{/if}
{:else if type === 'checkbox'}{#if onToggle}
		<input
			type="checkbox"
			class="input sheet-checkbox"
			{name}
			data-testid={name}
			aria-label={label}
			{checked}
			onclick={() => onToggle(!checked)}
			style="position: absolute; top: {y / 10.0}cqh; left: {x / 10.0}cqh; width: {width /
				10.0}cqh; height: {height / 10.0}cqh;"
		/>
	{:else}
		<input
			type="checkbox"
			class="input sheet-checkbox"
			{name}
			data-testid={name}
			aria-label={label}
			bind:checked
			style="position: absolute; top: {y / 10.0}cqh; left: {x / 10.0}cqh; width: {width /
				10.0}cqh; height: {height / 10.0}cqh;"
		/>
	{/if}{:else if type === 'textArea'}
	<textarea
		class="input sheet-textarea"
		{name}
		data-testid={name}
		aria-label={label}
		bind:value
		style="position: absolute; top: {y / 10.0}cqh; left: {x / 10.0}cqh; width: {width /
			10.0}cqh; height: {height / 10.0}cqh; font-size: {sheetSize(
			fontSize
		)}; line-height: {sheetSize(fontSize)};"></textarea>
{:else}
	<input
		{type}
		class="input sheet-field {centerText ? 'text-center' : ''}"
		{name}
		data-testid={name}
		aria-label={label}
		bind:value
		style="position: absolute; top: {y / 10.0}cqh; left: {(signNumber &&
		type === 'number' &&
		typeof value === 'number' &&
		value > 0
			? x + width * 0.1
			: x) / 10.0}cqh; width: {width / 10.0}cqh; height: {height / 10.0}cqh; font-size: {sheetSize(
			fontSize
		)}; line-height: {height / 10.0}cqh;"
	/>
{/if}

<style>
	/* Shared reset for in-sheet fields — ink on parchment */
	.input {
		background-color: transparent;
		border: none;
		padding: 0;
		margin: 0;
		/* A low-contrast humanist sans with a tall x-height: the printed artwork
		   underneath is noisy paper, and this stays legible at ~1cqh sizes where
		   a high-contrast book serif loses its hairlines. */
		font-family: var(--font-sheet);
		font-weight: 500;
		font-variant-numeric: tabular-nums lining-nums;
		color: #2a1a0a;
		border-radius: 0;
		box-shadow: none;
		outline: none;
	}

	.input:focus {
		box-shadow: none;
	}

	/* The "+" prefix printed beside signed modifiers */
	.sheet-sign {
		margin: 0;
		font-family: var(--font-sheet);
		font-weight: 500;
		font-variant-numeric: tabular-nums lining-nums;
		color: #2a1a0a;
	}

	/* Text & number fields: a faint stain on hover, a brass-inked focus */
	.sheet-field,
	.sheet-textarea {
		caret-color: #8f6a23;
	}

	.sheet-field:hover,
	.sheet-textarea:hover {
		background-color: rgba(150, 112, 38, 0.1);
	}

	.sheet-field:focus,
	.sheet-textarea:focus {
		background-color: rgba(216, 174, 82, 0.2);
		box-shadow: 0 0 0 0.09cqh rgba(150, 112, 38, 0.8);
		border-radius: 0.15cqh;
	}

	textarea.sheet-textarea {
		background-color: rgba(120, 82, 34, 0.05);
		resize: none;
	}

	/* Checkboxes */
	.sheet-checkbox {
		-webkit-appearance: none;
		appearance: none;
		background-color: rgba(255, 255, 255, 0.45);
		border: 0.09cqh solid #7c4c27;
		border-radius: 0.18cqh;
		display: inline-block;
		cursor: pointer;
		position: absolute;
	}

	.sheet-checkbox:checked {
		background-color: #33210f;
		border-color: #241708;
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1 5.5 4 8 9 2.5' fill='none' stroke='%23e9cb7d' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
		background-size: 80% 80%;
		background-position: center;
		background-repeat: no-repeat;
	}

	.sheet-checkbox:hover {
		border-color: #967026;
	}

	/* Print-only renderings of the fields (see `printMode`) */
	.sheet-print {
		overflow: hidden;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	/* Match the editor's number inputs, which are centred in their box. */
	.sheet-print-number {
		text-align: center;
	}

	.sheet-print-sign {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.sheet-print-textarea {
		background-color: rgba(120, 82, 34, 0.05);
	}

	.sheet-print-checkbox {
		display: inline-block;
	}

	.sheet-print-checkbox.is-checked {
		border-color: #241708;
	}

	.sheet-print-tick {
		display: block;
		width: 100%;
		height: 100%;
	}

	/* Hide number spinners */
	input::-webkit-outer-spin-button,
	input::-webkit-inner-spin-button {
		-webkit-appearance: none;
		margin: 0;
	}
	input[type='number'] {
		-moz-appearance: textfield;
		appearance: textfield;
		text-align: center;
	}
</style>
