import { expect, Page, test } from '@playwright/test';
import { PAGES } from './data';

/** NFR-2: every control at least 48 × 48 CSS px (Material's invisible touch areas count). */
async function smallTargets(page: Page): Promise<string[]> {
  // menus and panels grow while they open: measure them once they are settled
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
  await page.addScriptTag({ path: 'quality/touch-targets.js' });
  return page.evaluate(() => (window as unknown as { smallTouchTargets(): string[] }).smallTouchTargets());
}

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

test.describe('touch targets', () => {
  for (const [name, path] of Object.entries(PAGES)) {
    test(name, async ({ page }) => {
      await page.goto(path);
      await ready[name](page);
      expect(await smallTargets(page)).toEqual([]);
    });
  }

  test('library selection and bulk edit', async ({ page }) => {
    await page.goto(PAGES['library']);
    await page.getByRole('button', { name: 'Auswählen' }).click();
    await page.getByRole('button', { name: 'Marsch in D' }).click();
    expect(await smallTargets(page)).toEqual([]);
    await page.locator('.selection-bar').getByRole('button', { name: 'Bearbeiten' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('library collections', async ({ page }) => {
    await page.goto(PAGES['library']);
    await expect(page.getByRole('heading', { name: 'Zuletzt gespielt' })).toBeVisible();
    await page.getByRole('button', { name: 'Sommerfest-Lieder' }).click();
    await page.getByRole('button', { name: 'Sammlung Sommerfest-Lieder bearbeiten' }).click();
    await expect(page.getByRole('menuitem', { name: 'Umbenennen' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('sheet viewer bar and settings', async ({ page }) => {
    await page.goto(PAGES['sheet']);
    await ready['sheet'](page);
    await page.locator('.stage').tap({ position: { x: 400, y: 300 } }); // the middle shows the bar
    await page.getByRole('button', { name: 'Pedal & Einstellungen' }).click();
    await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('bookmarks and jump marks panel', async ({ page }) => {
    await page.goto(PAGES['sheet']);
    await ready['sheet'](page);
    await page.locator('.stage').tap({ position: { x: 400, y: 300 } });
    await page.getByRole('button', { name: 'Lesezeichen & Sprünge' }).click();
    await expect(page.getByRole('heading', { name: 'Lesezeichen & Sprünge' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: 'Sprungmarke setzen' }).click();
    await expect(page.getByText('Tippe auf die Stelle mit dem Sprungzeichen')).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('play-along panel', async ({ page }) => {
    await page.goto(PAGES['sheet']);
    await ready['sheet'](page);
    await page.locator('.stage').tap({ position: { x: 400, y: 300 } });
    await page.getByRole('button', { name: 'Mitspielen' }).click();
    await expect(page.getByRole('heading', { name: 'Mitspielen' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('radio', { name: /Vorbild/ }).click();
    await expect(page.getByRole('button', { name: 'Video laden' })).toBeVisible(); // nothing from YouTube before this
    expect(await page.locator('app-play-along iframe').count()).toBe(0);
    expect(await smallTargets(page)).toEqual([]);
  });

  test('band mode dialog and remote page', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Band-Modus' }).click();
    await expect(page.getByRole('button', { name: 'Session leiten' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.goto('/band/ABC234');
    await expect(page.getByRole('button', { name: 'Noten mitlesen' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('offline toggle on a piece', async ({ page }) => {
    await page.goto('/pieces/00000000-0000-4000-8000-000000000001');
    const toggle = page.getByRole('switch', { name: 'Offline verfügbar' });
    await expect(toggle).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await toggle.click();
    await expect(page.getByText('geht jetzt auch ohne Internet')).toBeVisible();
    await expect(toggle).toBeChecked();
  });

  test('drawing tools', async ({ page }) => {
    await page.goto(PAGES['sheet']);
    await ready['sheet'](page);
    await page.locator('.stage').tap({ position: { x: 400, y: 300 } });
    await page.getByRole('button', { name: 'Anmerkungen zeichnen' }).click();
    const tools = page.getByRole('toolbar', { name: 'Zeichenwerkzeuge' });
    await expect(tools).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await tools.getByRole('button', { name: 'Ebenen' }).click();
    await expect(page.getByRole('menuitem', { name: 'Ebene hinzufügen' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('tuner dialog', async ({ page }) => {
    await page.goto(PAGES['library']);
    await page.getByRole('button', { name: 'Stimmgerät' }).click();
    await expect(page.getByRole('heading', { name: 'Stimmgerät' })).toBeVisible();
    // no microphone in the test browser: the message or the waiting gauge, never an error
    await expect(page.getByText(/Mikrofon|Spiel einen Ton/)).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
  });

  test('metronome panel and indicator', async ({ page }) => {
    await page.goto(PAGES['sheet']);
    await ready['sheet'](page);
    await page.locator('.stage').tap({ position: { x: 400, y: 300 } });
    await page.getByRole('button', { name: 'Metronom', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Metronom' })).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByRole('button', { name: 'Start' }).click();
    await page.locator('app-metronome-panel').getByRole('button', { name: 'Schließen' }).click();
    await expect(page.getByRole('button', { name: /^Metronom \d+ BPM/ })).toBeVisible();
  });

  test('auto-scroll controls', async ({ page }) => {
    await page.goto(PAGES['chords']);
    await ready['chords'](page);
    await page.getByRole('button', { name: 'Automatisch scrollen' }).click();
    const bar = page.getByRole('toolbar', { name: 'Automatisch scrollen' });
    await expect(bar).toBeVisible();
    expect(await smallTargets(page)).toEqual([]);
    await bar.getByRole('button', { name: 'Pause' }).click();
    await expect(bar.getByRole('button', { name: 'Weiter scrollen' })).toBeVisible();
    await bar.getByRole('button', { name: 'Automatisch scrollen beenden' }).click();
    await expect(bar).toBeHidden();
  });

  test('chord viewer menus and diagrams', async ({ page }) => {
    await page.goto(PAGES['chords']);
    await ready['chords'](page);
    await page.getByRole('button', { name: 'Darstellung' }).click();
    expect(await smallTargets(page)).toEqual([]);
  });
});
