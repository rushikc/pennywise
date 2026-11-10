/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {expect, rowFor, test} from './fixtures';

test.describe('payment source', () => {
  test('shows Paid from in details, a desktop chip, and a nickname from Settings', async ({
    app: page,
    isDesktop,
  }) => {
    const cafe = rowFor(page, 'city cafe');
    if (isDesktop) {
      await expect(cafe.getByTestId('paid-from-chip')).toContainText('••1234');
    } else {
      await expect(cafe.getByTestId('paid-from-chip')).toHaveCount(0);
    }

    await cafe.click();
    await expect(page.getByTestId('paid-from')).toContainText('Paid from Credit card ••1234');
    await page.getByRole('button', {name: 'Close'}).click();

    if (isDesktop) {
      await page.getByTestId('home-paid-from').click();
      await page.locator('.ant-select-item-option', {hasText: 'Credit card ••1234'}).click();
      await page.keyboard.press('Escape');
      await expect(rowFor(page, 'city cafe')).toBeVisible();
      await expect(rowFor(page, 'book nook')).toHaveCount(0);
    } else {
      await page.getByRole('button', {name: 'Filter'}).click();
      await page.locator('.home-options-panel').getByText('Credit card ••1234').click();
      await page.locator('.home-options-panel .close-button').click();
      await expect(rowFor(page, 'city cafe')).toBeVisible();
      await expect(rowFor(page, 'book nook')).toHaveCount(0);
    }

    await page.goto('/setting-payment-sources');
    await page.getByText('Credit card ••1234').click();
    await page.getByTestId('payment-source-nickname').fill('Regalia');
    await page.getByTestId('payment-source-nickname-save').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Credit card ••1234 (Regalia)')).toBeVisible();
    await page.goto('/home');
    await rowFor(page, 'city cafe').click();
    await expect(page.getByTestId('paid-from')).toContainText('(Regalia)');
  });
});
