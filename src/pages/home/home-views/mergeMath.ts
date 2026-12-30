/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {Expense} from '../../../Types';
import {normalizeShare, roundMoney, shareOf, signedYourCost} from '../../../domain/share';

export const signedExpenseTotal = (expenses: Pick<Expense, 'cost' | 'costType'>[]): number => {
  return expenses.reduce((sum, exp) => {
    return sum + (exp.costType === 'debit' ? -exp.cost : exp.cost);
  }, 0);
};

export const mergedCostAndType = (total: number): {cost: number; costType: Expense['costType']} => {
  return {
    cost: Math.abs(total),
    costType: total < 0 ? 'debit' : 'credit',
  };
};

/**
 * The share that keeps the "your share" total unchanged after merging.
 * `exact` is false when no share from 0 to 1 can, and the full amount is suggested instead.
 */
export const mergedShare = (
  expenses: Pick<Expense, 'cost' | 'costType' | 'share'>[],
): {share: number; exact: boolean} => {
  const first = expenses[0] ? shareOf(expenses[0]) : 1;
  if (expenses.every((expense) => shareOf(expense) === first)) {
    return {share: first, exact: true};
  }
  const total = roundMoney(signedExpenseTotal(expenses));
  const yours = roundMoney(expenses.reduce((sum, expense) => sum + signedYourCost(expense), 0));
  if (total === 0) {
    return {share: 1, exact: yours === 0};
  }
  const ratio = yours / total;
  if (ratio < 0 || ratio > 1) {
    return {share: 1, exact: false};
  }
  return {share: normalizeShare(ratio) ?? 1, exact: true};
};
