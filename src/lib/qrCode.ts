import { gzipSheet, gunzipSheet } from './sheetIO';
import type { CharacterSheet } from './types';

/**
 * QR transfer util.
 *
 * A character sheet is serialized (gzip, base64) and split into one or more
 * QR-code payloads. Each payload is tagged so unrelated QR codes are ignored
 * when scanning. The `qrcode` library is loaded lazily (client-only) in
 * `renderQrToCanvas`.
 */

/** Prefix tagging each chunk as one of our character-sheet QR codes. */
export const QR_CHUNK_MAGIC = 'CHSHEET';
/** Error-correction level used when rendering. */
export const QR_ERROR_CORRECTION = 'M' as const;
/** Upper bound on base64 payload chars per QR code (keeps each QR within capacity). */
export const QR_MAX_CHUNK_CHARS = 1800;
/** Largest QR module grid (version 40). */
export const QR_MAX_MODULES = 177;
/** Smallest QR module grid (version 1). */
export const QR_MIN_MODULES = 21;
/**
 * Minimum data chars (header excluded) each QR code should carry at the highest
 * zoom. Splitting a sheet into one code per character is both unscannable in
 * practice and far more codes than necessary, so the zoom limit guarantees at
 * least this much payload per code.
 */
export const MIN_CHUNK_CHARS = 32;
/**
 * Smallest module grid that still carries the 18-char chunk header
 * (`CHSHEET|total|index|`) plus `MIN_CHUNK_CHARS` of data at error-correction
 * level M — QR version 4. Must satisfy
 * `computeMaxChunkChars(QR_MIN_USABLE_MODULES) >= MIN_CHUNK_CHARS`.
 */
export const QR_MIN_USABLE_MODULES = 33;
/** Quiet-zone width drawn around the symbol, in modules. */
export const QR_MARGIN_MODULES = 2;
/**
 * Default module scale (device pixels per module). Whole pixels keep module
 * edges crisp, and below ~3 px scanning gets unreliable, so the default zoom
 * never goes lower on small screens.
 */
export const DEFAULT_MODULE_PX = 3;
/** Smallest zoom level the controls allow. */
export const MIN_MODULE_PX = 2;
/** Largest zoom level the controls allow. */
export const MAX_MODULE_PX = 10;

/**
 * Lowercase-only filler forces `qrcode` to use byte mode (real base64 payloads
 * mix cases, so byte mode always applies). Byte capacity is identical for every
 * 1-byte character, so this estimates the version exactly.
 */
function samplePayload(len: number): string {
	return 'a'.repeat(len);
}

export interface QrChunk {
	total: number;
	index: number; // 1-based
	data: string; // base64 segment
}

function toBase64(bytes: Uint8Array): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i++) {
		binary += String.fromCharCode(bytes[i]);
	}
	return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
	const binary = atob(b64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

/** Split a character sheet into one or more QR-code payload strings. */
export function sheetToQrChunks(
	sheet: CharacterSheet,
	maxChunkChars = QR_MAX_CHUNK_CHARS
): string[] {
	const b64 = toBase64(gzipSheet(sheet));
	const size = Math.max(1, Math.min(QR_MAX_CHUNK_CHARS, Math.floor(maxChunkChars)));
	const total = Math.max(1, Math.ceil(b64.length / size));
	const chunks: string[] = [];
	for (let i = 0; i < total; i++) {
		const data = b64.slice(i * size, (i + 1) * size);
		chunks.push(`${QR_CHUNK_MAGIC}|${total}|${i + 1}|${data}`);
	}
	return chunks;
}

/** Parse a scanned QR payload into a chunk, or `null` if it is not one of ours. */
export function parseQrChunk(text: string): QrChunk | null {
	if (typeof text !== 'string') return null;
	const parts = text.split('|');
	if (parts.length !== 4 || parts[0] !== QR_CHUNK_MAGIC) return null;
	const total = Number(parts[1]);
	const index = Number(parts[2]);
	const data = parts[3] ?? '';
	if (!Number.isInteger(total) || !Number.isInteger(index)) return null;
	if (total < 1 || index < 1 || index > total || data.length === 0) return null;
	return { total, index, data };
}

/** Reassemble a character sheet from all of its QR chunks. */
export function qrsToSheet(chunks: QrChunk[]): CharacterSheet {
	if (chunks.length === 0) throw new Error('No QR chunks provided');
	const total = chunks[0].total;
	if (chunks.some((c) => c.total !== total)) throw new Error('Mismatched QR chunk sets');
	if (chunks.length !== total) throw new Error(`Incomplete QR set: ${chunks.length}/${total}`);

	const parts: (string | undefined)[] = new Array(total);
	for (const c of chunks) {
		if (parts[c.index - 1] !== undefined) throw new Error(`Duplicate QR chunk ${c.index}`);
		parts[c.index - 1] = c.data;
	}
	if (parts.some((p) => p === undefined)) throw new Error('Missing QR chunk');

	return gunzipSheet(fromBase64((parts as string[]).join('')));
}

/** Render a QR code onto a canvas at an integer device-pixels-per-module scale.
 * The canvas is sized in device pixels (`displayScale` is the device pixel
 * ratio) so modules map 1:1 to screen pixels and stay crisp. The `qrcode`
 * library is loaded lazily (client-only).
 */
export async function renderQrToCanvas(
	text: string,
	canvas: HTMLCanvasElement,
	modulePx = DEFAULT_MODULE_PX,
	displayScale = 1
): Promise<void> {
	const { default: QRCode } = await import('qrcode');
	// `scale` (not `width`) keeps qrcode on whole-pixel module blocks; a `width`
	// would produce fractional scales and blur the module edges.
	const scale = Math.max(1, Math.round(modulePx));
	await QRCode.toCanvas(canvas, text, {
		errorCorrectionLevel: QR_ERROR_CORRECTION,
		margin: QR_MARGIN_MODULES,
		scale,
		color: { dark: '#000000', light: '#ffffff' }
	});
	// qrcode writes inline px sizes that would ignore the device pixel ratio —
	// divide by it so the bitmap maps 1:1 to physical pixels.
	const cssScale = displayScale > 0 ? displayScale : 1;
	canvas.style.width = `${canvas.width / cssScale}px`;
	canvas.style.height = `${canvas.height / cssScale}px`;
}

/**
 * Largest chunk payload (data chars, header excluded) whose QR stays within
 * `maxModules` modules per side at the configured error-correction level.
 * Sampled with byte-mode data (lowercase base64) so the estimate matches the
 * real payloads; the header is budgeted generously so the emitted chunks always
 * fit. Returns `0` when no chunk fits at all (the module budget is below a
 * version-1 symbol, or cannot even hold the chunk header), so callers can tell
 * "no usable size" apart from "one character per code". The `qrcode` library is
 * loaded lazily (client-only).
 */
export async function computeMaxChunkChars(maxModules: number): Promise<number> {
	const { default: QRCode } = await import('qrcode');
	const max = Math.min(QR_MAX_MODULES, Math.floor(maxModules));
	// Longest plausible header (total/index up to 4 digits) on top of the data.
	const headerBudget = `${QR_CHUNK_MAGIC}|9999|9999|`;
	const fits = (dataLen: number) =>
		QRCode.create(headerBudget + samplePayload(dataLen), {
			errorCorrectionLevel: QR_ERROR_CORRECTION
		}).modules.size <= max;
	// Below a version-1 symbol, or too small for the header plus one data char,
	// nothing fits: report 0 rather than a one-character chunk.
	if (max < QR_MIN_MODULES || !fits(1)) return 0;
	if (fits(QR_MAX_CHUNK_CHARS)) return QR_MAX_CHUNK_CHARS;
	let lo = 1;
	let hi = QR_MAX_CHUNK_CHARS;
	while (lo < hi) {
		const mid = Math.ceil((lo + hi) / 2);
		if (fits(mid)) lo = mid;
		else hi = mid - 1;
	}
	return lo;
}

/**
 * Largest module grid that fits a display with `displayPx` device pixels at an
 * integer `modulePx` scale, leaving room for the quiet zone. This is the honest
 * physical budget (possibly 0): it is not raised to `QR_MIN_MODULES`, because a
 * grid that does not fit must be reported as such instead of overflowing.
 */
export function maxModulesForDisplay(displayPx: number, modulePx: number): number {
	const scale = Math.max(1, Math.round(modulePx));
	const budget = Math.floor(displayPx / scale) - QR_MARGIN_MODULES * 2;
	return Math.min(QR_MAX_MODULES, Math.max(0, budget));
}

/**
 * Largest integer module scale at which a *usable* QR still fits: the divisor
 * uses `QR_MIN_USABLE_MODULES` so every zoom level the controls allow leaves a
 * budget of at least that grid (and therefore at least `MIN_CHUNK_CHARS`).
 */
export function maxModulePxForDisplay(displayPx: number): number {
	const byDisplay = Math.floor(displayPx / (QR_MIN_USABLE_MODULES + QR_MARGIN_MODULES * 2));
	return Math.max(1, Math.min(MAX_MODULE_PX, byDisplay));
}

/** Coerce a zoom level to a whole pixel scale the display can actually show. */
export function clampModulePx(modulePx: number, displayPx: number): number {
	const max = maxModulePxForDisplay(displayPx);
	const min = Math.min(MIN_MODULE_PX, max);
	return Math.min(max, Math.max(min, Math.round(modulePx)));
}

/**
 * Default zoom: the densest whole-pixel scale that lets a QR use the full
 * display width, but never smaller than `DEFAULT_MODULE_PX`.
 */
export function defaultModulePx(displayPx: number): number {
	const densest = Math.floor(displayPx / (QR_MAX_MODULES + QR_MARGIN_MODULES * 2));
	return clampModulePx(Math.max(DEFAULT_MODULE_PX, densest), displayPx);
}

/**
 * Pick a chunk size for a display with `displayPx` device pixels of width shown
 * at `modulePx` device pixels per module. Zooming in enlarges modules, so fewer
 * modules fit and each code carries less data (more codes overall).
 */
export async function resolveChunkChars(
	displayPx: number,
	modulePx = DEFAULT_MODULE_PX
): Promise<number> {
	return computeMaxChunkChars(maxModulesForDisplay(displayPx, modulePx));
}
