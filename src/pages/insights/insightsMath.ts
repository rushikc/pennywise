/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import dayjs, {Dayjs} from 'dayjs';
import type {CalculationOption, DateRange, GroupByOption} from '../dataValidations';
import {displayTag, groupKey, primaryTag, tagListStatus} from '../../domain/tags';
import {
  calendarDayCount,
  calendarMonthCount,
  DEFAULT_INSIGHTS_FILTER,
  filterExpensesByRanges,
  inDateRanges,
  InsightsFilter,
  istMidnight,
  istParts,
  MONTH_SHORT,
  resolveComparisonRanges,
  resolveDateRanges,
} from '../../domain/insightsFilter';
import {
  formatPaidFrom,
  paymentSourceKey,
  type PaymentSource,
  type PaymentSourceCatalogEntry,
} from '../../domain/paymentSource';

export interface InsightExpense {
  cost: number;
  date: number;
  vendor: string;
  tag?: string | null;
  tags?: string[];
  description?: string;
  paymentSource?: PaymentSource;
}

export interface VendorRow {
  vendor: string;
  count: number;
  spent: number;
}

export const sumCost = (expenses: Pick<InsightExpense, 'cost'>[]): number => {
  return expenses.reduce((sum, expense) => sum + Number(expense.cost), 0);
};

export const formatInr = (amount: number): string => {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
};

export const rangeDayCount = (
  range: DateRange,
  expenses: Pick<InsightExpense, 'date'>[],
  now: Dayjs = dayjs(),
): number => {
  return calendarDayCount({...DEFAULT_INSIGHTS_FILTER, period: range}, now.valueOf(), expenses);
};

export const rangeMonthCount = (
  range: DateRange,
  expenses: Pick<InsightExpense, 'date'>[],
  now: Dayjs = dayjs(),
): number => {
  return calendarMonthCount({...DEFAULT_INSIGHTS_FILTER, period: range}, now.valueOf(), expenses);
};

export const expensesInRange = <T extends Pick<InsightExpense, 'date'>>(
  expenses: T[],
  range: DateRange,
  now: Dayjs = dayjs(),
): T[] => {
  return filterExpensesByRanges(
    expenses,
    resolveDateRanges({...DEFAULT_INSIGHTS_FILTER, period: range}, now.valueOf()),
  );
};

export const expensesForFilter = <T extends Pick<InsightExpense, 'date'>>(
  expenses: T[],
  filter: InsightsFilter,
  nowMs: number = Date.now(),
): T[] => {
  return filterExpensesByRanges(expenses, resolveDateRanges(filter, nowMs));
};

const median = (values: number[]): number => {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const totalsBy = (expenses: InsightExpense[], keyOf: (expense: InsightExpense) => string): number[] => {
  const buckets = new Map<string, number>();
  expenses.forEach((expense) => {
    const key = keyOf(expense);
    buckets.set(key, (buckets.get(key) || 0) + Number(expense.cost));
  });
  return Array.from(buckets.values());
};

const asFilter = (range: DateRange | InsightsFilter): InsightsFilter => {
  return typeof range === 'string' ? {...DEFAULT_INSIGHTS_FILTER, period: range} : range;
};

export const dailyFigure = (
  expenses: InsightExpense[],
  range: DateRange | InsightsFilter,
  calculation: CalculationOption,
  now: Dayjs = dayjs(),
): number => {
  if (expenses.length === 0) {
    return 0;
  }
  if (calculation === 'median') {
    return median(totalsBy(expenses, (expense) => {
      const parts = istParts(expense.date);
      return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
    }));
  }
  return sumCost(expenses) / calendarDayCount(asFilter(range), now.valueOf(), expenses);
};

export const monthlyFigure = (
  expenses: InsightExpense[],
  range: DateRange | InsightsFilter,
  calculation: CalculationOption,
  now: Dayjs = dayjs(),
): number => {
  if (expenses.length === 0) {
    return 0;
  }
  if (calculation === 'median') {
    return median(totalsBy(expenses, (expense) => {
      const parts = istParts(expense.date);
      return `${parts.year}-${String(parts.month).padStart(2, '0')}`;
    }));
  }
  return sumCost(expenses) / calendarMonthCount(asFilter(range), now.valueOf(), expenses);
};

export const periodChange = (
  expenses: InsightExpense[],
  range: DateRange | InsightsFilter,
  now: Dayjs = dayjs(),
): {label: string; percent: number | null} => {
  const filter = asFilter(range);
  const nowMs = now.valueOf();
  const currentRanges = resolveDateRanges(filter, nowMs);
  const previousRanges = resolveComparisonRanges(filter, nowMs);
  const current = sumCost(filterExpensesByRanges(expenses, currentRanges));
  const previous = sumCost(filterExpensesByRanges(expenses, previousRanges));
  if (filter.dateMode === 'months') {
    return {
      label: 'vs prior year',
      percent: previous === 0 ? null : ((current - previous) / previous) * 100,
    };
  }
  const nowParts = istParts(nowMs);
  const startParts = istParts(currentRanges[0]?.start ?? nowMs);
  const currentMonth = MONTH_SHORT[nowParts.month - 1];
  const previousMonth = MONTH_SHORT[startParts.month - 1];
  return {
    label: currentMonth === previousMonth ? 'vs prior' : `${currentMonth} vs ${previousMonth}`,
    percent: previous === 0 ? null : ((current - previous) / previous) * 100,
  };
};

export const topVendors = (expenses: InsightExpense[]): VendorRow[] => {
  const rows = new Map<string, VendorRow>();
  expenses.forEach((expense) => {
    const vendor = expense.vendor?.trim() || 'Unknown';
    const current = rows.get(vendor) || {vendor, count: 0, spent: 0};
    current.count += 1;
    current.spent += Number(expense.cost);
    rows.set(vendor, current);
  });
  return Array.from(rows.values()).sort((a, b) => b.spent - a.spent);
};

const costRange = (cost: number): string => {
  if (cost <= 100) return '₹0-₹100';
  if (cost <= 500) return '₹100-₹500';
  if (cost <= 1000) return '₹500-₹1000';
  return '₹1000+';
};

export const distributionSlices = (
  expenses: InsightExpense[],
  groupBy: GroupByOption,
  lists: {tagList?: string[]; legacyTagList?: string[]} = {},
): {name: string; value: number; unlisted?: boolean}[] => {
  const groups = new Map<string, {name: string; value: number; unlisted?: boolean}>();
  expenses.forEach((expense) => {
    let key = '';
    let name = '';
    let unlisted = false;
    if (groupBy === 'vendor') {
      key = (expense.vendor || 'Unknown').toLowerCase();
      name = expense.vendor || 'Unknown';
    } else if (groupBy === 'tags') {
      const primary = primaryTag(expense);
      key = groupKey(primary) || 'untagged';
      name = primary
        ? (displayTag(primary, lists.tagList, lists.legacyTagList) || primary)
        : 'Untagged';
      unlisted = tagListStatus(primary, lists.tagList, lists.legacyTagList) === 'unlisted';
    } else if (groupBy === 'cost') {
      name = costRange(Number(expense.cost));
      key = name;
    } else {
      const parts = istParts(expense.date);
      name = `${parts.day} ${MONTH_SHORT[parts.month - 1]}`;
      key = name;
    }
    const current = groups.get(key);
    groups.set(key, {
      name: current?.name || name,
      value: (current?.value || 0) + Number(expense.cost),
      ...(unlisted || current?.unlisted ? {unlisted: true} : {}),
    });
  });
  return Array.from(groups.values()).sort((a, b) => b.value - a.value);
};

export type TrendPoint = {date: string; total: number | null};

const DAY_MS = 24 * 60 * 60 * 1000;

const dayKey = (parts: {year: number; month: number; day: number}): string => {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
};

const spendByDay = (
  expenses: InsightExpense[],
  ranges: {start: number; end: number}[],
): Map<string, number> => {
  const days = new Map<string, number>();
  expenses.forEach((expense) => {
    if (ranges.length > 0 && !inDateRanges(expense.date, ranges)) {
      return;
    }
    const key = dayKey(istParts(expense.date));
    days.set(key, (days.get(key) || 0) + Number(expense.cost));
  });
  return days;
};

const fillRangeDays = (
  range: {start: number; end: number},
  spent: Map<string, number>,
): TrendPoint[] => {
  const first = istParts(range.start);
  let ts = istMidnight(first.year, first.month, first.day);
  const points: TrendPoint[] = [];
  while (ts <= range.end) {
    const parts = istParts(ts);
    points.push({
      date: `${parts.day} ${MONTH_SHORT[parts.month - 1]}`,
      total: spent.get(dayKey(parts)) || 0,
    });
    ts += DAY_MS;
  }
  return points;
};

export const dailyTrend = (
  expenses: InsightExpense[],
  ranges: {start: number; end: number}[] = [],
  filter: InsightsFilter = DEFAULT_INSIGHTS_FILTER,
): TrendPoint[] => {
  const spent = spendByDay(expenses, ranges);
  if (filter.groupBy === 'days' && ranges.length > 0) {
    const points: TrendPoint[] = [];
    ranges.forEach((range, index) => {
      if (index > 0 && range.start > ranges[index - 1].end + 1) {
        points.push({date: '', total: null});
      }
      points.push(...fillRangeDays(range, spent));
    });
    return points;
  }
  const ordered = Array.from(spent.entries())
    .map(([key, total]) => {
      const [year, month, day] = key.split('-').map(Number);
      return {
        date: `${day} ${MONTH_SHORT[month - 1]}`,
        total,
        ts: Date.UTC(year, month - 1, day),
      };
    })
    .sort((a, b) => a.ts - b.ts);
  const points: TrendPoint[] = [];
  ordered.forEach((item, index) => {
    if (index > 0 && item.ts - ordered[index - 1].ts > DAY_MS) {
      points.push({date: '', total: null});
    }
    points.push({date: item.date, total: item.total});
  });
  return points;
};

export type PaymentSourceRow = {
  key: string;
  label: string;
  count: number;
  spent: number;
};

export const paymentSourceBreakdown = (
  expenses: InsightExpense[],
  catalog: PaymentSourceCatalogEntry[] = [],
): PaymentSourceRow[] => {
  const groups = new Map<string, PaymentSourceRow>();
  for (const expense of expenses) {
    const key = paymentSourceKey(expense.paymentSource || {}) || 'unknown';
    const label = key === 'unknown'
      ? 'Unknown'
      : (formatPaidFrom(expense.paymentSource, catalog) || key);
    const current = groups.get(key) || {key, label, count: 0, spent: 0};
    current.count += 1;
    current.spent += Number(expense.cost);
    groups.set(key, current);
  }
  return Array.from(groups.values()).sort((a, b) => {
    if (a.key === 'unknown') {
      return 1;
    }
    if (b.key === 'unknown') {
      return -1;
    }
    return b.spent - a.spent;
  });
};

export const hasNamedPaymentSources = (rows: PaymentSourceRow[]): boolean => {
  return rows.some((row) => row.key !== 'unknown');
};
