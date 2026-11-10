/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

const {describe, it, before} = require('node:test');
const assert = require('node:assert/strict');

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const describeEmulator = emulatorHost ? describe : describe.skip;

describeEmulator('saveParsedExpense firestore emulator', () => {
  let db;

  before(() => {
    const admin = require('firebase-admin');
    const app = admin.apps.find((item) => item && item.name === 'ingest-emulator') ||
      admin.initializeApp({projectId: process.env.GCLOUD_PROJECT || 'demo-pennywise'}, 'ingest-emulator');
    db = admin.firestore(app);
  });

  it('accepts the even-segment processed marker path', async () => {
    const {saveParsedExpense} = require('./ingest');
    const uid = `emu-${Date.now()}`;
    const result = await saveParsedExpense(
      db,
      uid,
      {id: 'msg-1', internalDate: '10'},
      {cost: 12, costType: 'debit', vendor: 'Shop', type: 'upi'},
      [],
      100,
    );
    assert.equal(result.created, true);
    const marker = await db.doc(`users/${uid}/private/gmail/processedIds/msg-1`).get();
    const expense = await db.doc(`users/${uid}/expense/msg-1`).get();
    assert.equal(marker.exists, true);
    assert.equal(expense.exists, true);
  });

  it('normalises a masked UPI vendor and stores Gemini tags', async () => {
    const {parseAndSaveMessage} = require('./ingest');
    const uid = `emu-upi-${Date.now()}`;
    const message = {
      id: 'upi-1',
      internalDate: '10',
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
    await db.collection(`users/${uid}/vendorTag`).doc('vt-1').set({
      vendor: 'JOHN DOE JOHNDOE12@okaxis',
      tag: 'food',
    });
    const result = await parseAndSaveMessage({
      db,
      uid,
      message,
      banks: [{displayName: 'HDFC', matchStrings: ['HDFC Bank']}],
      vendorTags: [{vendor: 'JOHN DOE JOHNDOE12@okaxis', tag: 'food'}],
      tagList: ['food'],
      geminiKey: 'k',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: {parts: [{text: JSON.stringify({
              isTransaction: true,
              cost: 250,
              costType: 'debit',
              vendor: '(JOHN DOE) ****1234@ybl',
              type: 'upi',
              tags: ['food'],
              confidence: 0.9,
            })}]},
          }],
        }),
      }),
      nowMs: 100,
    });
    assert.equal(result.created, true);
    const expense = await db.doc(`users/${uid}/expense/upi-1`).get();
    const data = expense.data();
    assert.equal(data.vendor, 'JOHN DOE ****1234@YBL');
    assert.equal(data.vendorRaw, '(JOHN DOE) ****1234@ybl');
    assert.equal(data.parseSource, 'gemini');
    assert.equal(data.tagSource, 'gemini');
    assert.deepEqual(data.tags, ['food']);
  });
});
