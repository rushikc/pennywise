/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

const fs = require('fs');
const path = require('path');

const BATCH_LIMIT = 400;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function loadParse() {
  try {
    return require('../../functions/lib/parse');
  } catch (error) {
    const err = new Error('Run npm run build --prefix functions before this script.');
    err.cause = error;
    throw err;
  }
}

function parseArgs(argv) {
  const args = {apply: false, stripBank: false, email: '', since: '', limit: 0};
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--apply') {
      args.apply = true;
    } else if (token === '--strip-bank') {
      args.stripBank = true;
    } else if (token === '--email') {
      args.email = argv[++i] || '';
    } else if (token === '--since') {
      args.since = argv[++i] || '';
    } else if (token === '--limit') {
      args.limit = Number(argv[++i] || 0);
    }
  }
  return args;
}

function sinceMs(since) {
  if (!since) {
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) {
    throw new Error('--since must be YYYY-MM-DD.');
  }
  const [year, month, day] = since.split('-').map(Number);
  return Date.UTC(year, month - 1, day) - IST_OFFSET_MS;
}

function inSinceWindow(expense, cutoffMs) {
  if (cutoffMs == null) {
    return true;
  }
  return Number(expense.date) >= cutoffMs;
}

function maskSample(value) {
  const text = String(value == null ? '' : value);
  if (text.length <= 4) {
    return '****';
  }
  return `****${text.slice(-4)}`;
}

function initAdmin() {
  const admin = require('firebase-admin');
  const repoRoot = path.resolve(__dirname, '../..');
  require('dotenv').config({path: path.join(repoRoot, '.env')});
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  const projectId = emulatorHost
    ? process.env.GCLOUD_PROJECT
    : process.env.REACT_APP_FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new Error(emulatorHost
      ? 'GCLOUD_PROJECT is required when FIRESTORE_EMULATOR_HOST is set.'
      : 'REACT_APP_FIREBASE_PROJECT_ID is missing from the repo root .env.');
  }
  if (!admin.apps.length) {
    if (emulatorHost) {
      admin.initializeApp({projectId});
    } else {
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId,
      });
    }
  }
  return admin;
}

async function resolveUid(admin, email) {
  const user = await admin.auth().getUserByEmail(email);
  return user.uid;
}

async function loadExpenses(db, uid, cutoffMs) {
  const snap = await db.collection(`users/${uid}/expense`).get();
  const expenses = [];
  snap.forEach((doc) => {
    const data = doc.data() || {};
    const row = {id: doc.id, ...data};
    if (inSinceWindow(row, cutoffMs)) {
      expenses.push(row);
    }
  });
  return expenses;
}

async function loadVendorTags(db, uid) {
  const snap = await db.collection(`users/${uid}/vendorTag`).get();
  const tags = [];
  snap.forEach((doc) => tags.push({id: doc.id, ...doc.data()}));
  return tags;
}

async function commitPatches(db, uid, updates, nowMs) {
  for (let i = 0; i < updates.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    const slice = updates.slice(i, i + BATCH_LIMIT);
    for (const item of slice) {
      batch.update(db.doc(`users/${uid}/expense/${item.id}`), {
        ...item.patch,
        modifiedDate: nowMs,
      });
    }
    await batch.commit();
  }
}

function writeUndoLog(scriptName, uid, updates) {
  const repoRoot = path.resolve(__dirname, '../..');
  const dir = path.join(repoRoot, 'temp');
  fs.mkdirSync(dir, {recursive: true});
  const filePath = path.join(dir, `${scriptName}-${Date.now()}.json`);
  const docs = updates.map((item) => ({id: item.id, before: item.before}));
  fs.writeFileSync(filePath, JSON.stringify({script: scriptName, uid, docs}, null, 2));
  return filePath;
}

module.exports = {
  BATCH_LIMIT,
  loadParse,
  parseArgs,
  sinceMs,
  inSinceWindow,
  maskSample,
  initAdmin,
  resolveUid,
  loadExpenses,
  loadVendorTags,
  commitPatches,
  writeUndoLog,
};
