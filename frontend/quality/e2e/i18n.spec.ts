import { expect, test } from '@playwright/test';
import { PAGES } from './data';

test.describe('languages', () => {
  test.describe('German browser', () => {
    test.use({ locale: 'de-AT' });
    test('shows German', async ({ page }) => {
      await page.goto(PAGES['library']);
      await expect(page.getByRole('link', { name: 'Bibliothek' })).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', 'de');
      await expect(page.getByText('3 Stücke')).toBeVisible();
    });
  });

  test.describe('other browser languages', () => {
    test.use({ locale: 'fr-FR' });
    test('fall back to English, and the choice is kept', async ({ page }) => {
      await page.goto(PAGES['setlist']);
      await expect(page.getByText('3 pieces')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');

      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('menuitemradio', { name: 'Deutsch' }).click();
      await expect(page.getByText('3 Stücke')).toBeVisible(); // reloaded in German
      await page.goto(PAGES['library']);
      await expect(page.getByRole('link', { name: 'Bibliothek' })).toBeVisible();
    });
  });
});

test.describe('labels with values', () => {
  test.use({ locale: 'de-AT' });
  // labels with a placeholder are built in code: a translated attribute with {{ }} stays empty
  test('reach screen readers', async ({ page }) => {
    await page.goto(PAGES['setlist']);
    await expect(page.getByRole('button', { name: 'Walzer in G spielen (ab hier)' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Notiz zu Sommerweg' })).toHaveValue('nur 2 Strophen');
    await page.goto(PAGES['library']);
    await expect(page.getByRole('link', { name: 'Marsch in D bearbeiten' })).toBeVisible();
  });
});
