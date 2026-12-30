/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {
  applyInsightsFilter,
  calendarDayCount,
  calendarMonthCount,
  clearMonths,
  DEFAULT_INSIGHTS_FILTER,
  filterExpensesByRanges,
  isFutureMonth,
  istMidnight,
  istParts,
  monthRange,
  normalizeInsightsFilter,
  paidFromSubtitle,
  periodSubtitle,
  resetInsightsFilterDraft,
  resolveComparisonRanges,
  resolveDateRanges,
  selectPeriod,
  summarizeFilter,
  toggleMonth,
  togglePaymentSource,
  yearsForMonthPicker,
  DEFAULT_HOME_FILTER,
  normalizeHomeFilter,
  selectHomeGroupBy,
  summarizeHomeFilter,
} from './listFilter';

const now = Date.parse('2026-06-15T12:00:00+05:30');

describe('resolveDateRanges', () => {
  it('uses an inclusive IST start day for each period length', () => {
    const periods = [
      ['1d', 1],
      ['7d', 7],
      ['14d', 14],
      ['30d', 30],
      ['60d', 60],
      ['90d', 90],
      ['180d', 180],
      ['366d', 366],
    ] as const;
    periods.forEach(([period, days]) => {
      const [range] = resolveDateRanges({...DEFAULT_INSIGHTS_FILTER, period}, now);
      const start = istParts(now - days * 24 * 60 * 60 * 1000);
      expect(range.start).toBe(istMidnight(start.year, start.month, start.day));
      expect(range.end).toBe(now);
    });
  });

  it('spans an IST calendar month from the 1st 00:00 to the last ms of the month', () => {
    const [range] = resolveDateRanges({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2026, month: 3}],
    }, now);
    expect(range).toEqual(monthRange(2026, 3));
    expect(istParts(range.start)).toEqual({year: 2026, month: 3, day: 1});
    expect(istParts(range.end)).toEqual({year: 2026, month: 3, day: 31});
    expect(new Date(range.start).toISOString()).toBe('2026-02-28T18:30:00.000Z');
    expect(new Date(range.end).toISOString()).toBe('2026-03-31T18:29:59.999Z');
  });

  it('returns one range per non-contiguous month', () => {
    const ranges = resolveDateRanges({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2026, month: 1}, {year: 2026, month: 3}],
    }, now);
    expect(ranges).toEqual([monthRange(2026, 1), monthRange(2026, 3)]);
  });

  it('keeps cross-year months as separate ranges', () => {
    const ranges = resolveDateRanges({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2025, month: 12}, {year: 2026, month: 1}],
    }, now);
    expect(ranges).toEqual([monthRange(2025, 12), monthRange(2026, 1)]);
  });

  it('drops future months', () => {
    expect(isFutureMonth({year: 2026, month: 7}, now)).toBe(true);
    const ranges = resolveDateRanges({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2026, month: 6}, {year: 2026, month: 7}],
    }, now);
    expect(ranges).toEqual([monthRange(2026, 6)]);
  });
});

describe('filterExpensesByRanges', () => {
  it('keeps expenses inside any selected range', () => {
    const jan = {date: Date.parse('2026-01-10T10:00:00+05:30')};
    const mar = {date: Date.parse('2026-03-10T10:00:00+05:30')};
    const feb = {date: Date.parse('2026-02-10T10:00:00+05:30')};
    const ranges = resolveDateRanges({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2026, month: 1}, {year: 2026, month: 3}],
    }, now);
    expect(filterExpensesByRanges([jan, feb, mar], ranges).map((row) => row.date)).toEqual([jan.date, mar.date]);
  });
});

describe('summarizeFilter and mutual exclusion', () => {
  it('labels a period filter', () => {
    expect(summarizeFilter(DEFAULT_INSIGHTS_FILTER)).toBe('1 Month · Days · Median');
  });

  it('collapses months in the same year', () => {
    expect(summarizeFilter({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2026, month: 3}, {year: 2026, month: 4}],
    })).toBe('Mar, Apr 2026 · Days · Median');
  });

  it('truncates three or more months in the period subtitle', () => {
    expect(periodSubtitle({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2025, month: 12}, {year: 2026, month: 3}, {year: 2026, month: 5}],
    })).toBe('Dec 2025 + 2 more');
  });

  it('clears months when a period is picked', () => {
    const next = selectPeriod({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2026, month: 3}],
    }, '7d');
    expect(next).toMatchObject({dateMode: 'period', period: '7d', months: []});
  });

  it('switches to months mode when a month is toggled on', () => {
    const next = toggleMonth(DEFAULT_INSIGHTS_FILTER, {year: 2026, month: 3});
    expect(next.dateMode).toBe('months');
    expect(next.period).toBe('30d');
    expect(next.months).toEqual([{year: 2026, month: 3}]);
  });

  it('restores the previous preset when the last month is cleared', () => {
    const withMonth = toggleMonth({...DEFAULT_INSIGHTS_FILTER, period: '7d'}, {year: 2026, month: 3});
    expect(clearMonths(withMonth)).toMatchObject({dateMode: 'period', period: '7d', months: []});
    expect(toggleMonth(withMonth, {year: 2026, month: 3})).toMatchObject({
      dateMode: 'period',
      period: '7d',
      months: [],
    });
  });

  it('falls back to the previous period when applying months with none selected', () => {
    expect(applyInsightsFilter({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      period: '7d',
      months: [],
    })).toMatchObject({dateMode: 'period', period: '7d', months: []});
  });

  it('resets the draft to the current month, days, median, and all sources', () => {
    expect(resetInsightsFilterDraft(Date.parse('2026-03-15T12:00:00+05:30'))).toEqual({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2026, month: 3}],
    });
  });

  it('summarizes paid-from selection', () => {
    expect(paidFromSubtitle(DEFAULT_INSIGHTS_FILTER)).toBe('All');
    expect(paidFromSubtitle(togglePaymentSource(DEFAULT_INSIGHTS_FILTER, 'credit_card|1234'))).toBe('1 selected');
    expect(summarizeFilter({
      ...DEFAULT_INSIGHTS_FILTER,
      paymentSourceKeys: ['credit_card|1234'],
    })).toBe('1 Month · Days · Median · 1 card');
  });

  it('normalizes incomplete persisted filters', () => {
    expect(normalizeInsightsFilter({
      dateMode: 'months',
      period: '7d',
      months: [],
      groupBy: 'vendor',
    })).toEqual({
      dateMode: 'period',
      period: '7d',
      months: [],
      groupBy: 'vendor',
      statistic: 'median',
      paymentSourceKeys: [],
    });
  });
});

describe('yearsForMonthPicker', () => {
  it('includes the current year even when empty, newest first', () => {
    expect(yearsForMonthPicker([{date: Date.parse('2025-12-01T00:00:00+05:30')}], now)).toEqual([2026, 2025]);
  });
});

describe('calendar counts', () => {
  it('counts calendar days in selected months', () => {
    const filter = {
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months' as const,
      months: [{year: 2026, month: 1}, {year: 2026, month: 3}],
    };
    expect(calendarDayCount(filter, now, [])).toBe(31 + 31);
    expect(calendarMonthCount(filter, now, [])).toBe(2);
  });
});

describe('resolveComparisonRanges', () => {
  it('shifts selected months back one year', () => {
    expect(resolveComparisonRanges({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      months: [{year: 2026, month: 3}],
    }, now)).toEqual([monthRange(2025, 3)]);
  });
});

describe('home filter', () => {
  it('defaults to 7 days, days, default sort, and all sources', () => {
    expect(DEFAULT_HOME_FILTER).toMatchObject({
      period: '7d',
      groupBy: 'days',
      sortBy: null,
      paymentSourceKeys: [],
    });
  });

  it('resets sort when grouping by days', () => {
    const next = selectHomeGroupBy({
      ...DEFAULT_HOME_FILTER,
      groupBy: 'tags',
      sortBy: 'count',
    }, 'days');
    expect(next.sortBy).toBeNull();
    expect(next.groupBy).toBe('days');
  });

  it('migrates legacy home state and 3-part payment keys', () => {
    expect(normalizeHomeFilter({
      range: '30d',
      groupBy: 'vendor',
      sortBy: 'cost',
      paymentKeys: ['HDFC|credit_card|1234'],
    })).toEqual({
      dateMode: 'period',
      period: '30d',
      months: [],
      groupBy: 'vendor',
      sortBy: 'cost',
      paymentSourceKeys: ['credit_card|1234'],
    });
  });

  it('summarizes home filters', () => {
    expect(summarizeHomeFilter(DEFAULT_HOME_FILTER)).toBe('7 Days · Days · Default');
    expect(summarizeHomeFilter({
      ...DEFAULT_HOME_FILTER,
      dateMode: 'months',
      months: [{year: 2026, month: 10}, {year: 2026, month: 11}],
      sortBy: 'date',
      paymentSourceKeys: ['credit_card|1234'],
    })).toBe('Oct, Nov 2026 · Days · Date · 1 card');
  });
});
