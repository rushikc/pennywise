/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {normalizeShare, parseShare, shareOf, signedYourCost, yourCost} from './share';
import {adaptExpense, applyExpenseEdit} from './tags';
import {makeExpense} from '../testUtils';

describe('share', () => {
  it('counts the whole amount when share is missing or invalid', () => {
    expect(yourCost({cost: 10000})).toBe(10000);
    expect(shareOf({share: 4})).toBe(1);
    expect(shareOf({share: -0.5})).toBe(1);
    expect(shareOf({share: '0.5' as unknown as number})).toBe(1);
  });

  it('counts only your share, rounded to paise', () => {
    expect(yourCost({cost: 10000, share: 0.3})).toBe(3000);
    expect(yourCost({cost: 10000, share: 0})).toBe(0);
    expect(yourCost({cost: 100, share: 0.333333})).toBe(33.33);
    expect(signedYourCost({cost: 200, share: 0.5, costType: 'debit'})).toBe(-100);
    expect(signedYourCost({cost: 200, share: 0.5, costType: 'credit'})).toBe(100);
  });

  it('never stores a full share', () => {
    expect(normalizeShare(1)).toBeUndefined();
    expect(normalizeShare(0.9999999)).toBeUndefined();
    expect(normalizeShare(0)).toBe(0);
  });

  it('reads typed input', () => {
    expect(parseShare('')).toBe(1);
    expect(parseShare(' 0.3 ')).toBe(0.3);
    expect(parseShare('1.2')).toBeNull();
    expect(parseShare('half')).toBeNull();
  });

  it('drops a stored full or invalid share on load', () => {
    expect(adaptExpense(makeExpense({share: 1}))).not.toHaveProperty('share');
    expect(adaptExpense(makeExpense({share: 9}))).not.toHaveProperty('share');
    expect(adaptExpense(makeExpense({share: 0.25})).share).toBe(0.25);
  });

  it('writes and clears share through an expense edit without touching cost', () => {
    const set = applyExpenseEdit(makeExpense({cost: 500}), {share: 0.2});
    expect(set.next.share).toBe(0.2);
    expect(set.next.cost).toBe(500);
    expect(set.patch.share).toBe(0.2);

    const cleared = applyExpenseEdit(set.next, {share: 1});
    expect(cleared.next).not.toHaveProperty('share');
    expect(cleared.patch.share).toBeNull();

    expect(applyExpenseEdit(set.next, {vendor: 'NEW'}).next.share).toBe(0.2);
  });
});
