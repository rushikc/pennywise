/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {BudgetProgress, Expense} from '../../Types';
import {tagGroup, type TagLists} from '../../domain/groups';
import {expensesInMonth, selectStatsExpenses, spentAndReceived, totalsBy} from '../../domain/spend';
import {DateRange} from '../dataValidations';
import {formatVendorName} from '../../utility/utility';

export interface VendorTotal {
  label: string;
  amount: number;
}

export interface TagShare {
  label: string;
  percent: number;
  unlisted?: boolean;
}

export interface DashboardSummary {
  spent: number;
  received: number;
  topVendors: VendorTotal[];
  tags: TagShare[];
}

export const displayVendorName = (vendor: string): string => {
  const formatted = formatVendorName(vendor);
  if (Array.isArray(formatted) && formatted[0]) {
    return formatted[0];
  }
  return vendor || 'Unknown';
};

export const currentMonthExpenses = (expenses: Expense[], now = new Date()): Expense[] => {
  return expensesInMonth(expenses, now.getFullYear(), now.getMonth());
};

export const summarizeMonth = (
  expenses: Expense[],
  lists: TagLists = {},
  excludedTags: string[] = [],
): DashboardSummary => {
  const {included} = selectStatsExpenses(expenses, {excludedTags});
  const {debits, spent, received} = spentAndReceived(included);

  const topVendors = totalsBy(debits, (expense) => {
    const label = displayVendorName(expense.vendor);
    return {key: label.toLowerCase(), label};
  })
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map(({label, amount}) => ({label, amount}));

  const tags = totalsBy(debits, (expense) => tagGroup(expense, lists))
    .map((item) => ({
      label: item.label,
      percent: spent > 0 ? Math.round((item.amount / spent) * 100) : 0,
      ...(item.unlisted ? {unlisted: true} : {}),
    }))
    .sort((a, b) => b.percent - a.percent);

  return {spent, received, topVendors, tags};
};

const RANGE_DAYS: Record<DateRange, number> = {
  '1d': 1,
  '7d': 7,
  '14d': 14,
  '30d': 30,
  '60d': 60,
  '90d': 90,
  '180d': 180,
  '366d': 366,
  '732d': 732,
  '1800d': 1800,
};

export interface RangeStats {
  spent: number;
  received: number;
  net: number;
  count: number;
  avgPerDay: number;
}

export const daysForRange = (range: DateRange): number => RANGE_DAYS[range] ?? 1;

/** `count` covers every listed expense; the money figures skip excluded tags. */
export const rangeStats = (expenses: Expense[], days: number, excludedTags: string[] = []): RangeStats => {
  const summary = summarizeMonth(expenses, {}, excludedTags);
  const safeDays = days > 0 ? days : 1;
  return {
    spent: summary.spent,
    received: summary.received,
    net: summary.received - summary.spent,
    count: expenses.length,
    avgPerDay: summary.spent / safeDays,
  };
};

export const budgetAlerts = (progress: BudgetProgress[]): BudgetProgress[] => {
  return progress.filter((item) => item.percentage >= 80);
};
