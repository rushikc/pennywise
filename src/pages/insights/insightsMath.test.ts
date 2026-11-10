/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import dayjs from 'dayjs';
import {makeExpense} from '../../testUtils';
import {splitForStats} from '../../domain/exclusion';
import {DEFAULT_INSIGHTS_FILTER} from '../../domain/insightsFilter';
import {
  dailyFigure,
  dailyTrend,
  distributionSlices,
  expensesForFilter,
  expensesInRange,
  InsightExpense,
  monthlyFigure,
  paymentSourceBreakdown,
  periodChange,
  sumCost,
  topVendors,
} from './insightsMath';

const now = dayjs('2026-10-11T15:00:00+05:30');

const expense = (
  date: string,
  cost: number,
  vendor = 'Shop',
): InsightExpense => ({
  date: dayjs(date).valueOf(),
  cost,
  vendor,
});

describe('insightsMath', () => {
  const inMonth = [
    expense('2026-10-01', 20000, 'A'),
    expense('2026-10-05', 78291, 'B'),
  ];

  it('sums spending in the selected range', () => {
    expect(sumCost(inMonth)).toBe(98291);
    expect(expensesInRange(inMonth, '30d', now)).toHaveLength(2);
  });

  it('divides a 30-day total by 30 for the daily average', () => {
    expect(dailyFigure(inMonth, '30d', 'average', now)).toBeCloseTo(98291 / 30, 5);
  });

  it('uses one month for a 1 Month filter, so monthly average equals spending', () => {
    expect(monthlyFigure(inMonth, '30d', 'average', now)).toBe(98291);
  });

  it('reports a negative percent against the previous window', () => {
    const rows = [
      expense('2026-10-02', 100, 'Now'),
      expense('2026-09-05', 400, 'Then'),
    ];
    const change = periodChange(rows, '30d', now);
    expect(change.label).toBe('Oct vs Sep');
    expect(change.percent).toBeCloseTo(-75, 5);
  });

  it('sorts vendors by spent and counts repeats', () => {
    const rows = topVendors([
      expense('2026-10-01', 10, 'Alpha'),
      expense('2026-10-02', 20, 'Alpha'),
      expense('2026-10-03', 50, 'Beta'),
    ]);
    expect(rows.map((row) => row.vendor)).toEqual(['Beta', 'Alpha']);
    expect(rows[1]).toMatchObject({count: 2, spent: 30});
  });

  it('groups tag slices case-insensitively and keeps unlisted primaries', () => {
    const slices = distributionSlices([
      {date: now.valueOf(), cost: 50, vendor: 'A', tags: ['Food']},
      {date: now.valueOf(), cost: 50, vendor: 'B', tags: ['food']},
      {date: now.valueOf(), cost: 40, vendor: 'C', tags: ['mystery']},
    ], 'tags', {tagList: ['food'], legacyTagList: []});
    expect(slices).toEqual([
      {name: 'food', value: 100},
      {name: 'mystery', value: 40, unlisted: true},
    ]);
  });

  it('drops excluded tags from every Insights total and breakdown', () => {
    const nowTs = now.valueOf();
    const rows = [
      makeExpense({id: 'keep', cost: 200, date: nowTs, vendor: 'Cafe', tags: ['food']}),
      makeExpense({id: 'loan', cost: 15000, date: nowTs, vendor: 'Bank', tags: ['loan']}),
      makeExpense({id: 'yash', cost: 500, date: nowTs, vendor: 'Yash', tags: ['yash']}),
    ];
    const {included} = splitForStats(rows, ['loan', 'yash']);
    expect(sumCost(included)).toBe(200);
    expect(dailyFigure(included, '30d', 'average', now)).toBeCloseTo(200 / 30, 5);
    expect(monthlyFigure(included, '30d', 'average', now)).toBe(200);
    expect(topVendors(included).map((row) => row.vendor)).toEqual(['Cafe']);
    expect(distributionSlices(included, 'tags', {tagList: ['food']}).map((slice) => slice.name)).toEqual(['food']);
    expect(dailyTrend(included)).toEqual([{date: '11 Oct', total: 200}]);
    const change = periodChange(splitForStats([
      ...rows,
      makeExpense({id: 'old', cost: 400, date: dayjs('2026-09-05').valueOf(), tags: ['food']}),
    ], ['loan', 'yash']).included, '30d', now);
    expect(change.percent).toBeCloseTo(-50, 5);
  });

  it('totals and medians two non-contiguous months over exactly those months', () => {
    const rows = [
      expense('2026-01-10T10:00:00+05:30', 100, 'Jan'),
      expense('2026-02-10T10:00:00+05:30', 999, 'Feb'),
      expense('2026-03-10T10:00:00+05:30', 50, 'Mar'),
      expense('2026-03-20T10:00:00+05:30', 150, 'Mar2'),
    ];
    const filter = {
      ...DEFAULT_INSIGHTS_FILTER,
      dateMode: 'months' as const,
      months: [{year: 2026, month: 1}, {year: 2026, month: 3}],
    };
    const included = expensesForFilter(rows, filter, now.valueOf());
    expect(included.map((row) => row.vendor)).toEqual(['Jan', 'Mar', 'Mar2']);
    expect(sumCost(included)).toBe(300);
    expect(monthlyFigure(included, filter, 'median', now)).toBe(150);
    expect(dailyTrend(included).some((point) => point.total === null)).toBe(true);
  });

  it('returns zeros and no vendors for an empty list', () => {
    expect(sumCost([])).toBe(0);
    expect(dailyFigure([], '30d', 'average', now)).toBe(0);
    expect(monthlyFigure([], '30d', 'average', now)).toBe(0);
    expect(periodChange([], '30d', now)).toEqual({label: 'Oct vs Sep', percent: null});
    expect(topVendors([])).toEqual([]);
  });

  it('groups included expenses by payment source', () => {
    const rows = [
      makeExpense({
        cost: 100,
        paymentSource: {kind: 'credit_card', last4: '1234', bank: 'HDFC'},
      }),
      makeExpense({
        cost: 40,
        paymentSource: {kind: 'credit_card', last4: '1234', bank: 'HDFC'},
      }),
      makeExpense({cost: 10}),
    ];
    const {included} = splitForStats(rows, []);
    expect(paymentSourceBreakdown(included)).toEqual([
      {key: 'HDFC|credit_card|1234', label: 'HDFC Credit Card ••1234', count: 2, spent: 140},
      {key: 'unknown', label: 'Unknown', count: 1, spent: 10},
    ]);
  });
});
