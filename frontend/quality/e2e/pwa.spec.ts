import { chromium, expect, test } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test.describe('installable app', () => {
  test('has a complete manifest with icons', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.locator('link[rel=manifest]').getAttribute('href');
    const manifest = await (await request.get(`/${href}`)).json();
    expect(manifest).toMatchObject({ name: 'Notenbank', start_url: '/', display: 'fullscreen' });

    const sizes: string[] = [];
    for (const icon of manifest.icons) {
      const res = await request.get(`/${icon.src}`);
      expect(res.headers()['content-type']).toBe('image/png');
      const png = await res.body();
      // the PNG header holds width and height: they must match what the manifest claims
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
      sizes.push(`${icon.sizes} ${icon.purpose}`);
    }
    expect(sizes).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
  });

  test('Chrome sees nothing that prevents installing it', async ({ baseURL }) => {
    // test contexts are incognito, where Chrome never offers to install: use a real profile
    const profile = mkdtempSync(join(tmpdir(), 'notenbank-pwa-'));
    const context = await chromium.launchPersistentContext(profile, { channel: 'chrome' });
    try {
      const page = await context.newPage();
      await page.goto(baseURL!);
      await page.evaluate(() => navigator.serviceWorker.ready);
      const cdp = await context.newCDPSession(page);
      const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
      expect(installabilityErrors).toEqual([]);
    } finally {
      await context.close();
      rmSync(profile, { recursive: true, force: true });
    }
  });


  test('opens without network once it was loaded', async ({ page, context }) => {
    await page.goto('/setlists');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); // now controlled by the service worker
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.setOffline(true);
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Bibliothek' })).toBeVisible();
    await context.setOffline(false);
  });
});
