import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	// Start from a clean slate so tests are isolated from each other.
	await page.goto('/');
	await page.evaluate(() => localStorage.clear());
	await page.goto('/editor');
	await page.waitForTimeout(200);
});

/** Seed a character big enough to span several QR codes, then open the export dialog. */
async function openExportDialogWithBigSheet(page: Page): Promise<void> {
	await page.getByTestId('name').fill('QR Hero');
	await page.getByTestId('class').fill('Wizard');
	await page.evaluate(() => {
		const s = JSON.parse(localStorage.getItem('characterSheet') ?? '{}');
		s.weaponsAndCantrips = Array.from({ length: 18 }, (_, i) => ({
			name: `Weapon ${i}`,
			bonus: '+7',
			damage: '1d8+4',
			notes: `Longsword with a detailed note ${i}`
		}));
		s.spells = Array.from({ length: 45 }, (_, i) => ({
			level: i % 10,
			name: `Spell ${i}`,
			castingTime: '1 action',
			range: '60 ft',
			concentration: false,
			ritual: false,
			material: false,
			notes: `A fairly long note describing spell ${i} in detail`
		}));
		s.backstory = 'A long backstory that keeps going on and on. '.repeat(30);
		s.equipment = 'Sword, shield, rope, lantern, potions, backpack. '.repeat(25);
		localStorage.setItem('characterSheet', JSON.stringify(s));
	});
	await page.reload();
	await page.waitForTimeout(400);

	const desktopExport = page.locator('header button[title="Export as QR codes"]');
	if (await desktopExport.isVisible()) {
		await desktopExport.click();
	} else {
		// Narrow layouts fold the actions into the mobile menu.
		await page.locator('header button[title="Menu"]').click();
		await page.getByRole('button', { name: 'QR export' }).click();
	}
	await expect(page.getByRole('dialog')).toBeVisible();
	await expect(page.getByText(/QR 1 of \d+/)).toBeVisible();
}

test('export dialog renders scannable QR codes and supports navigation', async ({ page }) => {
	await openExportDialogWithBigSheet(page);

	// The QR canvas must have actually drawn something.
	const canvas = page.locator('[role="dialog"] canvas');
	await expect(canvas).toBeVisible();
	const dataLen = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL().length);
	expect(dataLen).toBeGreaterThan(2000);

	// Navigate to the next code.
	await page.locator('[role="dialog"] button[title="Next QR code"]').click();
	await expect(page.getByText(/QR 2 of \d+/)).toBeVisible();

	// Close.
	await page.locator('[role="dialog"] button[title="Close"]').click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('zoom controls scale modules in whole pixels and trade density for more codes', async ({
	page
}) => {
	await openExportDialogWithBigSheet(page);

	const dialog = page.getByRole('dialog');
	const zoomLabel = dialog.getByText(/Zoom \d+×/);
	const counter = dialog.getByText(/QR \d+ of \d+/);
	const canvas = dialog.locator('canvas');

	const zoomValue = async () => Number(((await zoomLabel.textContent()) ?? '').replace(/\D/g, ''));
	// The canvas records the scale its bitmap was last drawn at, so the test never
	// reads a half-updated frame while a zoom re-render is in flight.
	const renderedScale = () => canvas.evaluate((c: HTMLCanvasElement) => Number(c.dataset.modulePx));
	const state = async () => {
		const width = await canvas.evaluate((c: HTMLCanvasElement) => c.width);
		const cssWidth = await canvas.evaluate((c: HTMLCanvasElement) => c.style.width);
		const total = Number(((await counter.textContent()) ?? '').match(/of\s+(\d+)/)?.[1]);
		const overflow = await dialog
			.locator('.parchment')
			.evaluate((m) => m.scrollHeight - m.clientHeight);
		return { zoom: await renderedScale(), width, cssWidth, total, overflow };
	};
	const stepZoom = async (direction: 'in' | 'out') => {
		const before = await zoomValue();
		await dialog.locator(`button[aria-label="Zoom ${direction}"]`).click();
		const next = before + (direction === 'in' ? 1 : -1);
		await expect.poll(renderedScale).toBe(next);
		await expect(zoomLabel).toHaveText(new RegExp(`Zoom ${next}×`));
		await expect(counter).toBeVisible();
	};

	await expect.poll(renderedScale).toBe(3);
	const initial = await state();
	expect(initial.zoom).toBe(3);
	// Whole-pixel modules: the bitmap is an exact multiple of the zoom scale.
	expect(initial.width % initial.zoom).toBe(0);
	// The bitmap maps 1:1 to CSS pixels (device pixel ratio is 1 in this browser).
	expect(initial.cssWidth).toBe(`${initial.width}px`);
	// The whole code fits inside the dialog without scrolling.
	expect(initial.overflow).toBeLessThanOrEqual(2);

	await stepZoom('in');
	const zoomedIn = await state();
	expect(zoomedIn.zoom).toBe(4);
	expect(zoomedIn.width % zoomedIn.zoom).toBe(0);
	expect(zoomedIn.cssWidth).toBe(`${zoomedIn.width}px`);
	expect(zoomedIn.overflow).toBeLessThanOrEqual(2);

	// Zooming in further must trade payload density for more codes.
	for (let i = 0; i < 3; i++) await stepZoom('in');
	const denser = await state();
	expect(denser.zoom).toBe(7);
	expect(denser.width % denser.zoom).toBe(0);
	expect(denser.overflow).toBeLessThanOrEqual(2);
	expect(denser.total).toBeGreaterThan(initial.total);

	// Zooming back out stays on whole-pixel modules too.
	await stepZoom('out');
	const eased = await state();
	expect(eased.zoom).toBe(6);
	expect(eased.width % eased.zoom).toBe(0);
	expect(eased.overflow).toBeLessThanOrEqual(2);
	expect(eased.total).toBeGreaterThanOrEqual(initial.total);
	expect(eased.total).toBeLessThanOrEqual(denser.total);
});

test.describe('small screens', () => {
	test.use({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });

	test('uses whole-pixel modules that fill the available width', async ({ page }) => {
		await openExportDialogWithBigSheet(page);

		const canvas = page.getByRole('dialog').locator('canvas');
		await expect
			.poll(() => canvas.evaluate((c: HTMLCanvasElement) => Number(c.dataset.modulePx)))
			.toBeGreaterThanOrEqual(3);

		const metrics = await canvas.evaluate((c: HTMLCanvasElement) => {
			const frame = c.parentElement!;
			const style = getComputedStyle(frame);
			return {
				bitmap: c.width,
				cssWidth: c.getBoundingClientRect().width,
				available:
					frame.getBoundingClientRect().width -
					parseFloat(style.paddingLeft) -
					parseFloat(style.paddingRight),
				scale: Number(c.dataset.modulePx),
				dpr: window.devicePixelRatio
			};
		});

		// The bitmap is an exact whole-pixel multiple of the module scale …
		expect(metrics.bitmap % metrics.scale).toBe(0);
		// … and maps 1:1 to physical pixels.
		expect(metrics.cssWidth).toBeCloseTo(metrics.bitmap / metrics.dpr, 1);
		// It fits the frame but still fills it, rather than rendering tiny.
		expect(metrics.cssWidth).toBeLessThanOrEqual(metrics.available + 0.5);
		expect(metrics.cssWidth).toBeGreaterThan(metrics.available * 0.85);
	});
});

// Small, low-DPI windows used to push max zoom so far that the sheet was split
// into one-character chunks ("QR 1 of 1504") and the dialog overflowed vertically.
test.describe('low-DPI max zoom', () => {
	test.use({ viewport: { width: 900, height: 620 } });

	test('keeps chunks large enough and the dialog on screen at maximum zoom', async ({ page }) => {
		await openExportDialogWithBigSheet(page);

		const dialog = page.getByRole('dialog');
		const zoomLabel = dialog.getByText(/Zoom \d+×/);
		const counter = dialog.getByText(/QR \d+ of \d+/);
		const canvas = dialog.locator('canvas');
		const zoomIn = dialog.locator('button[aria-label="Zoom in"]');
		const zoomValue = async () =>
			Number(((await zoomLabel.textContent()) ?? '').replace(/\D/g, ''));

		for (let i = 0; i < 20; i++) {
			if (await zoomIn.isDisabled()) break;
			await zoomIn.click();
			await page.waitForTimeout(100);
		}
		await expect(zoomIn).toBeDisabled();

		// Wait for the last zoom's bitmap instead of reading a half-rendered frame.
		const maxZoom = await zoomValue();
		await expect
			.poll(() => canvas.evaluate((c: HTMLCanvasElement) => Number(c.dataset.modulePx)))
			.toBe(maxZoom);

		const metrics = await canvas.evaluate((c: HTMLCanvasElement) => {
			const frame = c.parentElement!;
			const style = getComputedStyle(frame);
			const modal = c.closest('.parchment') as HTMLElement;
			return {
				bitmapWidth: c.width,
				cssWidth: c.getBoundingClientRect().width,
				frameInner:
					frame.getBoundingClientRect().width -
					parseFloat(style.paddingLeft) -
					parseFloat(style.paddingRight),
				overflowX: modal.scrollWidth - modal.clientWidth,
				overflowY: modal.scrollHeight - modal.clientHeight
			};
		});
		const total = Number(((await counter.textContent()) ?? '').match(/of\s+(\d+)/)?.[1]);

		expect(metrics.bitmapWidth).toBeGreaterThan(0);
		expect(metrics.overflowX).toBeLessThanOrEqual(2);
		expect(metrics.overflowY).toBeLessThanOrEqual(2);
		expect(metrics.cssWidth).toBeLessThanOrEqual(metrics.frameInner + 0.5);
		// The one-character-chunk regression produced totals above 1000.
		expect(total).toBeGreaterThan(0);
		expect(total).toBeLessThan(500);
	});

	test('keeps the dot strip and navigation inside a narrow dialog', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await openExportDialogWithBigSheet(page);

		const dialog = page.getByRole('dialog');
		const zoomIn = dialog.locator('button[aria-label="Zoom in"]');
		for (let i = 0; i < 20; i++) {
			if (await zoomIn.isDisabled()) break;
			await zoomIn.click();
			await page.waitForTimeout(100);
		}
		await page.waitForTimeout(200);

		// This viewport produces enough chunks to show the dot strip.
		await expect(dialog.locator('.rounded-full').first()).toBeVisible();

		const metrics = await dialog.evaluate((d) => {
			const modal = d.querySelector('.parchment') as HTMLElement;
			const bounds = modal.getBoundingClientRect();
			let outside = 0;
			modal.querySelectorAll('button, .rounded-full').forEach((el) => {
				const r = (el as HTMLElement).getBoundingClientRect();
				if (r.right > bounds.right + 0.5 || r.left < bounds.left - 0.5) outside++;
			});
			return {
				outside,
				overflowX: modal.scrollWidth - modal.clientWidth,
				overflowY: modal.scrollHeight - modal.clientHeight
			};
		});

		expect(metrics.outside).toBe(0);
		expect(metrics.overflowX).toBeLessThanOrEqual(2);
		expect(metrics.overflowY).toBeLessThanOrEqual(2);
	});
});

test('import dialog opens with a camera feed area and can be closed', async ({ page }) => {
	await page.locator('header button[title="Import from QR codes"]').click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await expect(page.getByText('Import from QR codes')).toBeVisible();
	await expect(page.locator('[role="dialog"] video')).toBeVisible();

	await page.locator('[role="dialog"] button[title="Close"]').click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
});
