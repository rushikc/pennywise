/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {
  applyInsightsFilter,
  calendarDayCount,
  calendarMonthCount,
  DEFAULT_INSIGHTS_FILTER,
  filterExpensesByRanges,
  isFutureMonth,
  istMidnight,
  istParts,
  monthRange,
  resetInsightsFilterDraft,
  resolveComparisonRanges,
  resolveDateRanges,
  selectPeriod,
  summarizeFilter,
  toggleMonth,
  yearsForMonthPicker,
} from './insightsFilter';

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

  it('falls back to the previous period when applying months with none selected', () => {
    expect(applyInsightsFilter({
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months',
      period: '7d',
      months: [],
    })).toMatchObject({dateMode: 'period', period: '7d', months: []});
  });

  it('resets the draft to the current IST month, days, and median', () => {
    expect(resetInsightsFilterDraft(now)).toEqual({
      dateMode: 'months',
      period: '30d',
      months: [{year: 2026, month: 6}],
      groupBy: 'days',
      statistic: 'median',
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
