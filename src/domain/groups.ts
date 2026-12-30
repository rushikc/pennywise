/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {displayTag, groupKey, primaryTag, tagListStatus} from './tags';

/** How expenses are bucketed. Every screen that groups by vendor, tag or amount uses these. */
export type ExpenseGroup = {
  key: string;
  label: string;
  unlisted?: boolean;
};

export type TagLists = {tagList?: string[]; legacyTagList?: string[]};

export const vendorGroup = (expense: {vendor?: string}): ExpenseGroup => {
  const label = expense.vendor?.trim() || 'Unknown';
  return {key: label.toLowerCase(), label};
};

export const tagGroup = (
  expense: {tags?: string[]; tag?: string | null},
  lists: TagLists = {},
): ExpenseGroup => {
  const primary = primaryTag(expense);
  const unlisted = tagListStatus(primary, lists.tagList, lists.legacyTagList) === 'unlisted';
  return {
    key: groupKey(primary) || 'untagged',
    label: primary
      ? (displayTag(primary, lists.tagList, lists.legacyTagList) || primary)
      : 'Untagged',
    ...(unlisted ? {unlisted: true} : {}),
  };
};

/** Pass your share of the expense, not its original amount. */
export const costBucket = (amount: number): {key: string; label: string; shortLabel: string} => {
  if (amount <= 100) {
    return {key: 'range_0_100', label: '₹0 - ₹100', shortLabel: '₹0-₹100'};
  }
  if (amount <= 500) {
    return {key: 'range_100_500', label: '₹100 - ₹500', shortLabel: '₹100-₹500'};
  }
  if (amount <= 1000) {
    return {key: 'range_500_1000', label: '₹500 - ₹1000', shortLabel: '₹500-₹1000'};
  }
  return {key: 'range_1000_plus', label: '₹1000+', shortLabel: '₹1000+'};
};
