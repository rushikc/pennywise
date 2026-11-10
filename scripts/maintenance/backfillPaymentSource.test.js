/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

const {describe, it} = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs');
const {
  isGmailMailId,
  isMissingPaymentSource,
  selectCandidates,
  selectStripBankCandidates,
  applyBackfill,
  main,
} = require('./backfillPaymentSource');

describe('backfillPaymentSource helpers', () => {
  it('treats hex gmail ids as fetchable and uuids as manual', () => {
    assert.equal(isGmailMailId('f63a5475ae2a75ad'), true);
    assert.equal(isGmailMailId('7c9e6679-7425-40de-944b-e07fc1f90ae7'), false);
    assert.equal(isMissingPaymentSource({}), true);
    assert.equal(isMissingPaymentSource({paymentSource: {kind: 'credit_card', last4: '1234'}}), false);
  });

  it('selects missing gmail rows and respects limit and checkpoint', () => {
    const expenses = [
      {id: 'a', mailId: 'aaaaaaaaaaaaaaaa', paymentSource: {kind: 'credit_card', last4: '1111'}},
      {id: 'b', mailId: 'bbbbbbbbbbbbbbbb'},
      {id: 'c', mailId: 'cccccccccccccccc'},
      {id: 'd', mailId: '7c9e6679-7425-40de-944b-e07fc1f90ae7'},
    ];
    const all = selectCandidates(expenses, {});
    assert.deepEqual(all.selected.map((item) => item.id), ['b', 'c']);
    assert.equal(all.counts.noGmailId, 1);
    const limited = selectCandidates(expenses, {limit: 1, afterId: 'b'});
    assert.deepEqual(limited.selected.map((item) => item.id), ['c']);
  });
});

describe('backfillPaymentSource main', () => {
  it('dry-run extracts without writing', async () => {
    const docs = new Map();
    docs.set('users/u1/expense/b', {mailId: 'bbbbbbbbbbbbbbbb'});
    const db = {
      docs,
      doc(docPath) {
        return {
          path: docPath,
          async get() {
            return {exists: docs.has(docPath), data: () => docs.get(docPath)};
          },
          async set() {
            throw new Error('dry-run must not write');
          },
        };
      },
      batch() {
        return {
          update() {
            throw new Error('dry-run must not write');
          },
          async commit() {
            throw new Error('dry-run must not write');
          },
        };
      },
    };
    const parse = {
      getMailSubject: () => 'HDFC Bank',
      messagePlainText: () => 'HDFC Bank Credit Card ending 1234',
      findEmailParseBankMatch: () => 'HDFC',
      parseExpenseWithGemini: async () => ({
        cost: 10,
        costType: 'debit',
        vendor: 'Shop',
        type: 'credit-card',
        tags: [],
        paymentSource: {kind: 'credit_card', last4: '1234', bank: 'HDFC'},
      }),
      normalizePaymentSource: (raw, bank) => ({...raw, bank: raw.bank || bank}),
      upsertPaymentSourceCatalog: (list) => list,
      paymentSourceKey: () => 'HDFC|credit_card|1234',
    };
    const origLog = console.log;
    const lines = [];
    console.log = (line) => lines.push(String(line));
    try {
      const report = await main(
        ['node', 'backfillPaymentSource.js', '--email', 'me@example.com'],
        {
          parse,
          admin: {firestore: () => db},
          uid: 'u1',
          db,
          expenses: [{id: 'b', mailId: 'bbbbbbbbbbbbbbbb'}],
          banks: [],
          tagList: [],
          geminiKey: 'k',
          accessToken: 't',
          getMessage: async () => ({ok: true, payload: {id: 'bbbbbbbbbbbbbbbb'}}),
          extractOnDryRun: true,
          sleepMs: 0,
          fs: {
            existsSync: () => false,
            mkdirSync: () => {},
            writeFileSync: () => {
              throw new Error('dry-run must not write');
            },
            readFileSync: () => '{}',
          },
        },
      );
      assert.equal(report.mode, 'dry-run');
      assert.equal(report.found, 1);
      assert.equal(report.wouldUpdate, 1);
      assert.equal(docs.has('users/u1/config/paymentSources'), false);
    } finally {
      console.log = origLog;
    }
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).mode, 'dry-run');
  });

  it('apply writes only paymentSource and an undo file', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-backfill-'));
    const origCwd = process.cwd();
    const updates = [{
      id: 'b',
      patch: {paymentSource: {kind: 'credit_card', last4: '1234', bank: 'HDFC'}},
      before: {paymentSource: '__absent__', modifiedDate: 1},
    }];
    const docs = new Map();
    docs.set('users/u1/expense/b', {mailId: 'bbbbbbbbbbbbbbbb', cost: 10, vendor: 'Shop'});
    const db = {
      docs,
      doc(docPath) {
        return {
          path: docPath,
          async get() {
            return {exists: docs.has(docPath), data: () => docs.get(docPath) || {}};
          },
          async set(data, options) {
            const current = docs.get(docPath) || {};
            docs.set(docPath, options && options.merge ? {...current, ...data} : data);
          },
        };
      },
      batch() {
        return {
          update(ref, data) {
            const current = docs.get(ref.path) || {};
            docs.set(ref.path, {...current, ...data});
          },
          async commit() {},
        };
      },
    };
    const parse = {
      upsertPaymentSourceCatalog: (list, seen) => [...list, {
        id: 'HDFC-credit_card-1234',
        kind: seen.kind,
        bank: seen.bank,
        last4: seen.last4,
      }],
    };
    const result = await applyBackfill(db, 'u1', updates, 50, parse);
    assert.equal(result.updated, 1);
    assert.ok(result.undoPath);
    const expense = docs.get('users/u1/expense/b');
    assert.equal(expense.cost, 10);
    assert.equal(expense.vendor, 'Shop');
    assert.deepEqual(expense.paymentSource, {kind: 'credit_card', last4: '1234', bank: 'HDFC'});
    const undo = JSON.parse(fs.readFileSync(result.undoPath, 'utf8'));
    assert.equal(undo.docs[0].before.paymentSource, '__absent__');
    fs.rmSync(tmp, {recursive: true, force: true});
    void origCwd;
  });
});

describe('strip-bank', () => {
  it('counts expenses with bank or upiHandle', () => {
    const {selected, counts} = selectStripBankCandidates([
      {id: 'a', paymentSource: {kind: 'credit_card', last4: '1234', bank: 'HDFC'}},
      {id: 'b', paymentSource: {kind: 'upi', upiHandle: 'x@okhdfc'}},
      {id: 'c', paymentSource: {kind: 'credit_card', last4: '9999'}},
      {id: 'd'},
    ]);
    assert.deepEqual(selected.map((item) => item.id), ['a', 'b']);
    assert.equal(counts.withBank, 1);
    assert.equal(counts.withUpiHandle, 1);
  });

  it('dry-run reports counts and does not write', async () => {
    const origLog = console.log;
    const lines = [];
    console.log = (line) => lines.push(line);
    try {
      const report = await main(
        ['node', 'backfillPaymentSource.js', '--email', 'me@x.com', '--strip-bank'],
        {
          uid: 'u1',
          admin: {firestore: () => ({})},
          expenses: [
            {id: 'a', paymentSource: {kind: 'bank_account', last4: '1811', bank: 'HDFC'}},
            {id: 'b', paymentSource: {kind: 'bank_account', last4: '1811', bank: 'HDFC Bank'}},
          ],
          catalogSnap: {
            exists: true,
            data: () => ({
              sources: [
                {id: 'HDFC-bank_account-1811', kind: 'bank_account', last4: '1811', bank: 'HDFC'},
                {id: 'HDFC Bank-bank_account-1811', kind: 'bank_account', last4: '1811', bank: 'HDFC Bank'},
              ],
            }),
          },
          parse: {
            migratePaymentSourceCatalog: (list) => [{
              id: 'bank_account-1811',
              kind: 'bank_account',
              last4: '1811',
            }],
          },
          db: {
            doc() {
              return {
                async get() {
                  throw new Error('dry-run must not read extra');
                },
                async set() {
                  throw new Error('dry-run must not write');
                },
              };
            },
          },
        },
      );
      assert.equal(report.mode, 'dry-run');
      assert.equal(report.withBank, 2);
      assert.equal(report.wouldUpdate, 2);
      assert.equal(report.catalogWouldMerge, 1);
    } finally {
      console.log = origLog;
    }
    assert.equal(JSON.parse(lines[0]).stripBank, true);
  });
});
