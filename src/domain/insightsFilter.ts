/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {
  CalculationOption,
  calculationOptions,
  DateRange,
  filterOptions,
  GroupByOption,
  groupByOptions,
} from '../pages/dataValidations';

export const IST_TIMEZONE = 'Asia/Kolkata';

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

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

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type MonthKey = {
  year: number;
  month: number;
};

export type InsightsFilter = {
  dateMode: 'period' | 'months';
  period: DateRange;
  months: MonthKey[];
  groupBy: GroupByOption;
  statistic: CalculationOption;
  paymentSourceKeys: string[];
};

export type DateBound = {
  start: number;
  end: number;
};

export const DEFAULT_INSIGHTS_FILTER: InsightsFilter = {
  dateMode: 'period',
  period: '30d',
  months: [],
  groupBy: 'days',
  statistic: 'median',
  paymentSourceKeys: [],
};

const isDateRange = (value: unknown): value is DateRange => {
  return typeof value === 'string' && value in RANGE_DAYS;
};

const isGroupBy = (value: unknown): value is GroupByOption => {
  return groupByOptions.some((option) => option.id === value);
};

const isStatistic = (value: unknown): value is CalculationOption => {
  return calculationOptions.some((option) => option.id === value);
};

const istFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const istParts = (ms: number): {year: number; month: number; day: number} => {
  const parts = istFormatter.formatToParts(new Date(ms));
  const read = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
  return {year: read('year'), month: read('month'), day: read('day')};
};

export const istMidnight = (year: number, month: number, day: number): number => {
  return Date.UTC(year, month - 1, day) - IST_OFFSET_MS;
};

export const daysInMonth = (year: number, month: number): number => {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
};

export const monthRange = (year: number, month: number): DateBound => {
  const start = istMidnight(year, month, 1);
  const next = month === 12 ? istMidnight(year + 1, 1, 1) : istMidnight(year, month + 1, 1);
  return {start, end: next - 1};
};

export const sameMonth = (left: MonthKey, right: MonthKey): boolean => {
  return left.year === right.year && left.month === right.month;
};

export const isFutureMonth = (key: MonthKey, nowMs: number): boolean => {
  const now = istParts(nowMs);
  return key.year > now.year || (key.year === now.year && key.month > now.month);
};

export const cloneInsightsFilter = (filter: InsightsFilter): InsightsFilter => ({
  dateMode: filter.dateMode,
  period: filter.period,
  months: filter.months.map((item) => ({...item})),
  groupBy: filter.groupBy,
  statistic: filter.statistic,
  paymentSourceKeys: [...filter.paymentSourceKeys],
});

export const resetInsightsFilterDraft = (): InsightsFilter => {
  return cloneInsightsFilter(DEFAULT_INSIGHTS_FILTER);
};

export const normalizeInsightsFilter = (raw: unknown): InsightsFilter => {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const months = Array.isArray(source.months)
    ? source.months
      .map((item) => {
        if (!item || typeof item !== 'object') {
          return null;
        }
        const year = Number((item as MonthKey).year);
        const month = Number((item as MonthKey).month);
        if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
          return null;
        }
        return {year, month};
      })
      .filter((item): item is MonthKey => item !== null)
    : [];
  const paymentSourceKeys = Array.isArray(source.paymentSourceKeys)
    ? source.paymentSourceKeys.filter((item): item is string => typeof item === 'string')
    : [];
  const dateMode = source.dateMode === 'months' && months.length > 0 ? 'months' : 'period';
  return {
    dateMode,
    period: isDateRange(source.period) ? source.period : DEFAULT_INSIGHTS_FILTER.period,
    months: dateMode === 'months' ? months : [],
    groupBy: isGroupBy(source.groupBy) ? source.groupBy : DEFAULT_INSIGHTS_FILTER.groupBy,
    statistic: isStatistic(source.statistic) ? source.statistic : DEFAULT_INSIGHTS_FILTER.statistic,
    paymentSourceKeys,
  };
};

export const selectPeriod = (filter: InsightsFilter, period: DateRange): InsightsFilter => ({
  ...filter,
  dateMode: 'period',
  period,
  months: [],
});

export const toggleMonth = (filter: InsightsFilter, key: MonthKey): InsightsFilter => {
  const selected = filter.months.some((item) => sameMonth(item, key));
  const months = selected
    ? filter.months.filter((item) => !sameMonth(item, key))
    : [...filter.months, key].sort((a, b) => a.year - b.year || a.month - b.month);
  if (months.length === 0) {
    return {
      ...filter,
      dateMode: 'period',
      months: [],
    };
  }
  return {
    ...filter,
    dateMode: 'months',
    months,
  };
};

export const clearMonths = (filter: InsightsFilter): InsightsFilter => ({
  ...filter,
  dateMode: 'period',
  months: [],
});

export const selectAllPaymentSources = (filter: InsightsFilter): InsightsFilter => ({
  ...filter,
  paymentSourceKeys: [],
});

export const togglePaymentSource = (filter: InsightsFilter, key: string): InsightsFilter => {
  if (filter.paymentSourceKeys.length === 0) {
    return {...filter, paymentSourceKeys: [key]};
  }
  const selected = filter.paymentSourceKeys.includes(key);
  const paymentSourceKeys = selected
    ? filter.paymentSourceKeys.filter((item) => item !== key)
    : [...filter.paymentSourceKeys, key];
  return {...filter, paymentSourceKeys};
};

export const applyInsightsFilter = (draft: InsightsFilter): InsightsFilter => {
  if (draft.dateMode === 'months' && draft.months.length === 0) {
    return {
      ...draft,
      dateMode: 'period',
      months: [],
    };
  }
  return cloneInsightsFilter(draft);
};

export const resolveDateRanges = (filter: InsightsFilter, nowMs: number): DateBound[] => {
  if (filter.dateMode === 'months') {
    return filter.months
      .filter((key) => !isFutureMonth(key, nowMs))
      .sort((a, b) => a.year - b.year || a.month - b.month)
      .map((key) => monthRange(key.year, key.month));
  }

  const days = RANGE_DAYS[filter.period] ?? 7;
  const startDay = istParts(nowMs - days * DAY_MS);
  return [{start: istMidnight(startDay.year, startDay.month, startDay.day), end: nowMs}];
};

export const resolveComparisonRanges = (filter: InsightsFilter, nowMs: number): DateBound[] => {
  if (filter.dateMode === 'months') {
    return filter.months
      .filter((key) => !isFutureMonth(key, nowMs))
      .map((key) => monthRange(key.year - 1, key.month));
  }
  const current = resolveDateRanges(filter, nowMs)[0];
  if (!current) {
    return [];
  }
  const length = current.end - current.start;
  return [{start: current.start - length, end: current.start - 1}];
};

export const inDateRanges = (date: number, ranges: DateBound[]): boolean => {
  return ranges.some((range) => date >= range.start && date <= range.end);
};

export const filterExpensesByRanges = <T extends {date: number}>(
  expenses: T[],
  ranges: DateBound[],
): T[] => {
  if (ranges.length === 0) {
    return [];
  }
  return expenses.filter((expense) => inDateRanges(expense.date, ranges));
};

export const calendarDayCount = (filter: InsightsFilter, nowMs: number, expenses: {date: number}[]): number => {
  if (filter.dateMode === 'months') {
    return filter.months
      .filter((key) => !isFutureMonth(key, nowMs))
      .reduce((sum, key) => sum + daysInMonth(key.year, key.month), 0) || 1;
  }
  if (filter.period !== '1800d') {
    return RANGE_DAYS[filter.period] ?? 7;
  }
  if (expenses.length === 0) {
    return 1;
  }
  const earliest = istParts(Math.min(...expenses.map((expense) => expense.date)));
  const now = istParts(nowMs);
  const start = Date.UTC(earliest.year, earliest.month - 1, earliest.day);
  const end = Date.UTC(now.year, now.month - 1, now.day);
  return Math.max(1, Math.round((end - start) / DAY_MS) + 1);
};

export const calendarMonthCount = (filter: InsightsFilter, nowMs: number, expenses: {date: number}[]): number => {
  if (filter.dateMode === 'months') {
    return Math.max(1, filter.months.filter((key) => !isFutureMonth(key, nowMs)).length);
  }
  if (filter.period === '1800d') {
    if (expenses.length === 0) {
      return 1;
    }
    const earliest = istParts(Math.min(...expenses.map((expense) => expense.date)));
    const now = istParts(nowMs);
    return Math.max(1, (now.year - earliest.year) * 12 + (now.month - earliest.month) + 1);
  }
  return Math.max(1, Math.round((RANGE_DAYS[filter.period] ?? 7) / 30));
};

export const periodSubtitle = (filter: InsightsFilter): string => {
  if (filter.dateMode === 'months' && filter.months.length > 0) {
    return summarizeMonths(filter.months);
  }
  return filterOptions.find((option) => option.id === filter.period)?.label ?? filter.period;
};

export const groupBySubtitle = (filter: InsightsFilter): string => {
  return groupByOptions.find((option) => option.id === filter.groupBy)?.label ?? filter.groupBy;
};

export const statisticSubtitle = (filter: InsightsFilter): string => {
  return calculationOptions.find((option) => option.id === filter.statistic)?.label ?? filter.statistic;
};

export const paidFromSubtitle = (filter: InsightsFilter): string => {
  if (filter.paymentSourceKeys.length === 0) {
    return 'All';
  }
  return `${filter.paymentSourceKeys.length} selected`;
};

export const summarizeMonths = (months: MonthKey[]): string => {
  const sorted = [...months].sort((a, b) => a.year - b.year || a.month - b.month);
  if (sorted.length === 0) {
    return '';
  }
  if (sorted.length > 2) {
    const first = sorted[0];
    return `${MONTH_SHORT[first.month - 1]} ${first.year} + ${sorted.length - 1} more`;
  }
  const years = new Set(sorted.map((item) => item.year));
  if (years.size === 1) {
    const year = sorted[0].year;
    return `${sorted.map((item) => MONTH_SHORT[item.month - 1]).join(', ')} ${year}`;
  }
  return sorted.map((item) => `${MONTH_SHORT[item.month - 1]} ${item.year}`).join(', ');
};

export const summarizeFilter = (filter: InsightsFilter): string => {
  const dateLabel = periodSubtitle(filter);
  const core = `${dateLabel} · ${groupBySubtitle(filter)} · ${statisticSubtitle(filter)}`;
  if (filter.paymentSourceKeys.length === 0) {
    return core;
  }
  const count = filter.paymentSourceKeys.length;
  return `${core} · ${count} card${count === 1 ? '' : 's'}`;
};

export const yearsForMonthPicker = (
  expenses: {date: number}[],
  nowMs: number,
): number[] => {
  const years = new Set<number>([istParts(nowMs).year]);
  expenses.forEach((expense) => {
    years.add(istParts(expense.date).year);
  });
  return Array.from(years).sort((a, b) => b - a);
};

export const monthsWithExpenses = (expenses: {date: number}[]): Set<string> => {
  const keys = new Set<string>();
  expenses.forEach((expense) => {
    const parts = istParts(expense.date);
    keys.add(`${parts.year}-${parts.month}`);
  });
  return keys;
};

export const monthKeyId = (key: MonthKey): string => `${key.year}-${key.month}`;
