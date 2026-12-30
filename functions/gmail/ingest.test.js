/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

const {describe, it} = require('node:test');
const assert = require('node:assert/strict');
const {
  processConnectedUser,
  parseAndSaveMessage,
  ingestMessageById,
  saveParsedExpense,
  ingestDocPaths,
  processedIdPath,
} = require('./ingest');

function assertEvenDocPath(path) {
  const parts = String(path).split('/').filter(Boolean);
  if (parts.length % 2 !== 0) {
    throw new Error(
      `Value for argument "documentPath" must point to a document, but was "${path}". ` +
      'Your path does not contain an even number of components.',
    );
  }
}

function collectionStore(options = {}) {
  const docs = new Map();
  const failCreates = new Set(options.failCreates || []);
  const db = {
    docs,
    doc(path) {
      assertEvenDocPath(path);
      return {
        path,
        async get() {
          return {exists: docs.has(path), data: () => docs.get(path)};
        },
        async set(data, options) {
          const current = docs.get(path) || {};
          docs.set(path, options && options.merge ? {...current, ...data} : data);
        },
        async create(data) {
          if (failCreates.has(path)) {
            const err = new Error('write failed');
            err.code = 13;
            throw err;
          }
          if (docs.has(path)) {
            const err = new Error('already exists');
            err.code = 6;
            throw err;
          }
          docs.set(path, data);
        },
        async delete() {
          docs.delete(path);
        },
      };
    },
    collection(path) {
      return {
        where() {
          return this;
        },
        async get() {
          const prefix = `${path}/`;
          const hits = [];
          docs.forEach((value, key) => {
            if (key.startsWith(prefix)) {
              hits.push({id: key.slice(prefix.length), data: () => value});
            }
          });
          return {
            forEach(fn) {
              hits.forEach(fn);
            },
          };
        },
      };
    },
    batch() {
      const ops = [];
      return {
        create(ref, data) {
          ops.push({type: 'create', path: ref.path, data});
        },
        set(ref, data, options) {
          ops.push({type: 'set', path: ref.path, data, options});
        },
        async commit() {
          for (const op of ops) {
            if (op.type === 'create' && failCreates.has(op.path)) {
              const err = new Error('write failed');
              err.code = 13;
              throw err;
            }
            if (op.type === 'create' && docs.has(op.path)) {
              const err = new Error('already exists');
              err.code = 6;
              throw err;
            }
          }
          for (const op of ops) {
            if (op.type === 'create') {
              docs.set(op.path, op.data);
            } else {
              const current = docs.get(op.path) || {};
              docs.set(op.path, op.options && op.options.merge ? {...current, ...op.data} : op.data);
            }
          }
        },
      };
    },
    async runTransaction(fn) {
      const transaction = {
        async get(ref) {
          return db.doc(ref.path).get();
        },
        set(ref, data, options) {
          return db.doc(ref.path).set(data, options);
        },
      };
      return fn(transaction);
    },
  };
  return db;
}

function hdfcMessage(id) {
  return {
    id,
    snippet: 'HDFC Bank debit',
    payload: {
      headers: [{name: 'Subject', value: 'HDFC Bank alert'}],
      body: {
        data: Buffer.from(
          'Rs.1,234.50 is debited from your HDFC Bank Credit Card ending 1234 towards AMAZON on 01-01-26',
        ).toString('base64url'),
      },
    },
  };
}

function geminiExpense(overrides = {}) {
  return {
    isTransaction: true,
    cost: 1234.5,
    costType: 'debit',
    vendor: 'AMAZON',
    type: 'credit-card',
    tags: [],
    ...overrides,
  };
}

function geminiJson(body) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{content: {parts: [{text: JSON.stringify(body)}]}}],
    }),
  };
}

function withGemini(fetchImpl, body = geminiExpense()) {
  return async (url, init) => {
    if (String(url).includes('generativelanguage.googleapis.com')) {
      const payload = typeof body === 'function' ? body() : body;
      return geminiJson(payload);
    }
    return fetchImpl(url, init);
  };
}

function connectedDb(extra = {}) {
  const db = collectionStore();
  db.docs.set('users/u1/private/gmail', {
    status: 'connected',
    historyId: extra.historyId || '5',
    lastProcessedAt: extra.lastProcessedAt,
    ...extra.gmail,
  });
  db.docs.set('users/u1/config/emailParseBanks', {
    banks: [{displayName: 'HDFC', matchStrings: ['HDFC Bank']}],
  });
  return db;
}

describe('ingest document paths', () => {
  it('uses an even number of segments for every ingest doc path', () => {
    for (const path of ingestDocPaths('u1', 'msg-1')) {
      const segments = path.split('/').filter(Boolean);
      assert.equal(segments.length % 2, 0, path);
    }
    assert.equal(processedIdPath('u1', 'msg-1'), 'users/u1/private/gmail/processedIds/msg-1');
  });

  it('throws on odd-segment doc paths like the Firestore client', () => {
    const db = collectionStore();
    assert.throws(
      () => db.doc('users/u1/private/processedIds/msg-1'),
      /even number of components/,
    );
  });
});

describe('saveParsedExpense', () => {
  it('uses the Gmail message id as the expense document id', async () => {
    const db = collectionStore();
    const first = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-1', internalDate: '10'},
      {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi'},
      [],
      100,
    );
    const second = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-1', internalDate: '10'},
      {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi'},
      [],
      100,
    );
    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.ok(db.docs.has('users/u1/expense/msg-1'));
    assert.ok(db.docs.has('users/u1/private/gmail/processedIds/msg-1'));
    assert.deepEqual(db.docs.get('users/u1/expense/msg-1').tags, []);
    assert.equal(db.docs.get('users/u1/expense/msg-1').tag, null);
  });

  it('never writes description from Gemini and does not overwrite an existing note', async () => {
    const db = collectionStore();
    const created = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-note', internalDate: '10'},
      {
        cost: 12,
        costType: 'debit',
        vendor: 'Shop',
        type: 'upi',
        description: 'from gemini',
      },
      [],
      100,
    );
    assert.equal(created.created, true);
    assert.equal(created.expense.description, undefined);
    db.docs.set('users/u1/expense/msg-keep', {description: 'keep me', vendor: 'Shop'});
    db.docs.set('users/u1/private/gmail/processedIds/msg-keep', {mailId: 'msg-keep'});
    const again = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-keep', internalDate: '10'},
      {
        cost: 12,
        costType: 'debit',
        vendor: 'Other',
        type: 'upi',
        description: 'overwrite',
      },
      [],
      200,
    );
    assert.equal(again.created, false);
    assert.equal(db.docs.get('users/u1/expense/msg-keep').description, 'keep me');
  });

  it('writes tags array and the tag mirror from parsed tags', async () => {
    const db = collectionStore();
    const created = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-2', internalDate: '10'},
      {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi', tags: ['food']},
      ['food'],
      100,
    );
    assert.equal(created.created, true);
    assert.deepEqual(created.expense.tags, ['food']);
    assert.equal(created.expense.tag, 'food');
    assert.equal(created.expense.parseSource, 'gemini');
    assert.equal(created.expense.tagSource, 'gemini');
  });

  it('writes paymentSource, upserts catalog, and keeps a nickname', async () => {
    const db = collectionStore();
    db.docs.set('users/u1/config/paymentSources', {
      sources: [{
        id: 'credit_card-1234',
        kind: 'credit_card',
        last4: '1234',
        nickname: 'Regalia',
      }],
    });
    const created = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-card', internalDate: '10'},
      {
        cost: 12,
        costType: 'debit',
        vendor: 'Shop',
        type: 'credit-card',
        paymentSource: {kind: 'credit_card', last4: 'XX1234'},
      },
      [],
      100,
    );
    assert.deepEqual(created.expense.paymentSource, {
      kind: 'credit_card',
      last4: '1234',
    });
    assert.equal(db.docs.get('users/u1/config/paymentSources').sources[0].nickname, 'Regalia');
  });

  it('canonicalises a listed case variant and keeps an unlisted tag', async () => {
    const db = collectionStore();
    const listed = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-food-space', internalDate: '10'},
      {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi', tags: ['FOOD']},
      ['food'],
      100,
    );
    assert.deepEqual(listed.expense.tags, ['food']);
    const unlisted = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-unknown-tag', internalDate: '10'},
      {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi', tags: ['mystery']},
      ['food'],
      100,
    );
    assert.deepEqual(unlisted.expense.tags, ['mystery']);
  });

  it('does not read config/tags; the list is an argument', async () => {
    const db = collectionStore();
    const origDoc = db.doc.bind(db);
    const paths = [];
    db.doc = (path) => {
      paths.push(path);
      return origDoc(path);
    };
    const created = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-no-config', internalDate: '10'},
      {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi', tags: ['mystery']},
      [],
      100,
    );
    assert.equal(created.created, true);
    assert.deepEqual(created.expense.tags, ['mystery']);
    assert.equal(paths.some((path) => path === 'users/u1/config/tags'), false);
  });

  it('does not resurrect a deleted expense when the processed marker remains', async () => {
    const db = collectionStore();
    await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-1', internalDate: '10'},
      {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi'},
      [],
      100,
    );
    await db.doc('users/u1/expense/msg-1').delete();
    const again = await saveParsedExpense(
      db,
      'u1',
      {id: 'msg-1', internalDate: '10'},
      {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi'},
      [],
      200,
    );
    assert.equal(again.created, false);
    assert.equal(db.docs.has('users/u1/expense/msg-1'), false);
    assert.ok(db.docs.has('users/u1/private/gmail/processedIds/msg-1'));
  });

  it('leaves no marker when the expense create fails', async () => {
    const db = collectionStore({failCreates: ['users/u1/expense/msg-1']});
    await assert.rejects(
      () => saveParsedExpense(
        db,
        'u1',
        {id: 'msg-1', internalDate: '10'},
        {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi'},
        [],
        100,
      ),
    );
    assert.equal(db.docs.has('users/u1/expense/msg-1'), false);
    assert.equal(db.docs.has('users/u1/private/gmail/processedIds/msg-1'), false);
  });
});

describe('processConnectedUser history 404', () => {
  it('falls back to messages.list and resets the cursor from profile', async () => {
    const db = connectedDb({historyId: 'old', lastProcessedAt: 1});
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes('/history')) {
        return {ok: false, status: 404, json: async () => ({error: {code: 404}})};
      }
      if (href.includes('/messages?')) {
        return {ok: true, json: async () => ({messages: []})};
      }
      if (href.includes('/profile')) {
        return {ok: true, json: async () => ({historyId: '999'})};
      }
      return {ok: true, json: async () => ({})};
    };
    const result = await processConnectedUser({
      db,
      uid: 'u1',
      accessToken: 'at',
      geminiKey: '',
      fetchImpl,
      nowMs: 50,
    });
    assert.equal(result.created, 0);
    assert.equal(db.docs.get('users/u1/private/gmail').historyId, '999');
  });

  it('bounds fallback search to 30 days when lastProcessedAt is null', async () => {
    const nowMs = Date.UTC(2026, 9, 25);
    const db = connectedDb({historyId: 'old', lastProcessedAt: null});
    const listed = [];
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes('/history')) {
        return {ok: false, status: 404, json: async () => ({error: {code: 404}})};
      }
      if (href.includes('/messages?')) {
        listed.push(href);
        return {ok: true, json: async () => ({messages: []})};
      }
      if (href.includes('/profile')) {
        return {ok: true, json: async () => ({historyId: '999'})};
      }
      return {ok: true, json: async () => ({})};
    };
    const result = await processConnectedUser({
      db,
      uid: 'u1',
      accessToken: 'at',
      geminiKey: '',
      fetchImpl,
      nowMs,
    });
    assert.match(listed[0], /after%3A2026%2F09%2F25/);
    assert.match(result.fallbackQuery, /after:2026\/09\/25/);
  });

  it('does not advance the cursor when messages.list fails', async () => {
    const db = connectedDb({historyId: 'old', lastProcessedAt: 1});
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes('/history')) {
        return {ok: false, status: 404, json: async () => ({error: {code: 404}})};
      }
      if (href.includes('/messages?')) {
        return {ok: false, status: 500, json: async () => ({error: 'boom'})};
      }
      if (href.includes('/profile')) {
        return {ok: true, json: async () => ({historyId: '999'})};
      }
      return {ok: true, json: async () => ({})};
    };
    await assert.rejects(
      () => processConnectedUser({
        db,
        uid: 'u1',
        accessToken: 'at',
        geminiKey: '',
        fetchImpl,
        nowMs: 50,
      }),
      /gmail_list_failed/,
    );
    assert.equal(db.docs.get('users/u1/private/gmail').historyId, 'old');
  });

  it('pages through fallback list results and processes every id', async () => {
    const db = connectedDb({historyId: 'old', lastProcessedAt: 1});
    const listed = [];
    const formats = [];
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes('/history')) {
        return {ok: false, status: 404, json: async () => ({error: {code: 404}})};
      }
      if (href.includes('/messages?')) {
        listed.push(href);
        if (!href.includes('pageToken=')) {
          return {ok: true, json: async () => ({messages: [{id: 'm1'}], nextPageToken: 'p2'})};
        }
        return {ok: true, json: async () => ({messages: [{id: 'm2'}]})};
      }
      if (href.includes('/messages/m')) {
        const format = href.includes('format=metadata') ? 'metadata' : 'full';
        formats.push(format);
        const id = href.includes('m1') ? 'm1' : 'm2';
        return {ok: true, json: async () => hdfcMessage(id)};
      }
      if (href.includes('/profile')) {
        return {ok: true, json: async () => ({historyId: '999'})};
      }
      return {ok: true, json: async () => ({})};
    };
    const result = await processConnectedUser({
      db,
      uid: 'u1',
      accessToken: 'at',
      geminiKey: 'k',
      fetchImpl: withGemini(fetchImpl),
      nowMs: 50,
    });
    assert.equal(listed.length, 2);
    assert.equal(result.created, 2);
    assert.ok(db.docs.has('users/u1/expense/m1'));
    assert.ok(db.docs.has('users/u1/expense/m2'));
    assert.equal(db.docs.get('users/u1/private/gmail').historyId, '999');
    assert.ok(formats.includes('metadata'));
    assert.ok(formats.includes('full'));
  });

  it('is a cheap no-op when history has no messageAdded entries', async () => {
    const db = connectedDb();
    const fetchImpl = async (url) => {
      if (String(url).includes('/history')) {
        return {ok: true, json: async () => ({historyId: '6', history: [{messages: [{id: 'read-only'}]}]})};
      }
      throw new Error(`unexpected ${url}`);
    };
    const result = await processConnectedUser({
      db,
      uid: 'u1',
      accessToken: 'at',
      geminiKey: 'should-not-be-used',
      fetchImpl,
      nowMs: 50,
    });
    assert.equal(result.noop, true);
    assert.equal(result.processed, 0);
  });

  it('skips full fetch when metadata does not match a bank', async () => {
    const db = connectedDb();
    const urls = [];
    const fetchImpl = async (url) => {
      const href = String(url);
      urls.push(href);
      if (href.includes('/history')) {
        return {
          ok: true,
          json: async () => ({
            historyId: '6',
            history: [{messagesAdded: [{message: {id: 'noise'}}]}],
          }),
        };
      }
      if (href.includes('format=metadata')) {
        return {
          ok: true,
          json: async () => ({
            id: 'noise',
            snippet: 'Your flight itinerary',
            payload: {headers: [{name: 'Subject', value: 'Boarding pass'}]},
          }),
        };
      }
      throw new Error(`unexpected full fetch ${url}`);
    };
    const result = await processConnectedUser({
      db,
      uid: 'u1',
      accessToken: 'at',
      geminiKey: '',
      fetchImpl,
      nowMs: 50,
    });
    assert.equal(result.created, 0);
    assert.equal(urls.some((href) => href.includes('format=full')), false);
  });
});

describe('processConnectedUser without banks', () => {
  for (const [name, banks] of [
    ['no bank config', null],
    ['only blank match strings', [{displayName: 'HDFC', matchStrings: [' ']}]],
  ]) {
    it(`leaves the backfill and cursor untouched with ${name}`, async () => {
      const db = connectedDb({gmail: {backfillAfterMs: 1, backfillPageToken: null}});
      if (banks) {
        db.docs.set('users/u1/config/emailParseBanks', {banks});
      } else {
        db.docs.delete('users/u1/config/emailParseBanks');
      }
      const before = {...db.docs.get('users/u1/private/gmail')};
      const result = await processConnectedUser({
        db,
        uid: 'u1',
        accessToken: 'at',
        geminiKey: 'unused',
        fetchImpl: async (url) => {
          throw new Error(`unexpected ${url}`);
        },
        nowMs: 50,
      });
      assert.equal(result.skipped, true);
      assert.equal(result.processed, 0);
      assert.deepEqual(db.docs.get('users/u1/private/gmail'), before);
    });
  }
});

describe('processConnectedUser fetch errors', () => {
  it('throws on metadata 429 and does not advance the cursor', async () => {
    const db = connectedDb({historyId: '5'});
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes('/history')) {
        return {
          ok: true,
          json: async () => ({
            historyId: '6',
            history: [{messagesAdded: [{message: {id: 'm1'}}]}],
          }),
        };
      }
      if (href.includes('format=metadata')) {
        return {ok: false, status: 429, json: async () => ({error: 'rate'})};
      }
      throw new Error(`unexpected ${url}`);
    };
    await assert.rejects(
      () => processConnectedUser({
        db,
        uid: 'u1',
        accessToken: 'at',
        geminiKey: '',
        fetchImpl,
        nowMs: 50,
      }),
      /gmail_fetch_failed/,
    );
    assert.equal(db.docs.get('users/u1/private/gmail').historyId, '5');
  });

  it('runs applyDedupe after a 429 if an earlier message was saved', async () => {
    const db = connectedDb({historyId: '5'});
    db.docs.set('users/u1/expense/existing', {
      cost: 199,
      vendor: 'NETFLIX',
      type: 'upi',
      date: 50,
      operation: 'add',
    });
    const netflixMessage = {
      ...hdfcMessage('m1'),
      payload: {
        headers: [{name: 'Subject', value: 'HDFC Bank alert'}],
        body: {
          data: Buffer.from(
            'Rs.199.00 is debited from your HDFC Bank Credit Card ending 1234 towards NETFLIX on 01-01-26',
          ).toString('base64url'),
        },
      },
    };
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes('/history')) {
        return {
          ok: true,
          json: async () => ({
            historyId: '6',
            history: [
              {messagesAdded: [{message: {id: 'm1'}}]},
              {messagesAdded: [{message: {id: 'm2'}}]},
            ],
          }),
        };
      }
      if (href.includes('/messages/m1')) {
        return {ok: true, json: async () => netflixMessage};
      }
      if (href.includes('/messages/m2') && href.includes('format=metadata')) {
        return {ok: false, status: 429, json: async () => ({error: 'rate'})};
      }
      throw new Error(`unexpected ${url}`);
    };
    await assert.rejects(
      () => processConnectedUser({
        db,
        uid: 'u1',
        accessToken: 'at',
        geminiKey: 'k',
        fetchImpl: withGemini(fetchImpl, geminiExpense({cost: 199, vendor: 'NETFLIX', type: 'credit-card'})),
        nowMs: 50,
      }),
      /gmail_fetch_failed/,
    );
    assert.ok(db.docs.has('users/u1/expense/m1'));
    assert.equal(db.docs.get('users/u1/private/gmail').historyId, '5');
    const marked = db.docs.get('users/u1/expense/m1').duplicateOf === 'existing' ||
      db.docs.get('users/u1/expense/existing').duplicateOf === 'm1';
    assert.equal(marked, true);
  });

  it('throws on full-message 500 and does not advance the cursor', async () => {
    const db = connectedDb({historyId: '5'});
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes('/history')) {
        return {
          ok: true,
          json: async () => ({
            historyId: '6',
            history: [{messagesAdded: [{message: {id: 'm1'}}]}],
          }),
        };
      }
      if (href.includes('format=metadata')) {
        return {ok: true, json: async () => hdfcMessage('m1')};
      }
      if (href.includes('format=full')) {
        return {ok: false, status: 500, json: async () => ({error: 'boom'})};
      }
      throw new Error(`unexpected ${url}`);
    };
    await assert.rejects(
      () => processConnectedUser({
        db,
        uid: 'u1',
        accessToken: 'at',
        geminiKey: '',
        fetchImpl,
        nowMs: 50,
      }),
      /gmail_fetch_failed/,
    );
    assert.equal(db.docs.get('users/u1/private/gmail').historyId, '5');
  });

  it('skips a 404 message and still advances the cursor', async () => {
    const db = connectedDb({historyId: '5'});
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes('/history')) {
        return {
          ok: true,
          json: async () => ({
            historyId: '6',
            history: [{messagesAdded: [{message: {id: 'gone'}}]}],
          }),
        };
      }
      if (href.includes('format=metadata')) {
        return {ok: false, status: 404, json: async () => ({error: {code: 404}})};
      }
      throw new Error(`unexpected ${url}`);
    };
    const result = await processConnectedUser({
      db,
      uid: 'u1',
      accessToken: 'at',
      geminiKey: '',
      fetchImpl,
      nowMs: 50,
    });
    assert.equal(result.created, 0);
    assert.equal(db.docs.get('users/u1/private/gmail').historyId, '6');
  });

  it('skips full fetch and Gemini when a processed marker already exists', async () => {
    const db = connectedDb({historyId: '5'});
    db.docs.set('users/u1/private/gmail/processedIds/done', {mailId: 'done', at: 1});
    const urls = [];
    const fetchImpl = async (url) => {
      const href = String(url);
      urls.push(href);
      if (href.includes('/history')) {
        return {
          ok: true,
          json: async () => ({
            historyId: '6',
            history: [{messagesAdded: [{message: {id: 'done'}}]}],
          }),
        };
      }
      throw new Error(`unexpected fetch ${url}`);
    };
    const result = await processConnectedUser({
      db,
      uid: 'u1',
      accessToken: 'at',
      geminiKey: 'should-not-be-used',
      fetchImpl,
      nowMs: 50,
    });
    assert.equal(result.created, 0);
    assert.equal(urls.some((href) => href.includes('format=full')), false);
    assert.equal(urls.some((href) => href.includes('format=metadata')), false);
    assert.equal(db.docs.get('users/u1/private/gmail').historyId, '6');
  });
});

function hdfcUpiMaskedMessage(id) {
  return {
    id,
    snippet: 'Your UPI transaction has been debited',
    payload: {
      headers: [{name: 'Subject', value: 'HDFC Bank alert'}],
      body: {
        data: Buffer.from(
          'Your UPI transaction from HDFC Bank Ref 998877 Rs.250.00 has been ' +
          'debited from VPA (JOHN DOE) ****1234@ybl on 01-01-26',
        ).toString('base64url'),
      },
    },
  };
}

function hdfcUnparsedMessage(id) {
  return {
    id,
    snippet: 'HDFC Bank notice',
    payload: {
      headers: [{name: 'Subject', value: 'HDFC Bank alert'}],
      body: {
        data: Buffer.from('HDFC Bank recorded a merchant settlement for ACME STORE').toString('base64url'),
      },
    },
  };
}

describe('parseAndSaveMessage gemini ingest', () => {
  const banks = [{displayName: 'HDFC', matchStrings: ['HDFC Bank']}];

  it('calls Gemini for a bank-matched email and stores tags, sources, and confidence', async () => {
    const db = collectionStore();
    let geminiCalls = 0;
    const result = await parseAndSaveMessage({
      db,
      uid: 'u1',
      message: hdfcUpiMaskedMessage('upi-1'),
      banks,
      vendorTags: [{vendor: 'JOHN DOE JOHNDOE12@okaxis', tag: 'food'}],
      tagList: ['food'],
      geminiKey: 'k',
      fetchImpl: async () => {
        geminiCalls += 1;
        return geminiJson(geminiExpense({
          cost: 250,
          vendor: '(JOHN DOE) ****1234@ybl',
          type: 'upi',
          tags: ['food'],
          confidence: 0.86,
        }));
      },
      nowMs: 100,
    });
    assert.equal(geminiCalls, 1);
    assert.equal(result.created, true);
    assert.equal(result.parser, 'gemini');
    const expense = db.docs.get('users/u1/expense/upi-1');
    assert.equal(expense.vendor, 'JOHN DOE ****1234@YBL');
    assert.equal(expense.vendorRaw, '(JOHN DOE) ****1234@ybl');
    assert.equal(expense.parseSource, 'gemini');
    assert.equal(expense.tagSource, 'gemini');
    assert.equal(expense.geminiConfidence, 0.86);
    assert.deepEqual(expense.tags, ['food']);
  });

  it('stores a credit-card last4 from Gemini without a bank name', async () => {
    const db = collectionStore();
    const result = await parseAndSaveMessage({
      db,
      uid: 'u1',
      message: hdfcMessage('card-1'),
      banks,
      vendorTags: [],
      tagList: [],
      geminiKey: 'k',
      fetchImpl: async () => geminiJson(geminiExpense({
        paymentSource: {kind: 'credit_card', last4: 'ending 1234'},
      })),
      nowMs: 100,
    });
    assert.equal(result.created, true);
    assert.deepEqual(db.docs.get('users/u1/expense/card-1').paymentSource, {
      kind: 'credit_card',
      last4: '1234',
    });
  });

  it('never calls Gemini for a non-bank email', async () => {
    const db = collectionStore();
    let geminiCalls = 0;
    const result = await parseAndSaveMessage({
      db,
      uid: 'u1',
      message: {
        id: 'other',
        payload: {
          headers: [{name: 'Subject', value: 'Boarding pass'}],
          body: {data: Buffer.from('Your flight itinerary').toString('base64url')},
        },
      },
      banks,
      vendorTags: [],
      geminiKey: 'k',
      fetchImpl: async () => {
        geminiCalls += 1;
        throw new Error('gemini should not run');
      },
      nowMs: 100,
    });
    assert.equal(geminiCalls, 0);
    assert.equal(result.reason, 'bank');
  });

  it('writes only an ignored marker and does not call Gemini on a second run', async () => {
    const db = collectionStore();
    let geminiCalls = 0;
    const fetchImpl = async () => {
      geminiCalls += 1;
      return geminiJson({isTransaction: false});
    };
    const first = await parseAndSaveMessage({
      db,
      uid: 'u1',
      message: hdfcUnparsedMessage('otp-1'),
      banks,
      vendorTags: [],
      geminiKey: 'k',
      fetchImpl,
      nowMs: 100,
    });
    assert.equal(first.reason, 'ignored');
    assert.equal(db.docs.has('users/u1/expense/otp-1'), false);
    assert.deepEqual(db.docs.get('users/u1/private/gmail/processedIds/otp-1'), {
      mailId: 'otp-1',
      at: 100,
      status: 'ignored',
    });
    const second = await ingestMessageById({
      db,
      uid: 'u1',
      id: 'otp-1',
      accessToken: 'at',
      banks,
      vendorTags: [],
      geminiKey: 'k',
      fetchImpl: async () => {
        throw new Error('should not fetch');
      },
      nowMs: 200,
    });
    assert.equal(second.reason, 'processed');
    assert.equal(geminiCalls, 1);
  });

  it('leaves no marker on Gemini 429 so the next run retries', async () => {
    const db = collectionStore();
    const result = await parseAndSaveMessage({
      db,
      uid: 'u1',
      message: hdfcUnparsedMessage('g-429'),
      banks,
      vendorTags: [],
      geminiKey: 'k',
      fetchImpl: async () => ({ok: false, status: 429, json: async () => ({})}),
      nowMs: 100,
    });
    assert.equal(result.reason, 'unparsed');
    assert.equal(result.geminiError, '429');
    assert.equal(db.docs.has('users/u1/expense/g-429'), false);
    assert.equal(db.docs.has('users/u1/private/gmail/processedIds/g-429'), false);
  });

  it('keeps an unlisted tag and canonicalises a case variant', async () => {
    const db = collectionStore();
    const listed = await parseAndSaveMessage({
      db,
      uid: 'u1',
      message: hdfcUnparsedMessage('g-case'),
      banks,
      vendorTags: [],
      tagList: ['food'],
      geminiKey: 'k',
      fetchImpl: async () => geminiJson(geminiExpense({
        cost: 50,
        vendor: 'ACME STORE (UPI: x@bank)',
        type: 'upi',
        tags: ['FOOD'],
      })),
      nowMs: 100,
    });
    assert.deepEqual(listed.expense.tags, ['food']);
    const unlisted = await parseAndSaveMessage({
      db,
      uid: 'u1',
      message: hdfcUnparsedMessage('g-mystery'),
      banks,
      vendorTags: [],
      tagList: ['food'],
      geminiKey: 'k',
      fetchImpl: async () => geminiJson(geminiExpense({
        cost: 50,
        vendor: 'ACME STORE',
        type: 'upi',
        tags: ['mystery'],
      })),
      nowMs: 100,
    });
    assert.deepEqual(unlisted.expense.tags, ['mystery']);
  });
});
