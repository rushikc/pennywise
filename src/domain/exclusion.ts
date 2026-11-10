/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {TagConfig} from '../Types';
import {readTags, sameTag} from './tags';

export const DEFAULT_EXCLUDED_TAGS = ['loan', 'credit card repayment', 'yash'];

const ENSURED_TAG_LIST = ['loan', 'credit card repayment'];

type Tagged = {
  tags?: string[];
  tag?: string | null;
};

const asStringList = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((item): item is string => typeof item === 'string');
};

export const normalizeExcludedTags = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_EXCLUDED_TAGS];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      continue;
    }
    const trimmed = item.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(trimmed);
  }
  return result;
};

export const ensureStatsTagList = (tagList: string[]): string[] => {
  const next = [...tagList];
  for (const name of ENSURED_TAG_LIST) {
    if (!next.some((item) => sameTag(item, name))) {
      next.push(name);
    }
  }
  return next;
};

export const resolveTagConfig = (raw: {
  tagList?: unknown;
  legacyTagList?: unknown;
  excludedTags?: unknown;
} | null | undefined): TagConfig => ({
  tagList: ensureStatsTagList(asStringList(raw?.tagList)),
  legacyTagList: asStringList(raw?.legacyTagList),
  excludedTags: normalizeExcludedTags(raw?.excludedTags),
});

export const isExcludedFromStats = (expense: Tagged, excludedTags: string[]): boolean => {
  if (excludedTags.length === 0) {
    return false;
  }
  const tags = readTags(expense);
  return tags.some((tag) => excludedTags.some((excluded) => sameTag(tag, excluded)));
};

export const splitForStats = <T extends Tagged>(
  expenses: T[],
  excludedTags: string[],
): {included: T[]; excluded: T[]} => {
  const included: T[] = [];
  const excluded: T[] = [];
  expenses.forEach((expense) => {
    if (isExcludedFromStats(expense, excludedTags)) {
      excluded.push(expense);
    } else {
      included.push(expense);
    }
  });
  return {included, excluded};
};

export const attributedExcludedTag = (expense: Tagged, excludedTags: string[]): string | null => {
  const tags = readTags(expense);
  for (const excluded of excludedTags) {
    if (tags.some((tag) => sameTag(tag, excluded))) {
      return excluded;
    }
  }
  return null;
};

export type ExcludedTagSubtotal = {
  tag: string;
  count: number;
  debit: number;
  credit: number;
};

export type ExcludedSummary = {
  count: number;
  debitTotal: number;
  creditTotal: number;
  byTag: ExcludedTagSubtotal[];
};

const addCost = (expense: {cost: number; costType?: string}): {debit: number; credit: number} => {
  const cost = Number(expense.cost) || 0;
  if (expense.costType === 'credit') {
    return {debit: 0, credit: cost};
  }
  return {debit: cost, credit: 0};
};

export const summarizeExcluded = (
  excluded: Array<Tagged & {cost: number; costType?: string}>,
  excludedTags: string[],
): ExcludedSummary => {
  const buckets = new Map<string, ExcludedTagSubtotal>();
  excludedTags.forEach((tag) => {
    buckets.set(tag.toLowerCase(), {tag, count: 0, debit: 0, credit: 0});
  });

  let debitTotal = 0;
  let creditTotal = 0;
  excluded.forEach((expense) => {
    const {debit, credit} = addCost(expense);
    debitTotal += debit;
    creditTotal += credit;
    const attributed = attributedExcludedTag(expense, excludedTags);
    if (!attributed) {
      return;
    }
    const key = attributed.toLowerCase();
    const current = buckets.get(key) || {tag: attributed, count: 0, debit: 0, credit: 0};
    current.count += 1;
    current.debit += debit;
    current.credit += credit;
    buckets.set(key, current);
  });

  return {
    count: excluded.length,
    debitTotal,
    creditTotal,
    byTag: excludedTags.flatMap((tag) => {
      const item = buckets.get(tag.toLowerCase());
      return item && item.count > 0 ? [item] : [];
    }),
  };
};
