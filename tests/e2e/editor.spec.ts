import { expect, test } from '@playwright/test';
import { gzipSync, gunzipSync } from 'fflate';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createEmptyCharacterSheet } from '../../src/lib/types';

const NAME = 'Lyra Sunshadow';
const CLASS = 'Sorcerer';
const SPECIES = 'Half-Elf';
const BACKGROUND = 'Noble';
const SUBCLASS = 'Draconic Bloodline';

// Header action buttons (title attributes are stable regardless of responsive
// label visibility).
const saveBtn = (page: import('@playwright/test').Page) =>
	page.locator('header button[title="Save to browser storage"]');
const newBtn = (page: import('@playwright/test').Page) =>
	page.locator('header button[title="New character"]');
const loadBtn = (page: import('@playwright/test').Page) =>
	page.locator('header button[title="Load a saved character"]');
const exportBtn = (page: import('@playwright/test').Page) =>
	page.locator('header button[title="Export as JSON file"]');
const importBtn = (page: import('@playwright/test').Page) =>
	page.locator('header button[title="Import from JSON file"]');
const printBtn = (page: import('@playwright/test').Page) =>
	page.locator('header button[title="Print character sheet"]');

test.beforeEach(async ({ page }) => {
	// Start from a clean slate so tests are isolated from each other.
	await page.goto('/');
	await page.evaluate(() => localStorage.clear());
	await page.goto('/editor');
	// Let the app fully hydrate before interacting.
	await page.waitForTimeout(200);
});

/**
 * Headless Chromium can swallow a click on a header action button when it is
 * dispatched immediately after `.fill()`. A short pause lets the framework
 * settle, mirroring real user timing.
 */
async function settle(page: import('@playwright/test').Page) {
	await page.waitForTimeout(150);
}

test('fills in a character sheet via the UI and persists across a reload', async ({ page }) => {
	await page.getByTestId('name').fill(NAME);
	await page.getByTestId('background').fill(BACKGROUND);
	await page.getByTestId('class').fill(CLASS);
	await page.getByTestId('species').fill(SPECIES);
	await page.getByTestId('subclass').fill(SUBCLASS);
	await page.getByTestId('level').fill('5');
	await page.getByTestId('hitPoints').fill('38');
	await page.getByTestId('maxHitPoints').fill('38');
	await page.getByTestId('armourClass').fill('14');
	await page.getByTestId('strengthScore').fill('10');

	// Fields reflect what was typed.
	await expect(page.getByTestId('name')).toHaveValue(NAME);
	await expect(page.getByTestId('class')).toHaveValue(CLASS);
	await expect(page.getByTestId('level')).toHaveValue('5');

	// The sheet is persisted to localStorage, so a reload keeps the values.
	await page.reload();
	await expect(page.getByTestId('name')).toHaveValue(NAME);
	await expect(page.getByTestId('background')).toHaveValue(BACKGROUND);
	await expect(page.getByTestId('class')).toHaveValue(CLASS);
	await expect(page.getByTestId('species')).toHaveValue(SPECIES);
	await expect(page.getByTestId('subclass')).toHaveValue(SUBCLASS);
	await expect(page.getByTestId('level')).toHaveValue('5');
	await expect(page.getByTestId('armourClass')).toHaveValue('14');
	await expect(page.getByTestId('strengthScore')).toHaveValue('10');
});

test('saves a character and reloads it from the Load dropdown', async ({ page }) => {
	await page.getByTestId('name').fill(NAME);
	await page.getByTestId('class').fill(CLASS);
	await page.getByTestId('level').fill('7');

	// Save to browser storage.
	await settle(page);
	await saveBtn(page).click();
	await page.waitForTimeout(200);

	// "New" clears the sheet.
	await newBtn(page).click();
	await page.waitForTimeout(200);
	await expect(page.getByTestId('name')).toHaveValue('');
	await expect(page.getByTestId('class')).toHaveValue('');

	// Load the saved character back via the dropdown.
	await loadBtn(page).click();
	const row = page.locator('.group', { hasText: NAME });
	await expect(row).toBeVisible();
	await row.locator('button').first().click();

	await expect(page.getByTestId('name')).toHaveValue(NAME);
	await expect(page.getByTestId('class')).toHaveValue(CLASS);
	await expect(page.getByTestId('level')).toHaveValue('7');
});

test('exports a gzipped file that contains the values filled in via the UI', async ({ page }) => {
	await page.getByTestId('name').fill(NAME);
	await page.getByTestId('class').fill(CLASS);
	await page.getByTestId('level').fill('7');
	await page.getByTestId('spellSaveDC').fill('16');

	await settle(page);
	const downloadPromise = page.waitForEvent('download');
	await exportBtn(page).click();
	const download = await downloadPromise;

	expect(download.suggestedFilename()).toBe(`${NAME}.json.gz`);

	const bytes = await fs.readFile(await download.path());
	expect(bytes[0]).toBe(0x1f);
	expect(bytes[1]).toBe(0x8b);

	const sheet = JSON.parse(new TextDecoder().decode(gunzipSync(new Uint8Array(bytes))));
	expect(sheet.name).toBe(NAME);
	expect(sheet.class).toBe(CLASS);
	expect(sheet.level).toBe(7);
	expect(sheet.spellSaveDC).toBe(16);
});

test('imports a gzipped file and populates the sheet', async ({ page }) => {
	const sheet = createEmptyCharacterSheet();
	sheet.name = 'Imported Hero';
	sheet.class = 'Cleric';
	sheet.level = 3;
	sheet.armourClass = 18;
	const gz = gzipSync(Buffer.from(JSON.stringify(sheet)));
	const tmpFile = path.join(os.tmpdir(), 'Imported Hero.json.gz');
	await fs.writeFile(tmpFile, gz);

	await settle(page);
	const fileChooserPromise = page.waitForEvent('filechooser');
	await importBtn(page).click();
	const fileChooser = await fileChooserPromise;
	await fileChooser.setFiles(tmpFile);

	await expect(page.getByTestId('name')).toHaveValue('Imported Hero');
	await expect(page.getByTestId('class')).toHaveValue('Cleric');
	await expect(page.getByTestId('level')).toHaveValue('3');
	await expect(page.getByTestId('armourClass')).toHaveValue('18');
});

test('imports a legacy plain-JSON file (backward compatible)', async ({ page }) => {
	const sheet = createEmptyCharacterSheet();
	sheet.name = 'Legacy Hero';
	sheet.background = 'Hermit';
	const tmpFile = path.join(os.tmpdir(), 'legacy.json');
	await fs.writeFile(tmpFile, JSON.stringify(sheet));

	await settle(page);
	const fileChooserPromise = page.waitForEvent('filechooser');
	await importBtn(page).click();
	const fileChooser = await fileChooserPromise;
	await fileChooser.setFiles(tmpFile);

	await expect(page.getByTestId('name')).toHaveValue('Legacy Hero');
	await expect(page.getByTestId('background')).toHaveValue('Hermit');
});

test('ticks expended spell slots on the printed tally', async ({ page }) => {
	/** The persisted spell slots, straight out of localStorage. */
	const slots = () =>
		page.evaluate(
			() =>
				(
					JSON.parse(localStorage.getItem('characterSheet') ?? '{}') as {
						spellSlots?: { level: number; current: number; max: number }[];
					}
				).spellSlots ?? []
		);

	const tick1 = page.getByTestId('spellSlotTick-1-1');
	const tick3 = page.getByTestId('spellSlotTick-1-3');

	await expect(tick1).toBeVisible();
	await expect(tick1).not.toBeChecked();

	// Ticking the third box records three expended 1st-level slots. The total was
	// empty, so it is raised to match rather than silently losing the tick.
	await tick3.click();
	await expect(tick1).toBeChecked();
	await expect(page.getByTestId('spellSlotTick-1-2')).toBeChecked();
	await expect(tick3).toBeChecked();
	await expect(page.getByTestId('spellSlotTick-1-4')).not.toBeChecked();
	expect(await slots()).toContainEqual({ level: 1, max: 3, current: 0 });

	// Clicking the last ticked box again clears it back to two.
	await tick3.click();
	await expect(tick3).not.toBeChecked();
	await expect(page.getByTestId('spellSlotTick-1-2')).toBeChecked();
	expect(await slots()).toContainEqual({ level: 1, max: 3, current: 1 });

	// The tally is persisted, so a reload keeps it.
	await page.reload();
	await expect(page.getByTestId('spellSlotTick-1-2')).toBeChecked();
	await expect(page.getByTestId('spellSlotTick-1-3')).not.toBeChecked();

	// A higher level keeps its own tally.
	await page.getByTestId('spellSlotTick-5-2').click();
	await expect(page.getByTestId('spellSlotTick-5-1')).toBeChecked();
	expect(await slots()).toContainEqual({ level: 5, max: 2, current: 0 });
	// ...and the level below it is untouched.
	expect(await slots()).toContainEqual({ level: 4, max: 0, current: 0 });

	// The artwork prints fewer boxes at higher levels: 3 at 5th, 2 at 6th, 1 at 8th.
	await expect(page.getByTestId('spellSlotTick-5-3')).toBeVisible();
	await expect(page.getByTestId('spellSlotTick-6-3')).toHaveCount(0);
	await expect(page.getByTestId('spellSlotTick-8-1')).toBeVisible();
	await expect(page.getByTestId('spellSlotTick-8-2')).toHaveCount(0);
	await expect(page.getByTestId('spellSlotTick-9-2')).toHaveCount(0);
});

test('pre-populates every printed row and offers no add/remove buttons', async ({ page }) => {
	// The last printed row of each list is on the sheet from the start.
	await expect(page.getByTestId('weapon-6-name')).toBeVisible();
	await expect(page.getByTestId('weapon-6-name')).toHaveValue('');
	await expect(page.getByTestId('spell-30-name')).toBeVisible();
	await expect(page.getByTestId('spell-30-name')).toHaveValue('');
	await expect(page.getByTestId('magicItem-3-name')).toBeVisible();
	await expect(page.getByTestId('magicItem-3-attuned')).toBeVisible();

	// Nothing beyond them, and nothing to add or remove any more.
	await expect(page.getByTestId('weapon-7-name')).toHaveCount(0);
	await expect(page.getByTestId('spell-31-name')).toHaveCount(0);
	await expect(page.getByTestId('magicItem-4-name')).toHaveCount(0);
	for (const title of [
		'Add weapon',
		'Remove weapon',
		'Add spell',
		'Remove spell',
		'Add magic item',
		'Remove magic item'
	]) {
		await expect(page.locator(`button[title="${title}"]`)).toHaveCount(0);
	}

	// The rows are real fields: values typed into the last row persist.
	await page.getByTestId('spell-30-name').fill('Wish');
	await page.getByTestId('magicItem-3-name').fill('Cloak of Invisibility');
	await page.reload();
	await expect(page.getByTestId('spell-30-name')).toHaveValue('Wish');
	await expect(page.getByTestId('magicItem-3-name')).toHaveValue('Cloak of Invisibility');
});

/** A character as the older app stored one: no pre-filled row lists at all. */
function legacySheet() {
	const sheet = createEmptyCharacterSheet();
	sheet.name = 'Legacy Hero';
	sheet.class = 'Ranger';
	sheet.weaponsAndCantrips = [
		{ name: 'Longbow', bonus: '+9', damage: '1d8+5', notes: 'Range 150' }
	];
	sheet.spells = [
		{
			level: 1,
			name: 'Hunters Mark',
			castingTime: '1 bonus action',
			range: '90 ft',
			concentration: true,
			ritual: false,
			material: false,
			notes: ''
		}
	];
	sheet.magicItems = [];
	return sheet;
}

test('pads the row lists when loading a character saved before they were pre-populated', async ({
	page
}) => {
	// Park a legacy sheet in localStorage and reload into it.
	await page.evaluate((legacy) => {
		const next = { ...legacy };
		localStorage.setItem('characterSheet', JSON.stringify(next));
	}, legacySheet());
	await page.reload();
	await page.waitForTimeout(200);

	// The stored values are untouched...
	await expect(page.getByTestId('name')).toHaveValue('Legacy Hero');
	await expect(page.getByTestId('weapon-1-name')).toHaveValue('Longbow');
	await expect(page.getByTestId('spell-1-name')).toHaveValue('Hunters Mark');
	await expect(page.getByTestId('spell-1-level')).toHaveValue('1');

	// ...and every printed row is now on the sheet.
	await expect(page.getByTestId('weapon-6-name')).toBeVisible();
	await expect(page.getByTestId('spell-30-name')).toBeVisible();
	await expect(page.getByTestId('magicItem-3-name')).toBeVisible();

	// Edits land on the padded rows and stick.
	await page.getByTestId('weapon-6-name').fill('Dagger');
	await page.reload();
	await expect(page.getByTestId('weapon-6-name')).toHaveValue('Dagger');
});

test('pads the row lists when loading a legacy character from the dropdown', async ({ page }) => {
	// Store a legacy save the way the old app would have, then reload so the
	// saves store picks it up.
	await page.getByTestId('name').fill('Old Save');
	await settle(page);
	await saveBtn(page).click();
	await page.waitForTimeout(200);
	await page.evaluate(() => {
		const saves = JSON.parse(localStorage.getItem('saves') ?? '{}');
		delete saves['Old Save'].spells;
		delete saves['Old Save'].magicItems;
		delete saves['Old Save'].weaponsAndCantrips;
		localStorage.setItem('saves', JSON.stringify(saves));
	});
	await page.reload();
	await page.waitForTimeout(200);

	await loadBtn(page).click();
	const row = page.locator('.group', { hasText: 'Old Save' });
	await expect(row).toBeVisible();
	await row.locator('button').first().click();

	await expect(page.getByTestId('name')).toHaveValue('Old Save');
	await expect(page.getByTestId('spell-30-name')).toBeVisible();
	await expect(page.getByTestId('spell-30-name')).toHaveValue('');
	await expect(page.getByTestId('weapon-6-name')).toBeVisible();
	await expect(page.getByTestId('magicItem-3-name')).toBeVisible();
});

test('pads the row lists when importing a file written by an older version', async ({ page }) => {
	// Same legacy shape, but as a plain-JSON export from the old app.
	const legacy = legacySheet() as unknown as Record<string, unknown>;
	delete legacy.spells;
	delete legacy.magicItems;
	delete legacy.weaponsAndCantrips;
	const tmpFile = path.join(os.tmpdir(), 'legacy-rows.json');
	await fs.writeFile(tmpFile, JSON.stringify(legacy));

	await settle(page);
	const fileChooserPromise = page.waitForEvent('filechooser');
	await importBtn(page).click();
	const fileChooser = await fileChooserPromise;
	await fileChooser.setFiles(tmpFile);

	await expect(page.getByTestId('name')).toHaveValue('Legacy Hero');
	await expect(page.getByTestId('class')).toHaveValue('Ranger');
	await expect(page.getByTestId('weapon-6-name')).toBeVisible();
	await expect(page.getByTestId('spell-30-name')).toBeVisible();
	await expect(page.getByTestId('magicItem-3-name')).toBeVisible();
});

test('toggles fullscreen from the view controls', async ({ page }) => {
	const enterBtn = page.locator('button[title="Enter fullscreen"]');
	await expect(enterBtn).toBeVisible();

	await enterBtn.click();
	await expect(page.locator('button[title="Exit fullscreen"]')).toBeVisible();
	expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true);

	await page.locator('button[title="Exit fullscreen"]').click();
	await expect(enterBtn).toBeVisible();
	expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
});

test('leaves fullscreen when navigating away from the editor', async ({ page }) => {
	await page.locator('button[title="Enter fullscreen"]').click();
	await expect(page.locator('button[title="Exit fullscreen"]')).toBeVisible();

	// The header logo navigates to the menu, unmounting the editor's controls.
	await page.locator('header a[href="/"]').click();
	await expect(page).toHaveURL('/');
	await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
});

test('prints the current state with every field filled in', async ({ page }) => {
	await page.getByTestId('name').fill(NAME);
	await page.getByTestId('hitPoints').fill('38');
	await page.getByTestId('maxHitPoints').fill('38');
	await page.getByTestId('spellSlotTick-1-3').click();

	// Stub the browser print dialog so the test can inspect the print-only copy.
	await page.evaluate(() => {
		window.print = () => {};
	});

	await settle(page);
	await printBtn(page).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.getByRole('dialog').getByRole('button', { name: 'Print', exact: true }).click();

	const printed = page.locator('.print-sheets');
	await expect(printed).toBeVisible();
	await expect(printed.getByTestId('name')).toHaveText(NAME);
	await expect(printed.getByTestId('hitPoints')).toHaveText('38');
	await expect(printed.getByTestId('spellSlotTick-1-3')).toHaveClass(/is-checked/);

	// The print-only copy is torn down once printing finishes.
	await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
	await expect(printed).toHaveCount(0);
});

test('prints a modifiable version with ephemeral state left blank', async ({ page }) => {
	await page.getByTestId('name').fill(NAME);
	await page.getByTestId('hitPoints').fill('38');
	await page.getByTestId('maxHitPoints').fill('38');
	await page.getByTestId('spellSlotTick-1-3').click();

	await page.evaluate(() => {
		window.print = () => {};
	});

	await settle(page);
	await printBtn(page).click();
	await page.getByLabel('Modifiable version').check();
	await page.getByRole('dialog').getByRole('button', { name: 'Print', exact: true }).click();

	const printed = page.locator('.print-sheets');
	await expect(printed).toBeVisible();

	// Ephemeral state is blanked or omitted entirely...
	await expect(printed.getByTestId('hitPoints')).toHaveText('');
	await expect(printed.getByTestId('spellSlotTick-1-3')).toHaveCount(0);

	// ...while permanent values stay. Note the model's max/temp HP names are
	// swapped relative to the printed sheet: `maxHitPoints` is the printed TEMP
	// box (kept) and `tempHitPoints` is the printed MAX box (hidden).
	await expect(printed.getByTestId('name')).toHaveText(NAME);
	await expect(printed.getByTestId('maxHitPoints')).toHaveText('38');
	await expect(printed.getByTestId('tempHitPoints')).toHaveCount(0);

	await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
	await expect(printed).toHaveCount(0);
});
