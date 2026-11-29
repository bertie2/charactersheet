import { describe, expect, it } from 'vitest';
import {
	clampModulePx,
	computeMaxChunkChars,
	DEFAULT_MODULE_PX,
	defaultModulePx,
	maxModulePxForDisplay,
	maxModulesForDisplay,
	MIN_CHUNK_CHARS,
	MIN_MODULE_PX,
	parseQrChunk,
	QR_MARGIN_MODULES,
	QR_MAX_CHUNK_CHARS,
	QR_MAX_MODULES,
	QR_MIN_MODULES,
	QR_MIN_USABLE_MODULES,
	qrsToSheet,
	resolveChunkChars,
	sheetToQrChunks
} from '../../src/lib/qrCode';
import { createEmptyCharacterSheet } from '../../src/lib/types';

/** Build a sheet large enough to span multiple QR codes. */
function bigSheet() {
	const s = createEmptyCharacterSheet();
	s.name = 'QR Transfer Test';
	s.class = 'Bard';
	s.level = 12;
	s.weaponsAndCantrips = Array.from({ length: 20 }, (_, i) => ({
		name: `Weapon ${i}`,
		bonus: `+${i}`,
		damage: `1d${i + 1}`,
		notes: `Note ${i} with some extra detail text here`
	}));
	s.spells = Array.from({ length: 60 }, (_, i) => ({
		level: i % 10,
		name: `Spell Number ${i}`,
		castingTime: '1 action',
		range: '60 ft',
		concentration: i % 2 === 0,
		ritual: false,
		material: false,
		notes: `A fairly long note describing spell number ${i} in detail.`
	}));
	s.backstory = 'A long backstory for the character. '.repeat(40);
	s.equipment = 'Sword, shield, rope, lantern, potions, backpack, rations. '.repeat(30);
	return s;
}

describe('QR chunk protocol', () => {
	it('splits a large sheet into multiple QR chunks and reassembles it', () => {
		const sheet = bigSheet();
		const chunks = sheetToQrChunks(sheet);
		expect(chunks.length).toBeGreaterThan(1);

		const parsed = chunks.map((c) => parseQrChunk(c)).filter((c) => c !== null);
		expect(parsed.length).toBe(chunks.length);
		expect(qrsToSheet(parsed)).toEqual(sheet);
	});

	it('each chunk payload stays within QR byte-mode capacity', () => {
		const sheet = bigSheet();
		for (const c of sheetToQrChunks(sheet)) {
			expect(c.length).toBeLessThanOrEqual(QR_MAX_CHUNK_CHARS + 32);
		}
	});

	it('reassembles chunks regardless of scan order', () => {
		const sheet = bigSheet();
		const chunks = sheetToQrChunks(sheet).map((c) => parseQrChunk(c)!);
		expect(qrsToSheet([...chunks].reverse())).toEqual(sheet);
	});

	it('produces a single chunk for a small sheet', () => {
		const sheet = createEmptyCharacterSheet();
		const chunks = sheetToQrChunks(sheet);
		expect(chunks.length).toBe(1);
		expect(qrsToSheet([parseQrChunk(chunks[0])!])).toEqual(sheet);
	});

	it('ignores unrelated QR payloads', () => {
		expect(parseQrChunk('https://example.com')).toBeNull();
		expect(parseQrChunk('CHSHEET|2|1|')).toBeNull(); // empty data
		expect(parseQrChunk('CHSHEET|2|3|abc')).toBeNull(); // index out of range
		expect(parseQrChunk('CHSHEET|0|1|abc')).toBeNull(); // invalid total
		expect(parseQrChunk('')).toBeNull();
	});

	it('rejects incomplete or duplicate sets', () => {
		const chunks = sheetToQrChunks(bigSheet()).map((c) => parseQrChunk(c)!);
		expect(() => qrsToSheet(chunks.slice(0, -1))).toThrow();
		expect(() => qrsToSheet([chunks[0], chunks[0]])).toThrow();
		expect(() => qrsToSheet([])).toThrow();
	});
});

describe('device-aware chunk sizing', () => {
	it('computeMaxChunkChars never exceeds the upper bound', async () => {
		// A full-resolution display (max modules) still respects the cap.
		expect(await computeMaxChunkChars(QR_MAX_MODULES)).toBe(QR_MAX_CHUNK_CHARS);
		// An enormous budget still caps at the maximum.
		expect(await computeMaxChunkChars(10_000)).toBe(QR_MAX_CHUNK_CHARS);
	});

	it('computeMaxChunkChars shrinks the chunk size as the module budget shrinks', async () => {
		const huge = await computeMaxChunkChars(QR_MAX_MODULES);
		const small = await computeMaxChunkChars(50);
		expect(small).toBeGreaterThan(0);
		expect(small).toBeLessThan(huge);
	});

	it('resolveChunkChars uses more, smaller chunks on low-resolution displays', async () => {
		const sheet = bigSheet();
		const hiRes = await resolveChunkChars(2800); // e.g. a large high-dpi screen
		const loRes = await resolveChunkChars(280); // e.g. a small low-dpi screen
		expect(loRes).toBeLessThanOrEqual(hiRes);
		expect(sheetToQrChunks(sheet, loRes).length).toBeGreaterThanOrEqual(
			sheetToQrChunks(sheet, hiRes).length
		);
	});

	it('chunks built with a smaller size still reassemble to the original sheet', async () => {
		const sheet = bigSheet();
		const size = await resolveChunkChars(280);
		const chunks = sheetToQrChunks(sheet, size).map((c) => parseQrChunk(c)!);
		expect(chunks.length).toBeGreaterThan(1);
		expect(qrsToSheet(chunks)).toEqual(sheet);
	});

	it('every chunk emitted at a smaller size stays within the QR module budget', async () => {
		const { default: QRCode } = await import('qrcode');
		const sheet = bigSheet();
		const moduleBudget = maxModulesForDisplay(280, DEFAULT_MODULE_PX);
		const size = await resolveChunkChars(280);
		// 280 device px at 3 px/module, minus the quiet zone.
		expect(moduleBudget).toBe(Math.floor(280 / DEFAULT_MODULE_PX) - QR_MARGIN_MODULES * 2);
		const defaultModules = QRCode.create(sheetToQrChunks(sheet)[0], {
			errorCorrectionLevel: 'M'
		}).modules.size;
		for (const c of sheetToQrChunks(sheet, size)) {
			const modules = QRCode.create(c, { errorCorrectionLevel: 'M' }).modules.size;
			expect(modules).toBeLessThanOrEqual(moduleBudget);
			expect(modules).toBeLessThan(defaultModules);
		}
	});
});

describe('usable chunk budget', () => {
	/** Display widths (device px) spanning small phones to large high-dpi screens. */
	const DISPLAY_SIZES = [64, 96, 128, 174, 219, 230, 260, 280, 320, 374, 528, 768, 1024, 2048];

	it('computeMaxChunkChars returns 0 when the header cannot fit', async () => {
		// A smaller budget than a version-1 symbol can never hold a chunk.
		expect(await computeMaxChunkChars(10)).toBe(0);
		// Budgets between version 1 (21) and version 2 (25) modules: the 18-char
		// header does not fit version 1, and version 2 is too large for the budget.
		expect(await computeMaxChunkChars(QR_MIN_MODULES)).toBe(0);
		expect(await computeMaxChunkChars(22)).toBe(0);
		expect(await computeMaxChunkChars(23)).toBe(0);
		expect(await computeMaxChunkChars(24)).toBe(0);
	});

	it('a budget of 24 modules yields no chunk, never one-char chunks', async () => {
		// Regression: this used to clamp up to 24 modules and return 1, splitting a
		// sheet into one QR code per base64 character.
		expect(await computeMaxChunkChars(24)).toBe(0);
	});

	it('QR_MIN_USABLE_MODULES carries at least MIN_CHUNK_CHARS', async () => {
		const size = await computeMaxChunkChars(QR_MIN_USABLE_MODULES);
		expect(size).toBeGreaterThanOrEqual(MIN_CHUNK_CHARS);
		expect(size).toBeLessThanOrEqual(QR_MAX_CHUNK_CHARS);
	});

	it('maxModulePxForDisplay always leaves a usable module budget', () => {
		const minUsableDisplay = QR_MIN_USABLE_MODULES + QR_MARGIN_MODULES * 2;
		for (const px of DISPLAY_SIZES) {
			if (px < minUsableDisplay) continue;
			expect(maxModulesForDisplay(px, maxModulePxForDisplay(px))).toBeGreaterThanOrEqual(
				QR_MIN_USABLE_MODULES
			);
		}
	});

	it('resolveChunkChars at the highest zoom still carries MIN_CHUNK_CHARS', async () => {
		const minUsableDisplay = QR_MIN_USABLE_MODULES + QR_MARGIN_MODULES * 2;
		for (const px of DISPLAY_SIZES) {
			if (px < minUsableDisplay) continue;
			const chunkChars = await resolveChunkChars(px, maxModulePxForDisplay(px));
			expect(chunkChars).toBeGreaterThanOrEqual(MIN_CHUNK_CHARS);
		}
	});
});

describe('integer module scaling', () => {
	it('reserves the quiet zone when sizing the module grid', () => {
		expect(maxModulesForDisplay(300, 3)).toBe(300 / 3 - QR_MARGIN_MODULES * 2);
		expect(maxModulesForDisplay(10_000, 3)).toBe(QR_MAX_MODULES);
		expect(maxModulesForDisplay(100, 10)).toBe(6);
	});

	it('zooming in shrinks the module budget and zooming out grows it', () => {
		const base = maxModulesForDisplay(500, 3);
		expect(maxModulesForDisplay(500, 4)).toBeLessThan(base);
		expect(maxModulesForDisplay(500, 2)).toBeGreaterThan(base);
	});

	it('clamps zoom to whole pixel scales the display can show', () => {
		expect(clampModulePx(3.4, 1000)).toBe(3);
		expect(clampModulePx(0, 1000)).toBe(MIN_MODULE_PX);
		const max = maxModulePxForDisplay(320);
		expect(clampModulePx(999, 320)).toBe(max);
		// Even the smallest QR must fit at the maximum zoom.
		expect((QR_MIN_MODULES + QR_MARGIN_MODULES * 2) * max).toBeLessThanOrEqual(320);
	});

	it('defaults to a whole-pixel scale that fills larger displays', () => {
		expect(defaultModulePx(280)).toBe(DEFAULT_MODULE_PX);
		expect(defaultModulePx(1200)).toBe(Math.floor(1200 / (QR_MAX_MODULES + QR_MARGIN_MODULES * 2)));
		expect(defaultModulePx(1200)).toBeGreaterThan(DEFAULT_MODULE_PX);
	});

	it('zooming in produces more, smaller QR codes', async () => {
		const sheet = bigSheet();
		const displayPx = 600;
		const zoomedOut = await resolveChunkChars(displayPx, 3);
		const zoomedIn = await resolveChunkChars(displayPx, 6);
		expect(zoomedIn).toBeLessThan(zoomedOut);
		expect(sheetToQrChunks(sheet, zoomedIn).length).toBeGreaterThan(
			sheetToQrChunks(sheet, zoomedOut).length
		);
	});
});
