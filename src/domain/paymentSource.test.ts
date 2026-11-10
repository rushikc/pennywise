/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {
  extractLast4,
  formatPaidFrom,
  matchesPaymentSourceFilter,
  migratePaymentSourceCatalog,
  normalizePaymentSource,
  paymentSourceKey,
  upsertPaymentSourceCatalog,
} from './paymentSource';

describe('extractLast4', () => {
  it('keeps four digits from masked forms', () => {
    expect(extractLast4('XX1234')).toBe('1234');
    expect(extractLast4('****1234')).toBe('1234');
    expect(extractLast4('ending 1234')).toBe('1234');
  });

  it('drops last4 that is not exactly four digits', () => {
    expect(extractLast4('12345')).toBeUndefined();
    expect(extractLast4('123')).toBeUndefined();
    expect(extractLast4('4111111111111111')).toBeUndefined();
  });
});

describe('normalizePaymentSource', () => {
  it('drops bank and upiHandle even when present', () => {
    expect(normalizePaymentSource({
      kind: 'credit_card',
      last4: 'XX1234',
      bank: 'HDFC',
      upiHandle: 'name@okhdfc',
      network: 'Visa',
    })).toEqual({
      kind: 'credit_card',
      last4: '1234',
      network: 'Visa',
    });
  });

  it('ignores a fallback bank argument if a caller still passes one', () => {
    expect(normalizePaymentSource({kind: 'credit_card', last4: 'XX1234'})).toEqual({
      kind: 'credit_card',
      last4: '1234',
    });
  });

  it('returns unknown when nothing is stated', () => {
    expect(normalizePaymentSource({})).toEqual({kind: 'unknown'});
  });
});

describe('catalog and display', () => {
  it('does not overwrite a nickname on later upserts', () => {
    const first = upsertPaymentSourceCatalog([], {
      kind: 'credit_card',
      last4: '1234',
    });
    first[0].nickname = 'Regalia';
    const next = upsertPaymentSourceCatalog(first, {
      kind: 'credit_card',
      last4: '1234',
    });
    expect(next[0].nickname).toBe('Regalia');
    expect(next[0].id).toBe('credit_card-1234');
  });

  it('merges catalog duplicates that share kind and last4', () => {
    const merged = migratePaymentSourceCatalog([
      {id: 'HDFC-bank_account-1811', kind: 'bank_account', last4: '1811', nickname: 'Salary'},
      {id: 'HDFC Bank-bank_account-1811', kind: 'bank_account', last4: '1811', nickname: 'Other'},
    ] as never);
    expect(merged).toEqual([{
      id: 'bank_account-1811',
      kind: 'bank_account',
      last4: '1811',
      nickname: 'Salary',
    }]);
  });

  it('formats Paid from without a bank name', () => {
    expect(formatPaidFrom(
      {kind: 'credit_card', last4: '5667'},
      [{id: 'x', kind: 'credit_card', last4: '5667', nickname: 'Regalia'}],
    )).toBe('Credit card ••5667 (Regalia)');
    expect(formatPaidFrom({kind: 'debit_card', last4: '1234'})).toBe('Debit card ••1234');
    expect(formatPaidFrom({kind: 'bank_account', last4: '1811'})).toBe('A/c ••1811');
    expect(formatPaidFrom({kind: 'upi'})).toBe('UPI');
    expect(formatPaidFrom({kind: 'unknown'})).toBeNull();
  });

  it('hides unknown without last4', () => {
    expect(formatPaidFrom({kind: 'unknown'})).toBeNull();
  });

  it('matches filters including unknown', () => {
    const source = {kind: 'credit_card' as const, last4: '1234'};
    expect(matchesPaymentSourceFilter(source, [])).toBe(true);
    expect(matchesPaymentSourceFilter(source, ['credit_card|1234'])).toBe(true);
    expect(matchesPaymentSourceFilter(undefined, ['unknown'])).toBe(true);
    expect(matchesPaymentSourceFilter(source, ['unknown'])).toBe(false);
  });

  it('builds a catalog key from kind and last4', () => {
    expect(paymentSourceKey({kind: 'credit_card', last4: '1234'}))
      .toBe('credit_card|1234');
    expect(paymentSourceKey({kind: 'bank_account', last4: '1811'}))
      .toBe('bank_account|1811');
  });
});
