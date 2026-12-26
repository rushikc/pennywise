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
  SortByOption,
  sortByOptions,
} from '../pages/dataValidations';
import {remapPaymentSourceKey} from './paymentSource';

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

export type DateFilterSlice = {
  dateMode: 'period' | 'months';
  period: DateRange;
  months: MonthKey[];
  paymentSourceKeys: string[];
};

export type InsightsFilter = DateFilterSlice & {
  groupBy: GroupByOption;
  statistic: CalculationOption;
};

export type HomeFilter = DateFilterSlice & {
  groupBy: GroupByOption;
  sortBy: SortByOption;
};

export type FilterTab = 'period' | 'groupBy' | 'statistic' | 'sort' | 'paidFrom';

export const HOME_FILTER_STORAGE_KEY = 'pennywise.homeFilter';
export const INSIGHTS_FILTER_STORAGE_KEY = 'pennywise.insightsFilter';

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

export const DEFAULT_HOME_FILTER: HomeFilter = {
  dateMode: 'period',
  period: '7d',
  months: [],
  groupBy: 'days',
  sortBy: null,
  paymentSourceKeys: [],
};

export const HOME_SORT_OPTIONS: {id: Exclude<SortByOption, null> | 'default'; label: string}[] = [
  {id: 'default', label: 'Default'},
  {id: 'date', label: 'Date'},
  ...sortByOptions.map((option) => ({id: option.id as Exclude<SortByOption, null>, label: option.label})),
];

const isDateRange = (value: unknown): value is DateRange => {
  return typeof value === 'string' && value in RANGE_DAYS;
};

const isGroupBy = (value: unknown): value is GroupByOption => {
  return groupByOptions.some((option) => option.id === value);
};

const isStatistic = (value: unknown): value is CalculationOption => {
  return calculationOptions.some((option) => option.id === value);
};

const isSortBy = (value: unknown): value is SortByOption => {
  return value === null || value === 'cost' || value === 'count' || value === 'date';
};

const parseMonths = (raw: unknown): MonthKey[] => {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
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
    .filter((item): item is MonthKey => item !== null);
};

const parsePaymentKeys = (raw: unknown): string[] => {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .map((item) => remapPaymentSourceKey(item))
    .filter((item): item is string => Boolean(item));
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

export const cloneHomeFilter = (filter: HomeFilter): HomeFilter => ({
  dateMode: filter.dateMode,
  period: filter.period,
  months: filter.months.map((item) => ({...item})),
  groupBy: filter.groupBy,
  sortBy: filter.sortBy,
  paymentSourceKeys: [...filter.paymentSourceKeys],
});

/** Bumped when the stored filter shape/defaults change; older stored defaults migrate to the current month. */
export const FILTER_STORAGE_VERSION = 2;

export const currentMonthKey = (nowMs: number = Date.now()): MonthKey => {
  const now = istParts(nowMs);
  return {year: now.year, month: now.month};
};

/** Default Insights filter: the current calendar month (IST). */
export const defaultInsightsFilter = (nowMs: number = Date.now()): InsightsFilter => ({
  ...cloneInsightsFilter(DEFAULT_INSIGHTS_FILTER),
  dateMode: 'months',
  months: [currentMonthKey(nowMs)],
});

/** Default Home filter: the current calendar month (IST). */
export const defaultHomeFilter = (nowMs: number = Date.now()): HomeFilter => ({
  ...cloneHomeFilter(DEFAULT_HOME_FILTER),
  dateMode: 'months',
  months: [currentMonthKey(nowMs)],
});

export const resetInsightsFilterDraft = (nowMs: number = Date.now()): InsightsFilter => {
  return defaultInsightsFilter(nowMs);
};

export const resetHomeFilterDraft = (nowMs: number = Date.now()): HomeFilter => {
  return defaultHomeFilter(nowMs);
};

/** True when nothing usable is stored, or a pre-v2 entry still holds the old rolling-days default. */
const usesLegacyDefault = (source: Record<string, unknown>, legacyPeriod: DateRange, periodRaw: unknown): boolean => {
  if (Object.keys(source).length === 0) {
    return true;
  }
  if (source.v === FILTER_STORAGE_VERSION) {
    return false;
  }
  return source.dateMode !== 'months' && (periodRaw === undefined || periodRaw === legacyPeriod);
};

export const normalizeInsightsFilter = (raw: unknown): InsightsFilter => {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const months = parseMonths(source.months);
  const paymentSourceKeys = parsePaymentKeys(source.paymentSourceKeys);
  const legacyDefault = usesLegacyDefault(source, DEFAULT_INSIGHTS_FILTER.period, source.period);
  const dateMode = legacyDefault || (source.dateMode === 'months' && months.length > 0) ? 'months' : 'period';
  return {
    dateMode,
    period: isDateRange(source.period) ? source.period : DEFAULT_INSIGHTS_FILTER.period,
    months: legacyDefault ? [currentMonthKey()] : (dateMode === 'months' ? months : []),
    groupBy: isGroupBy(source.groupBy) ? source.groupBy : DEFAULT_INSIGHTS_FILTER.groupBy,
    statistic: isStatistic(source.statistic) ? source.statistic : DEFAULT_INSIGHTS_FILTER.statistic,
    paymentSourceKeys,
  };
};

export const normalizeHomeFilter = (raw: unknown): HomeFilter => {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const months = parseMonths(source.months);
  const paymentSourceKeys = parsePaymentKeys(
    source.paymentSourceKeys ?? source.paymentKeys,
  );
  const periodRaw = source.period ?? source.range;
  const legacyDefault = usesLegacyDefault(source, DEFAULT_HOME_FILTER.period, periodRaw);
  const dateMode = legacyDefault || (source.dateMode === 'months' && months.length > 0) ? 'months' : 'period';
  const sortRaw = source.sortBy === 'default' ? null : source.sortBy;
  const groupBy = isGroupBy(source.groupBy) ? source.groupBy : DEFAULT_HOME_FILTER.groupBy;
  return {
    dateMode,
    period: isDateRange(periodRaw) ? periodRaw : DEFAULT_HOME_FILTER.period,
    months: legacyDefault ? [currentMonthKey()] : (dateMode === 'months' ? months : []),
    groupBy,
    sortBy: groupBy === 'days' ? (isSortBy(sortRaw) ? sortRaw : null) : (isSortBy(sortRaw) ? sortRaw : null),
    paymentSourceKeys,
  };
};

export const readStoredFilter = <T,>(key: string, normalize: (raw: unknown) => T): T => {
  if (typeof localStorage === 'undefined') {
    return normalize(undefined);
  }
  try {
    const raw = localStorage.getItem(key);
    return normalize(raw ? JSON.parse(raw) : undefined);
  } catch {
    return normalize(undefined);
  }
};

export const writeStoredFilter = (key: string, value: unknown): void => {
  try {
    const payload = value && typeof value === 'object' && !Array.isArray(value)
      ? {...(value as Record<string, unknown>), v: FILTER_STORAGE_VERSION}
      : value;
    localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // ignore quota / private mode
  }
};

export const selectPeriod = <T extends DateFilterSlice>(filter: T, period: DateRange): T => ({
  ...filter,
  dateMode: 'period',
  period,
  months: [],
});

export const toggleMonth = <T extends DateFilterSlice>(filter: T, key: MonthKey): T => {
  const selected = filter.months.some((item) => sameMonth(item, key));
  const months = selected
    ? filter.months.filter((item) => !sameMonth(item, key))
    : [...filter.months, key].sort((a, b) => a.year - b.year || a.month - b.month);
  if (months.length === 0) {
    return {
      ...filter,
      dateMode: 'period',
      months: [],
    } as T;
  }
  return {
    ...filter,
    dateMode: 'months',
    months,
  } as T;
};

export const clearMonths = <T extends DateFilterSlice>(filter: T): T => ({
  ...filter,
  dateMode: 'period',
  months: [],
});

export const selectAllPaymentSources = <T extends DateFilterSlice>(filter: T): T => ({
  ...filter,
  paymentSourceKeys: [],
});

export const togglePaymentSource = <T extends DateFilterSlice>(filter: T, key: string): T => {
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

export const applyHomeFilter = (draft: HomeFilter): HomeFilter => {
  const next = draft.dateMode === 'months' && draft.months.length === 0
    ? {...draft, dateMode: 'period' as const, months: []}
    : draft;
  if (next.groupBy === 'days' && next.sortBy !== null && next.sortBy !== 'date') {
    return cloneHomeFilter({...next, sortBy: null});
  }
  return cloneHomeFilter(next);
};

export const selectHomeGroupBy = (filter: HomeFilter, groupBy: GroupByOption): HomeFilter => {
  if (groupBy === 'days') {
    return {...filter, groupBy, sortBy: null};
  }
  return {...filter, groupBy};
};

export const selectHomeSortBy = (filter: HomeFilter, sortBy: SortByOption): HomeFilter => {
  return {...filter, sortBy};
};

export const resolveDateRanges = (filter: DateFilterSlice, nowMs: number): DateBound[] => {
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

export const resolveComparisonRanges = (filter: DateFilterSlice, nowMs: number): DateBound[] => {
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

export const calendarDayCount = (filter: DateFilterSlice, nowMs: number, expenses: {date: number}[]): number => {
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

export const calendarMonthCount = (filter: DateFilterSlice, nowMs: number, expenses: {date: number}[]): number => {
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

export const periodSubtitle = (filter: DateFilterSlice): string => {
  if (filter.dateMode === 'months' && filter.months.length > 0) {
    return summarizeMonths(filter.months);
  }
  return filterOptions.find((option) => option.id === filter.period)?.label ?? filter.period;
};

export const groupBySubtitle = (filter: {groupBy: GroupByOption}): string => {
  return groupByOptions.find((option) => option.id === filter.groupBy)?.label ?? filter.groupBy;
};

export const statisticSubtitle = (filter: {statistic: CalculationOption}): string => {
  return calculationOptions.find((option) => option.id === filter.statistic)?.label ?? filter.statistic;
};

export const paidFromSubtitle = (filter: DateFilterSlice): string => {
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

export const sortBySubtitle = (filter: HomeFilter): string => {
  if (filter.sortBy === 'date') {
    return 'Date';
  }
  if (filter.sortBy === 'cost' || filter.sortBy === 'count') {
    return sortByOptions.find((option) => option.id === filter.sortBy)?.label ?? 'Default';
  }
  return 'Default';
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

export const summarizeHomeFilter = (filter: HomeFilter): string => {
  const dateLabel = periodSubtitle(filter);
  const core = `${dateLabel} · ${groupBySubtitle(filter)} · ${sortBySubtitle(filter)}`;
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
