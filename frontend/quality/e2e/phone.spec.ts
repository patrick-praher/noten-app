import { expect, Page, test } from '@playwright/test';
import { MARCH, PAGES } from './data';

/** Controls that stick out of the screen to the right; scroll rows that are meant to scroll are left out. */
function outside(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return [...document.querySelectorAll<HTMLElement>('button, a, input, mat-select')]
      .filter((e) => !e.closest('.recent-row, .tools, app-chord-panel .chords, .cdk-overlay-container'))
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.right > width + 1;
      })
      .map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? e.tagName).trim().slice(0, 40));
  });
}

test.describe('phone', () => {
  const ready: Record<string, (page: Page) => Promise<void>> = {
    library: (p) => expect(p.locator('.grid').getByText('Marsch in D')).toBeVisible(),
    setlists: (p) => expect(p.getByText('Sommerfest')).toBeVisible(),
    setlist: (p) => expect(p.getByText('Walzer in G')).toBeVisible(),
    piece: (p) => expect(p.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('Marsch in D'),
    sheet: (p) => expect(p.locator('.page-badge')).toBeVisible(),
    chords: (p) => expect(p.getByText('Über die Wiesen')).toBeVisible(),
    editor: (p) => expect(p.getByLabel('Lied mit Akkorden')).toBeVisible(),
    extract: (p) => expect(p.getByRole('button', { name: 'Seite 3', exact: true })).toBeVisible(),
  };

  for (const [name, path] of Object.entries(PAGES)) {
    test(`${name}: nothing sticks out of the screen`, async ({ page }) => {
      await page.goto(path);
      await ready[name](page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(412);
      expect(await outside(page)).toEqual([]);
    });
  }

  test('library filters fold out', async ({ page }) => {
    await page.goto(PAGES['library']);
    await expect(page.getByRole('combobox', { name: 'Art' })).toBeHidden();
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(page.getByRole('combobox', { name: 'Art' })).toBeInViewport();
  });

  test('saving a piece stays reachable', async ({ page }) => {
    await page.goto(`/pieces/${MARCH}`);
    await page.getByRole('textbox', { name: 'Untertitel' }).fill('Trio');
    await expect(page.getByRole('button', { name: 'Speichern' })).toBeInViewport();
  });

  test('viewer tools can be reached by swiping', async ({ page }) => {
    await page.goto(PAGES['sheet']);
    await expect(page.locator('.page-badge')).toBeVisible();
    await page.locator('.stage').click({ position: { x: 206, y: 450 } });
    const settings = page.getByRole('button', { name: 'Pedal & Einstellungen' });
    await settings.scrollIntoViewIfNeeded();
    await expect(settings).toBeInViewport();
    await expect(page.getByText('Marsch in D').first()).toBeInViewport();
  });
});
