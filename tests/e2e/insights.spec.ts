/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import type {Page} from '@playwright/test';
import {expect, patchExpense, rowFor, test} from './fixtures';
import {E2E_NOW} from '../fixtures/constants';

const spentFor = async (page: Page, name: string): Promise<number> => {
  const card = page.locator('.budget-card').filter({has: page.locator('.budget-name', {hasText: name})});
  const text = await card.locator('.spent-amount').innerText();
  return Number(text.replace(/[^\d.]/g, ''));
};

test.describe('budget', () => {
  test('counts an expense only under the budget of its primary tag', async ({app: page, user}) => {
    await page.goto('/budget');
    await expect(page.locator('.budget-card')).toHaveCount(3);
    const food = await spentFor(page, 'Food');
    const travel = await spentFor(page, 'Travel');

    // Primary snacks (Food), extra travel must not count toward Travel.
    await patchExpense(user, 'anchor-books', {tags: ['snacks', 'travel'], tag: 'snacks'});
    await page.reload();
    await expect(page.locator('.budget-card')).toHaveCount(3);
    await expect.poll(() => spentFor(page, 'Food')).toBe(food + 899);
    expect(await spentFor(page, 'Travel')).toBe(travel);
  });
});

type SeedExpense = {
  vendor: string;
  cost: number;
  date: number;
  tags?: string[];
  paymentSource?: {kind?: string; last4?: string};
};

const seedExpenses: SeedExpense[] = JSON.parse(
  readFileSync('tests/fixtures/seed/expenses.json', 'utf8'),
);

const istDay = (ms: number): string => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(ms);

const inRange = (days: number): SeedExpense[] => {
  const startMs = E2E_NOW - days * 24 * 60 * 60 * 1000;
  const startDay = istDay(startMs);
  return seedExpenses.filter((row) => istDay(row.date) === startDay || row.date > startMs);
};

const EXCLUDED = ['loan', 'credit card repayment', 'yash'];
const matchesExcluded = (row: SeedExpense, names: string[]): boolean =>
  (row.tags || []).some((tag) => names.includes(tag.toLowerCase()));
const rupees = (amount: number): string => `₹${Math.round(amount).toLocaleString('en-IN')}`;
const sumCost = (rows: SeedExpense[]): number => rows.reduce((sum, row) => sum + Number(row.cost), 0);

test.describe('insights', () => {
  test('exports CSV with primary, extra tags and description columns', async ({app: page}) => {
    await page.goto('/stats');
    await expect(page.getByRole('button', {name: /Export CSV/})).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', {name: /Export CSV/}).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.csv$/);
    const csv = await readFile(await download.path(), 'utf8');
    const [header, ...rows] = csv.split(/\r?\n/);
    expect(header).toContain('Extra tags');
    expect(header).toContain('Description');
    const cafe = rows.find((row) => row.includes('Team lunch with the design crew'));
    expect(cafe).toBeDefined();
    expect(cafe).toContain('CITY CAFE');
    expect(cafe).toContain('office; weekend; split');
    expect(cafe).toMatch(/,food,/);
    const books = rows.find((row) => row.includes('BOOK NOOK') && row.includes('899'));
    expect(books).toContain('Untagged');
  });

  const openFilter = async (page: Page) => {
    await page.getByTestId('insights-filter-trigger').click();
    await expect(page.getByTestId('insights-filter-popup')).toBeVisible();
  };

  const applyFilter = async (page: Page) => {
    const popup = page.getByTestId('insights-filter-popup');
    await popup.getByRole('button', {name: 'Apply'}).click();
    await expect(popup).toHaveCount(0);
  };

  test('tag groups merge case variants and mark tags missing from the list', async ({app: page, isDesktop}) => {
    test.skip(isDesktop, 'The group chooser panel is the mobile layout.');
    await page.goto('/stats');
    await openFilter(page);
    const popup = page.getByTestId('insights-filter-popup');
    await popup.getByRole('tab', {name: /group by/i}).click();
    await popup.getByRole('button', {name: 'Tags', exact: true}).click();
    await applyFilter(page);
    await page.getByRole('button', {name: 'Choose groups'}).click();

    const chips = page.locator('[data-testid^="insights-chip-"]');
    await expect(chips.first()).toBeVisible();
    const pets = chips.filter({hasText: /^pets · not in list$/i});
    await expect(pets).toHaveCount(1);
    await expect(pets).toHaveClass(/selection-chip--unlisted/);
    await expect(chips.filter({hasText: /office/i})).toHaveCount(0);
    const food = page.getByTestId('insights-chip-food');
    await expect(food).toHaveText('food');
    await expect(food).not.toHaveClass(/selection-chip--unlisted/);

    const before = await pets.getAttribute('aria-pressed');
    await pets.click();
    await expect(pets).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
    await pets.click();
    await expect(pets).toHaveAttribute('aria-pressed', String(before));
  });

  test('excludes configured tags from Stats only', async ({app: page}) => {
    const thirtyDay = inRange(30);
    const withoutExcluded = rupees(sumCost(thirtyDay.filter((row) => !matchesExcluded(row, EXCLUDED))));
    const withoutLoanOnly = rupees(sumCost(thirtyDay.filter((row) => !matchesExcluded(row, ['loan', 'credit card repayment']))));

    await page.goto('/home');
    await expect(rowFor(page, 'home loan emi')).toBeVisible();
    await expect(rowFor(page, 'home loan emi')).toContainText('15000');
    await expect(rowFor(page, 'yash transfer')).toBeVisible();
    await expect(rowFor(page, 'yash transfer')).toContainText('500');

    await page.goto('/stats');
    await expect(page.getByTestId('insights-spending')).toContainText(withoutExcluded);
    const excluded = page.getByTestId('excluded-expenses');
    await expect(excluded).toBeVisible();
    await expect(excluded).toContainText('Not counted in the stats above.');
    await expect(excluded).toContainText('HOME LOAN EMI');
    await expect(excluded).toContainText('YASH TRANSFER');

    await page.goto('/setting-tags');
    const yashSwitch = page.getByRole('checkbox', {name: /exclude yash from stats/i});
    await expect(yashSwitch).toBeChecked();
    await yashSwitch.click();
    await expect(yashSwitch).not.toBeChecked();

    await page.goto('/stats');
    await expect(page.getByTestId('insights-spending')).toContainText(withoutLoanOnly);
    await expect(page.getByTestId('excluded-expenses')).toContainText('HOME LOAN EMI');
    await expect(page.getByTestId('excluded-expenses')).not.toContainText('YASH TRANSFER');
  });

  test('keeps stats unchanged when the filter popup is cancelled', async ({app: page}) => {
    await page.goto('/stats');
    const before = (await page.getByTestId('insights-spending').innerText()).replace(/\s+/g, '');
    await openFilter(page);
    await page.getByRole('tab', {name: /statistic/i}).click();
    await page.getByText('Average', {exact: true}).click();
    await page.getByRole('button', {name: 'Cancel'}).click();
    await expect(page.getByTestId('insights-filter-popup')).toHaveCount(0);
    await expect(page.getByTestId('insights-filter-trigger')).toContainText('Median');
    await expect.poll(async () => (await page.getByTestId('insights-spending').innerText()).replace(/\s+/g, '')).toBe(before);
  });

  test('applies non-contiguous months across years from the year list', async ({app: page}) => {
    const inMonth = (year: number, month: number) => seedExpenses.filter((row) => {
      const [y, m] = istDay(row.date).split('-').map(Number);
      return y === year && m === month;
    });
    const selected = [...inMonth(2026, 3), ...inMonth(2026, 5), ...inMonth(2025, 12)]
      .filter((row) => !matchesExcluded(row, EXCLUDED));
    const expected = rupees(sumCost(selected));

    await page.goto('/stats');
    await openFilter(page);
    await page.getByRole('tab', {name: /^period/i}).click();
    await page.getByRole('button', {name: 'Mar'}).click();
    await page.getByRole('button', {name: 'May'}).click();
    await page.locator('.insights-filter-year-header').click();
    await page.getByRole('option', {name: '2025'}).click();
    await page.getByRole('button', {name: 'Dec'}).click();
    await applyFilter(page);
    await expect(page.getByTestId('insights-filter-trigger')).toContainText('Dec 2025 + 2 more');
    await expect(page.getByTestId('insights-spending')).toContainText(expected);
  });

  test('picking a period clears selected months', async ({app: page}) => {
    await page.goto('/stats');
    await openFilter(page);
    await page.getByRole('button', {name: 'Mar'}).click();
    await expect(page.getByRole('button', {name: '1 Month'})).toHaveClass(/MuiChip-outlined/);
    await page.getByText('7 Days', {exact: true}).click();
    await expect(page.getByRole('button', {name: 'Mar'})).toHaveClass(/MuiChip-outlined/);
    await applyFilter(page);
    await expect(page.getByTestId('insights-filter-trigger')).toContainText('7 Days');
    await expect(page.getByTestId('insights-filter-trigger')).not.toContainText('Mar');
  });

  test('selecting months de-highlights the preset and clear restores it', async ({app: page}) => {
    await page.goto('/stats');
    await openFilter(page);
    await page.getByText('7 Days', {exact: true}).click();
    await page.getByRole('button', {name: 'Mar'}).click();
    await expect(page.getByRole('button', {name: '7 Days'})).toHaveClass(/MuiChip-outlined/);
    await expect(page.getByRole('button', {name: 'Mar'})).toHaveClass(/MuiChip-filled/);
    await page.getByRole('button', {name: 'Clear'}).click();
    await expect(page.getByRole('button', {name: '7 Days'})).toHaveClass(/MuiChip-filled/);
    await expect(page.getByRole('button', {name: 'Mar'})).toHaveClass(/MuiChip-outlined/);
  });

  test('year arrows step the month grid', async ({app: page}) => {
    await page.goto('/stats');
    await openFilter(page);
    await expect(page.locator('.insights-filter-year-header')).toContainText('2026');
    await page.getByRole('button', {name: 'Previous year'}).click();
    await expect(page.locator('.insights-filter-year-header')).toContainText('2025');
    await page.getByRole('button', {name: 'Next year'}).click();
    await expect(page.locator('.insights-filter-year-header')).toContainText('2026');
    await expect(page.getByRole('button', {name: 'Next year'})).toBeDisabled();
  });

  test('keeps the desktop popover below the trigger', async ({app: page, isDesktop}) => {
    test.skip(!isDesktop, 'desktop only');
    await page.goto('/stats');
    const trigger = page.getByTestId('insights-filter-trigger');
    await trigger.click();
    const popup = page.getByTestId('insights-filter-popup');
    await expect(popup).toBeVisible();
    const triggerBox = await trigger.boundingBox();
    const popupBox = await popup.boundingBox();
    expect(triggerBox).toBeTruthy();
    expect(popupBox).toBeTruthy();
    expect(popupBox!.y).toBeGreaterThanOrEqual(triggerBox!.y + triggerBox!.height + 8);
  });

  test('filters one payment source from the popup', async ({app: page}) => {
    const selected = inRange(30).filter((row) =>
      !matchesExcluded(row, EXCLUDED) && row.paymentSource?.last4 === '1234');
    await page.goto('/stats');
    await openFilter(page);
    await page.getByRole('tab', {name: /paid from/i}).click();
    await page.getByRole('button', {name: /Credit card ••1234/}).click();
    await applyFilter(page);
    await expect(page.getByTestId('insights-filter-trigger')).toContainText('1 card');
    await expect(page.getByTestId('insights-spending')).toContainText(rupees(sumCost(selected)));
  });

  test('opens a bottom sheet on mobile without overflowing', async ({app: page, isDesktop}) => {
    test.skip(isDesktop, 'mobile only');
    await page.goto('/stats');
    await expect(page.locator('.insights-phone-paid-from')).toHaveCount(0);
    const trigger = page.getByTestId('insights-filter-trigger');
    const nav = page.locator('.bottom-nav');
    const triggerBox = await trigger.boundingBox();
    const navBox = await nav.boundingBox();
    expect(triggerBox).toBeTruthy();
    expect(navBox).toBeTruthy();
    expect(triggerBox!.y + triggerBox!.height).toBeLessThanOrEqual(navBox!.y);
    const overflows = await page.evaluate(() => {
      const root = document.querySelector('.insights-page');
      if (!root) {
        return true;
      }
      const viewport = window.innerWidth;
      return [...root.querySelectorAll('*')].some((node) => {
        const box = node.getBoundingClientRect();
        return box.right > viewport + 1 || box.left < -1;
      });
    });
    expect(overflows).toBe(false);
    await openFilter(page);
    await expect(page.locator('.insights-filter-drawer')).toBeVisible();
    await expect(page.getByTestId('insights-filter-popup')).toHaveClass(/insights-filter-popup--phone/);
    await expect(page.getByRole('button', {name: 'Close filters'})).toBeVisible();
    await expect(page.locator('.insights-filter-footer')).toHaveCSS('position', 'sticky');
  });
});
