/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {applyHomeFilter, expect, openHomeFilter, rowFor, test} from './fixtures';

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

    await openHomeFilter(page);
    await page.getByRole('tab', {name: /paid from/i}).click();
    await page.getByRole('button', {name: /Credit card ••1234/}).click();
    await applyHomeFilter(page);
    await expect(rowFor(page, 'city cafe')).toBeVisible();
    await expect(rowFor(page, 'book nook')).toHaveCount(0);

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
