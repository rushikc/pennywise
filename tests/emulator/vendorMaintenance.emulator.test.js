/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

const {describe, it, before} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const admin = require('firebase-admin');
const {planNormalize, applyNormalize} = require('../../scripts/maintenance/normalizeVendors');
const {planRetag, applyRetag} = require('../../scripts/maintenance/retagUntagged');

const PROJECT_ID = 'demo-pennywise';

describe('vendor maintenance scripts', () => {
  let db;
  let parse;

  before(() => {
    parse = require('../../functions/lib/parse');
    if (!admin.apps.length) {
      admin.initializeApp({projectId: PROJECT_ID});
    }
    db = admin.firestore();
  });

  async function seed(uid, docs) {
    for (const [path, data] of docs) {
      await db.doc(path).set(data);
    }
    const expenses = [];
    const snap = await db.collection(`users/${uid}/expense`).get();
    snap.forEach((doc) => expenses.push({id: doc.id, ...doc.data()}));
    const vendorTags = [];
    const tagsSnap = await db.collection(`users/${uid}/vendorTag`).get();
    tagsSnap.forEach((doc) => vendorTags.push({id: doc.id, ...doc.data()}));
    return {expenses, vendorTags};
  }

  it('dry-run writes nothing and apply updates only vendor fields', async () => {
    const uid = `norm-${Date.now()}`;
    const raw = '(JOHN DOE) ****1234@ybl';
    await seed(uid, [
      [`users/${uid}/expense/a`, {
        vendor: raw, cost: 10, date: 1, tags: [], tag: null, modifiedDate: 1,
      }],
      [`users/${uid}/expense/kept`, {
        vendor: 'JOHN DOE ****1234@YBL', vendorRaw: 'old', cost: 11, date: 1,
        tags: ['food'], tag: 'food', modifiedDate: 1,
      }],
    ]);
    const expenses = (await seed(uid, [])).expenses;
    const plan = planNormalize(expenses, parse, 50);
    assert.equal(plan.wouldUpdate, 1);
    const before = (await db.doc(`users/${uid}/expense/a`).get()).data();
    assert.equal(before.vendor, raw);
    await applyNormalize(db, uid, {updates: []}, 50);
    const still = (await db.doc(`users/${uid}/expense/a`).get()).data();
    assert.equal(still.vendor, raw);

    const applied = await applyNormalize(db, uid, plan, 99);
    assert.equal(applied.updated, 1);
    const after = (await db.doc(`users/${uid}/expense/a`).get()).data();
    assert.equal(after.vendor, 'JOHN DOE ****1234@YBL');
    assert.equal(after.vendorRaw, raw);
    assert.equal(after.cost, 10);
    assert.equal(after.date, 1);
    assert.equal(after.modifiedDate, 99);
    const kept = (await db.doc(`users/${uid}/expense/kept`).get()).data();
    assert.equal(kept.vendorRaw, 'old');
    assert.equal(kept.tags[0], 'food');

    const againPlan = planNormalize(
      (await seed(uid, [])).expenses,
      parse,
      100,
    );
    assert.equal(againPlan.wouldUpdate, 0);
    const second = await applyNormalize(db, uid, againPlan, 100);
    assert.equal(second.updated, 0);
    if (applied.undoPath) {
      assert.equal(fs.existsSync(applied.undoPath), true);
    }
  });

  it('retags only untagged unique matches and skips ambiguous and tagged docs', async () => {
    const uid = `retag-${Date.now()}`;
    await seed(uid, [
      [`users/${uid}/expense/open`, {
        vendor: '(JOHN DOE) ****1234@ybl', cost: 10, date: 1, tags: [], tag: null, modifiedDate: 1,
      }],
      [`users/${uid}/expense/tagged`, {
        vendor: 'SHOP 9876543210@PAYTM', cost: 11, date: 1, tags: ['food'], tag: 'food', modifiedDate: 1,
      }],
      [`users/${uid}/expense/amb`, {
        vendor: 'TWINS ****1111@ybl', cost: 12, date: 1, tag: null, modifiedDate: 1,
      }],
      [`users/${uid}/vendorTag/a`, {vendor: 'JOHN DOE JOHNDOE12@okaxis', tag: 'food'}],
      [`users/${uid}/vendorTag/b`, {vendor: 'TWINS ONE@okaxis', tag: 'food'}],
      [`users/${uid}/vendorTag/c`, {vendor: 'TWINS TWO@okaxis', tag: 'rent'}],
    ]);
    const {expenses, vendorTags} = await seed(uid, []);
    const dry = planRetag(expenses, vendorTags, parse, 50);
    assert.equal(dry.wouldUpdate, 1);
    assert.equal(dry.ambiguous, 1);
    assert.equal(dry.skippedTagged, 1);
    const before = (await db.doc(`users/${uid}/expense/open`).get()).data();
    assert.equal(before.tag, null);

    const applied = await applyRetag(db, uid, dry, 77);
    assert.equal(applied.updated, 1);
    const open = (await db.doc(`users/${uid}/expense/open`).get()).data();
    assert.deepEqual(open.tags, ['food']);
    assert.equal(open.tag, 'food');
    assert.equal(open.tagSource, 'vendorTag:name');
    assert.equal(open.modifiedDate, 77);
    assert.equal(open.cost, 10);
    const tagged = (await db.doc(`users/${uid}/expense/tagged`).get()).data();
    assert.deepEqual(tagged.tags, ['food']);
    const amb = (await db.doc(`users/${uid}/expense/amb`).get()).data();
    assert.equal(amb.tag, null);
    assert.equal(amb.tagSource, undefined);

    const again = planRetag((await seed(uid, [])).expenses, vendorTags, parse, 80);
    assert.equal(again.wouldUpdate, 0);
    assert.equal(again.skippedTagged, 2);
  });
});
