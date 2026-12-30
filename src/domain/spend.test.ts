/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {makeExpense} from '../testUtils';
import {calculateBudgetProgress} from '../pages/budget/budgetMath';
import {groupExpenses, searchExpenses} from '../pages/dataValidations';
import {summarizeMonth} from '../pages/home/homeDashboardMath';
import {distributionSlices, paymentSourceBreakdown, topVendors} from '../pages/insights/insightsMath';
import {summarizeExcluded} from './exclusion';
import {vendorGroup} from './groups';
import {selectStatsExpenses, spentAndReceived, sumSpend, totalsBy} from './spend';

const dinner = makeExpense({id: 'dinner', cost: 10000, share: 0.3, vendor: 'Bistro', tags: ['food']});
const snack = makeExpense({id: 'snack', cost: 200, vendor: 'bistro', tags: ['food']});
const loan = makeExpense({id: 'loan', cost: 5000, share: 0.5, vendor: 'Lender', tags: ['loan']});
const refund = makeExpense({id: 'refund', cost: 100, share: 0.5, costType: 'credit', tags: ['food']});

describe('spend', () => {
  it('sums your share only', () => {
    expect(sumSpend([dinner, snack])).toBe(3200);
    expect(spentAndReceived([dinner, snack, refund])).toMatchObject({spent: 3200, received: 50});
    expect(totalsBy([dinner, snack], vendorGroup)).toEqual([
      {key: 'bistro', label: 'Bistro', amount: 3200, count: 2},
    ]);
  });

  it('filters by date, excluded tags and payment source in one place', () => {
    const old = makeExpense({id: 'old', date: 10, tags: ['food']});
    const card = makeExpense({id: 'card', date: 1000, paymentSource: {kind: 'credit_card', last4: '1234'}});
    const rows = [old, card, {...loan, date: 1000}];
    const selected = selectStatsExpenses(rows, {excludedTags: ['loan'], ranges: [{start: 100, end: 2000}]});
    expect(selected.included.map((row) => row.id)).toEqual(['card']);
    expect(selected.excluded.map((row) => row.id)).toEqual(['loan']);
    expect(selectStatsExpenses(rows, {paymentSourceKeys: ['credit_card|1234']}).included.map((row) => row.id))
      .toEqual(['card']);
  });

  it('gives Home, Budget and Insights the same share-based figures', () => {
    const rows = [dinner, snack, loan];
    const excluded = ['loan'];
    expect(summarizeMonth(rows, {}, excluded).spent).toBe(3200);
    const [budget] = calculateBudgetProgress(
      rows, [{id: 'b', name: 'All', amount: 6400, tagList: ['All'], modifiedDate: 1}], excluded);
    expect(budget.spent).toBe(3200);
    const included = selectStatsExpenses(rows, {excludedTags: excluded}).included;
    expect(topVendors(included)).toEqual([{vendor: 'Bistro', count: 2, spent: 3200}]);
    expect(paymentSourceBreakdown(included)[0].spent).toBe(3200);
    expect(distributionSlices(included, 'tags')[0].value).toBe(3200);
  });

  it('buckets and totals Home groups by your share', () => {
    const groups = groupExpenses([dinner, snack], 'cost');
    expect(groups.range_1000_plus.totalAmount).toBe(-3000);
    expect(groups.range_100_500.totalAmount).toBe(-200);
  });

  it('finds an expense by its amount or your share', () => {
    expect(searchExpenses([dinner], '10000')).toHaveLength(1);
    expect(searchExpenses([dinner], '3000')).toHaveLength(1);
  });

  it('totals excluded expenses by your share', () => {
    expect(summarizeExcluded([loan], ['loan']).debitTotal).toBe(2500);
  });
});
