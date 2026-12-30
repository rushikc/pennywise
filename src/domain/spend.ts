/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

/**
 * The only place that adds expense money up. Totals count your share of each expense,
 * so new screens should call these instead of summing `cost`.
 */

import {splitForStats} from './exclusion';
import type {ExpenseGroup} from './groups';
import {type DateBound, inDateRanges} from './dateRanges';
import {matchesPaymentSourceFilter, type PaymentSource} from './paymentSource';
import {yourCost} from './share';

type Money = {cost: number; share?: number; costType?: string};

type Selectable = {
  date: number;
  tags?: string[];
  tag?: string | null;
  paymentSource?: PaymentSource;
};

export type StatsSelection = {
  excludedTags?: string[];
  /** Omit to keep every date. An empty list keeps none. */
  ranges?: DateBound[];
  /** Empty means every payment source. */
  paymentSourceKeys?: string[];
};

/**
 * The expenses a screen's figures are built from. `excluded` holds the in-range expenses
 * left out by excluded tags, whatever their payment source.
 */
export const selectStatsExpenses = <T extends Selectable>(
  expenses: T[],
  {excludedTags = [], ranges, paymentSourceKeys = []}: StatsSelection = {},
): {included: T[]; excluded: T[]} => {
  const dated = ranges
    ? expenses.filter((expense) => inDateRanges(expense.date, ranges))
    : expenses;
  const {included, excluded} = splitForStats(dated, excludedTags);
  return {
    included: included.filter((expense) => matchesPaymentSourceFilter(expense.paymentSource, paymentSourceKeys)),
    excluded,
  };
};

/** Calendar month in the device's time zone. `month` is 0 for January. */
export const expensesInMonth = <T extends {date: number}>(expenses: T[], year: number, month: number): T[] => {
  return expenses.filter((expense) => {
    const date = new Date(expense.date);
    return date.getFullYear() === year && date.getMonth() === month;
  });
};

export const sumSpend = (expenses: Money[]): number => {
  return expenses.reduce((sum, expense) => sum + yourCost(expense), 0);
};

export const spentAndReceived = <T extends Money>(
  expenses: T[],
): {debits: T[]; credits: T[]; spent: number; received: number} => {
  const debits = expenses.filter((expense) => expense.costType === 'debit');
  const credits = expenses.filter((expense) => expense.costType === 'credit');
  return {debits, credits, spent: sumSpend(debits), received: sumSpend(credits)};
};

export type GroupTotal = ExpenseGroup & {amount: number; count: number};

/** Totals per group, in first-seen order. A group keeps the label it was first seen with. */
export const totalsBy = <T extends Money>(
  expenses: T[],
  groupOf: (expense: T) => ExpenseGroup,
): GroupTotal[] => {
  const groups = new Map<string, GroupTotal>();
  expenses.forEach((expense) => {
    const group = groupOf(expense);
    const current = groups.get(group.key) || {...group, amount: 0, count: 0};
    current.amount += yourCost(expense);
    current.count += 1;
    groups.set(group.key, current);
  });
  return Array.from(groups.values());
};
