/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

/**
 * `share` is the part of an expense that is yours, from 0 to 1. A missing value means 1, and 1 is never stored.
 * `cost` always stays the original amount; use `yourCost` for anything that adds money up.
 */

type Costed = {cost: number; share?: number; costType?: string};

const SCALE = 1e6;

const roundShare = (value: number): number => Math.round(value * SCALE) / SCALE;

export const roundMoney = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

/** The value to store: a number below 1, or undefined for a full or invalid share. */
export const normalizeShare = (raw: unknown): number | undefined => {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 1) {
    return undefined;
  }
  const rounded = roundShare(raw);
  return rounded < 1 ? rounded : undefined;
};

export const shareOf = (expense: {share?: number}): number => normalizeShare(expense.share) ?? 1;

export const yourCost = (expense: Costed): number => {
  const cost = Number(expense.cost) || 0;
  const share = normalizeShare(expense.share);
  return share === undefined ? cost : roundMoney(cost * share);
};

/** Debits are negative, credits positive. */
export const signedYourCost = (expense: Costed): number => {
  return expense.costType === 'debit' ? -yourCost(expense) : yourCost(expense);
};

/** Reads a share typed by the user. Blank means the full amount; null means the text is not a share. */
export const parseShare = (text: string): number | null => {
  if (!text.trim()) {
    return 1;
  }
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    return null;
  }
  return roundShare(value);
};

export const shareText = (share: number | undefined): string => {
  const stored = normalizeShare(share);
  return stored === undefined ? '' : String(stored);
};

export const formatMoney = (amount: number): string => {
  return `₹${roundMoney(amount).toLocaleString('en-IN', {maximumFractionDigits: 2})}`;
};
