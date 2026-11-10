/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLast4,
  formatPaidFrom,
  migratePaymentSourceCatalog,
  normalizePaymentSource,
  upsertPaymentSourceCatalog,
} from './paymentSource';

describe('extractLast4', () => {
  it('keeps four digits from masked forms and drops longer digit strings', () => {
    assert.equal(extractLast4('XX1234'), '1234');
    assert.equal(extractLast4('****5678'), '5678');
    assert.equal(extractLast4('ending 4321'), '4321');
    assert.equal(extractLast4('12345'), undefined);
  });
});

describe('upsertPaymentSourceCatalog', () => {
  it('keeps an existing nickname', () => {
    const first = upsertPaymentSourceCatalog([], {kind: 'credit_card', last4: '1234'});
    first[0].nickname = 'Regalia';
    const next = upsertPaymentSourceCatalog(first, {kind: 'credit_card', last4: '1234'});
    assert.equal(next[0].nickname, 'Regalia');
  });
});

describe('normalizePaymentSource', () => {
  it('drops bank and upiHandle', () => {
    assert.deepEqual(
      normalizePaymentSource({
        kind: 'upi',
        last4: '9999',
        bank: 'SBI',
        upiHandle: 'me@okhdfcbank',
      }),
      {kind: 'upi', last4: '9999'},
    );
  });
});

describe('migratePaymentSourceCatalog', () => {
  it('dedupes kind+last4 and keeps the first nickname', () => {
    const merged = migratePaymentSourceCatalog([
      {id: 'a', kind: 'bank_account', last4: '1811', nickname: 'Salary'},
      {id: 'b', kind: 'bank_account', last4: '1811', nickname: 'Other'},
    ] as never);
    assert.deepEqual(merged, [{
      id: 'bank_account-1811',
      kind: 'bank_account',
      last4: '1811',
      nickname: 'Salary',
    }]);
  });
});

describe('formatPaidFrom', () => {
  it('hides unknown without last4 and never shows a bank', () => {
    assert.equal(formatPaidFrom({kind: 'unknown'}), null);
    assert.equal(formatPaidFrom({kind: 'credit_card', last4: '5667'}), 'Credit card ••5667');
  });
});
