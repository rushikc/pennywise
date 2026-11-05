/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {E2E_NOW} from '../fixtures/constants';
import {adminDb} from '../fixtures/seedEmulator';
import {expect, rowFor, test} from './fixtures';

const EXPENSE_ID = 'bracketed-upi';
const VENDOR_TAG_ID = 'vt-bracketed-upi';

function runMaintenance(script: string, email: string): void {
  const result = spawnSync(
    process.execPath,
    [path.resolve('scripts/maintenance', script), '--email', email, '--apply'],
    {env: process.env, encoding: 'utf8'},
  );
  if (result.status !== 0) {
    throw new Error(`${script} failed: ${result.stderr || result.stdout}`);
  }
}

test.describe('vendor retag maintenance', () => {
  test('normalises a bracketed vendor and shows its vendorTag after reload all', async ({app: page, user}) => {
    await adminDb().doc(`users/${user.uid}/expense/${EXPENSE_ID}`).set({
      id: EXPENSE_ID,
      mailId: EXPENSE_ID,
      vendor: '(JOHN DOE) ****1234@ybl',
      cost: 250,
      costType: 'debit',
      type: 'upi',
      date: E2E_NOW,
      modifiedDate: E2E_NOW,
      user: 'e2e',
      operation: 'add',
      tags: [],
      tag: null,
    });
    await adminDb().doc(`users/${user.uid}/vendorTag/${VENDOR_TAG_ID}`).set({
      vendor: 'JOHN DOE JOHNDOE12@okaxis',
      tag: 'food',
      date: E2E_NOW,
    });

    runMaintenance('normalizeVendors.js', user.email);
    runMaintenance('retagUntagged.js', user.email);

    await page.goto('/reload-expense');
    await page.getByRole('button', {name: 'Reload all data'}).click();
    await expect(page.getByText('All data reloaded successfully.')).toBeVisible();
    await page.getByRole('button', {name: 'Home'}).click();
    const row = rowFor(page, 'john doe');
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('vendor-name')).toHaveText('john doe');
    await expect(row).toContainText('food');
  });
});
