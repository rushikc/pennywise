/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {makeExpense} from '../testUtils';
import {
  DEFAULT_EXCLUDED_TAGS,
  isExcludedFromStats,
  normalizeExcludedTags,
  resolveTagConfig,
  splitForStats,
  summarizeExcluded,
} from './exclusion';

describe('normalizeExcludedTags', () => {
  it('uses defaults when the field is missing or not an array', () => {
    expect(normalizeExcludedTags(undefined)).toEqual(DEFAULT_EXCLUDED_TAGS);
    expect(normalizeExcludedTags('loan')).toEqual(DEFAULT_EXCLUDED_TAGS);
  });

  it('keeps an explicit empty list', () => {
    expect(normalizeExcludedTags([])).toEqual([]);
  });

  it('trims, collapses space, and de-dupes case-insensitively', () => {
    expect(normalizeExcludedTags([' Loan ', 'loan', '  credit   card repayment '])).toEqual([
      'Loan',
      'credit card repayment',
    ]);
  });
});

describe('resolveTagConfig', () => {
  it('appends loan and credit card repayment without inventing yash', () => {
    expect(resolveTagConfig({tagList: ['food']})).toEqual({
      tagList: ['food', 'loan', 'credit card repayment'],
      legacyTagList: [],
      excludedTags: DEFAULT_EXCLUDED_TAGS,
    });
  });

  it('does not duplicate ensured names that already exist', () => {
    expect(resolveTagConfig({
      tagList: ['Loan', 'food'],
      legacyTagList: ['tech'],
      excludedTags: ['yash'],
    })).toEqual({
      tagList: ['Loan', 'food', 'credit card repayment'],
      legacyTagList: ['tech'],
      excludedTags: ['yash'],
    });
  });
});

describe('isExcludedFromStats', () => {
  it('matches the primary tag case-insensitively', () => {
    expect(isExcludedFromStats(makeExpense({tags: ['Loan']}), ['loan'])).toBe(true);
  });

  it('matches an extra tag', () => {
    expect(isExcludedFromStats(makeExpense({tags: ['food', 'yash']}), ['yash'])).toBe(true);
  });

  it('matches a legacy tag field', () => {
    expect(isExcludedFromStats(makeExpense({tag: 'loan', tags: undefined}), ['loan'])).toBe(true);
  });

  it('leaves untagged expenses included', () => {
    expect(isExcludedFromStats(makeExpense({tags: [], tag: null}), ['loan'])).toBe(false);
  });
});

describe('splitForStats', () => {
  it('splits included and excluded expenses', () => {
    const loan = makeExpense({id: 'loan', tags: ['loan']});
    const food = makeExpense({id: 'food', tags: ['food']});
    expect(splitForStats([loan, food], ['loan'])).toEqual({
      included: [food],
      excluded: [loan],
    });
  });
});

describe('summarizeExcluded', () => {
  it('counts debit and credit totals once, attributed to the first matching excluded name', () => {
    const rows = [
      makeExpense({id: 'a', cost: 100, costType: 'debit', tags: ['loan', 'yash']}),
      makeExpense({id: 'b', cost: 40, costType: 'credit', tags: ['yash']}),
      makeExpense({id: 'c', cost: 10, costType: 'debit', tags: ['food', 'loan']}),
    ];
    expect(summarizeExcluded(rows, ['loan', 'yash'])).toEqual({
      count: 3,
      debitTotal: 110,
      creditTotal: 40,
      byTag: [
        {tag: 'loan', count: 2, debit: 110, credit: 0},
        {tag: 'yash', count: 1, debit: 0, credit: 40},
      ],
    });
  });
});
