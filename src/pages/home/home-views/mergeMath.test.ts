/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {mergedCostAndType, signedExpenseTotal, mergedShare} from './mergeMath';

describe('merge math', () => {
  it('signs mixed debit and credit into an absolute cost and costType', () => {
    const total = signedExpenseTotal([
      {cost: 100, costType: 'debit'},
      {cost: 30, costType: 'credit'},
    ]);
    expect(total).toBe(-70);
    expect(mergedCostAndType(total)).toEqual({cost: 70, costType: 'debit'});
  });

  it('treats a non-negative total as credit', () => {
    expect(mergedCostAndType(40)).toEqual({cost: 40, costType: 'credit'});
    expect(mergedCostAndType(0)).toEqual({cost: 0, costType: 'credit'});
  });
});

describe('mergedShare', () => {
  const debit = (cost: number, share?: number) => ({cost, share, costType: 'debit' as const});
  const credit = (cost: number, share?: number) => ({cost, share, costType: 'credit' as const});

  it('keeps a share that every expense has in common', () => {
    expect(mergedShare([debit(100), debit(50)])).toEqual({share: 1, exact: true});
    expect(mergedShare([debit(100, 0.5), debit(50, 0.5)])).toEqual({share: 0.5, exact: true});
  });

  it('keeps the your-share total unchanged', () => {
    expect(mergedShare([debit(1000, 0.3), debit(1000)])).toEqual({share: 0.65, exact: true});
  });

  it('says so when no share can keep it', () => {
    expect(mergedShare([debit(1000, 0.3), credit(700)])).toEqual({share: 1, exact: false});
    expect(mergedShare([debit(100, 0.5), credit(100)])).toEqual({share: 1, exact: false});
  });
});
