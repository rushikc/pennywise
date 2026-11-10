/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

const fs = require('fs');
const path = require('path');
const {
  parseArgs,
  sinceMs,
  initAdmin,
  resolveUid,
  loadExpenses,
  commitPatches,
  writeUndoLog,
  loadParse,
} = require('./lib');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CHECKPOINT_PREFIX = 'backfillPaymentSource-checkpoint-';

function isManualMailId(mailId) {
  if (typeof mailId !== 'string' || !mailId.trim()) {
    return true;
  }
  return UUID_RE.test(mailId.trim());
}

function isGmailMailId(mailId) {
  if (typeof mailId !== 'string') {
    return false;
  }
  const id = mailId.trim();
  if (!id || isManualMailId(id) || id.includes(' ')) {
    return false;
  }
  return /^[0-9a-f]+$/i.test(id) && id.length >= 10;
}

function isMissingPaymentSource(expense) {
  const source = expense && expense.paymentSource;
  if (!source || typeof source !== 'object') {
    return true;
  }
  return source.kind === 'unknown' && !source.last4;
}

function checkpointPath(uid) {
  const repoRoot = path.resolve(__dirname, '../..');
  return path.join(repoRoot, 'temp', `${CHECKPOINT_PREFIX}${uid}.json`);
}

function readCheckpoint(uid, fsImpl = fs) {
  const filePath = checkpointPath(uid);
  if (!fsImpl.existsSync(filePath)) {
    return '';
  }
  try {
    const parsed = JSON.parse(fsImpl.readFileSync(filePath, 'utf8'));
    return typeof parsed.lastId === 'string' ? parsed.lastId : '';
  } catch {
    return '';
  }
}

function writeCheckpoint(uid, lastId, fsImpl = fs) {
  const filePath = checkpointPath(uid);
  fsImpl.mkdirSync(path.dirname(filePath), {recursive: true});
  fsImpl.writeFileSync(filePath, JSON.stringify({lastId}, null, 2));
  return filePath;
}

function selectCandidates(expenses, {limit = 0, afterId = ''} = {}) {
  const sorted = expenses.slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const selected = [];
  const counts = {scanned: expenses.length, noGmailId: 0, hasSource: 0};
  for (const expense of sorted) {
    if (afterId && String(expense.id) <= afterId) {
      continue;
    }
    if (!isMissingPaymentSource(expense)) {
      counts.hasSource += 1;
      continue;
    }
    if (!isGmailMailId(expense.mailId) || expense.user === 'manual' || expense.type === 'manual') {
      counts.noGmailId += 1;
      continue;
    }
    selected.push(expense);
    if (limit > 0 && selected.length >= limit) {
      break;
    }
  }
  return {selected, counts};
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function extractFromMessage({
  message,
  tagList,
  geminiKey,
  fetchImpl,
  parse,
}) {
  const subject = parse.getMailSubject(message);
  const text = parse.messagePlainText(message);
  const parsed = await parse.parseExpenseWithGemini(
    text,
    subject,
    geminiKey,
    fetchImpl,
    undefined,
    {tagList: tagList || []},
  );
  if (!parsed || parsed.ignored) {
    return {status: 'unknown', paymentSource: undefined};
  }
  const paymentSource = parse.normalizePaymentSource(parsed.paymentSource);
  if (paymentSource && paymentSource.kind !== 'unknown' && paymentSource.last4) {
    return {status: 'found', paymentSource};
  }
  return {status: 'unknown', paymentSource};
}

async function runExtraction(candidates, deps) {
  const updates = [];
  let found = 0;
  let unknown = 0;
  let errors = 0;
  for (const expense of candidates) {
    try {
      const fetched = await deps.getMessage({
        accessToken: deps.accessToken,
        id: expense.mailId,
        format: 'full',
        fetchImpl: deps.fetchImpl,
      });
      if (!fetched.ok) {
        errors += 1;
        continue;
      }
      const extracted = await extractFromMessage({
        expense,
        message: fetched.payload,
        banks: deps.banks,
        tagList: deps.tagList,
        geminiKey: deps.geminiKey,
        fetchImpl: deps.fetchImpl,
        parse: deps.parse,
      });
      if (extracted.status === 'found') {
        found += 1;
        updates.push({
          id: expense.id,
          patch: {paymentSource: extracted.paymentSource},
          before: {
            paymentSource: expense.paymentSource === undefined ? '__absent__' : expense.paymentSource,
            modifiedDate: expense.modifiedDate,
          },
        });
      } else {
        unknown += 1;
      }
    } catch {
      errors += 1;
    }
    if (deps.sleepMs > 0) {
      await deps.sleep(deps.sleepMs);
    }
  }
  return {updates, found, unknown, errors};
}

async function loadBanks(db, uid) {
  const snap = await db.doc(`users/${uid}/config/emailParseBanks`).get();
  if (!snap.exists) {
    return [];
  }
  return Array.isArray(snap.data().banks) ? snap.data().banks : [];
}

async function loadTagList(db, uid) {
  const snap = await db.doc(`users/${uid}/config/tags`).get();
  if (!snap.exists) {
    return [];
  }
  const list = snap.data() && snap.data().tagList;
  return Array.isArray(list) ? list.filter((item) => typeof item === 'string') : [];
}

function selectStripBankCandidates(expenses) {
  const selected = [];
  const counts = {scanned: expenses.length, withBank: 0, withUpiHandle: 0};
  for (const expense of expenses) {
    const source = expense && expense.paymentSource;
    if (!source || typeof source !== 'object') {
      continue;
    }
    const hasBank = Object.prototype.hasOwnProperty.call(source, 'bank');
    const hasUpi = Object.prototype.hasOwnProperty.call(source, 'upiHandle');
    if (hasBank) {
      counts.withBank += 1;
    }
    if (hasUpi) {
      counts.withUpiHandle += 1;
    }
    if (hasBank || hasUpi) {
      selected.push(expense);
    }
  }
  return {selected, counts};
}

function catalogMergeCounts(sources, parse) {
  const before = Array.isArray(sources) ? sources.length : 0;
  const migrated = parse.migratePaymentSourceCatalog(sources || []);
  return {
    catalogBefore: before,
    catalogAfter: migrated.length,
    catalogWouldMerge: Math.max(0, before - migrated.length),
    sources: migrated,
  };
}

async function applyStripBank(db, uid, updates, catalogSources, nowMs, parse) {
  if (updates.length > 0) {
    await commitPatches(db, uid, updates, nowMs);
  }
  const nextCatalog = parse.migratePaymentSourceCatalog(catalogSources);
  await db.doc(`users/${uid}/config/paymentSources`).set({
    sources: nextCatalog,
    modifiedDate: nowMs,
  }, {merge: true});
  const undoDocs = updates.map((item) => ({id: item.id, before: item.before}));
  undoDocs.push({id: 'config/paymentSources', before: {sources: catalogSources || []}});
  const undoPath = writeUndoLog('stripPaymentSourceBank', uid, undoDocs.map((item) => ({
    id: item.id,
    before: item.before,
    patch: {},
  })));
  return {updated: updates.length, catalogRows: nextCatalog.length, undoPath};
}

function buildStripBankUpdates(expenses, fieldDelete) {
  const {selected, counts} = selectStripBankCandidates(expenses);
  const updates = selected.map((expense) => {
    const source = expense.paymentSource;
    const patch = {};
    if (Object.prototype.hasOwnProperty.call(source, 'bank')) {
      patch['paymentSource.bank'] = fieldDelete;
    }
    if (Object.prototype.hasOwnProperty.call(source, 'upiHandle')) {
      patch['paymentSource.upiHandle'] = fieldDelete;
    }
    return {
      id: expense.id,
      patch,
      before: {
        paymentSource: source,
        modifiedDate: expense.modifiedDate,
      },
    };
  });
  return {updates, counts};
}

async function applyBackfill(db, uid, updates, nowMs, parse) {
  if (updates.length === 0) {
    return {updated: 0, undoPath: null};
  }
  await commitPatches(db, uid, updates, nowMs);
  const catalogSnap = await db.doc(`users/${uid}/config/paymentSources`).get();
  let sources = catalogSnap.exists && Array.isArray(catalogSnap.data().sources)
    ? catalogSnap.data().sources
    : [];
  for (const item of updates) {
    sources = parse.upsertPaymentSourceCatalog(sources, item.patch.paymentSource);
  }
  await db.doc(`users/${uid}/config/paymentSources`).set({
    sources,
    modifiedDate: nowMs,
  }, {merge: true});
  const undoPath = writeUndoLog('backfillPaymentSource', uid, updates);
  return {updated: updates.length, undoPath};
}

async function main(argv = process.argv, overrides = {}) {
  const args = parseArgs(argv);
  if (!args.email) {
    console.error('Usage: node scripts/maintenance/backfillPaymentSource.js --email <me> [--since YYYY-MM-DD] [--limit N] [--strip-bank] [--apply]');
    process.exitCode = 1;
    return {error: 'email required'};
  }
  const parse = overrides.parse || loadParse();
  const admin = overrides.admin || initAdmin();
  const uid = overrides.uid || await resolveUid(admin, args.email);
  const cutoffMs = sinceMs(args.since || '');
  const db = overrides.db || admin.firestore();
  const expenses = overrides.expenses || await loadExpenses(db, uid, cutoffMs);
  if (args.stripBank) {
    const catalogSnap = overrides.catalogSnap || await db.doc(`users/${uid}/config/paymentSources`).get();
    const catalogSources = catalogSnap.exists && Array.isArray(catalogSnap.data().sources)
      ? catalogSnap.data().sources
      : [];
    const fieldDelete = overrides.fieldDelete || {__delete: true};
    const {updates, counts} = buildStripBankUpdates(expenses, fieldDelete);
    const catalog = catalogMergeCounts(catalogSources, parse);
    const report = {
      mode: args.apply ? 'APPLY' : 'dry-run',
      stripBank: true,
      scanned: counts.scanned,
      withBank: counts.withBank,
      withUpiHandle: counts.withUpiHandle,
      wouldUpdate: updates.length,
      catalogBefore: catalog.catalogBefore,
      catalogAfter: catalog.catalogAfter,
      catalogWouldMerge: catalog.catalogWouldMerge,
    };
    if (!args.apply) {
      console.log(JSON.stringify(report));
      return report;
    }
    const nowMs = overrides.nowMs || Date.now();
    const applied = await applyStripBank(db, uid, updates, catalogSources, nowMs, parse);
    const out = {...report, updated: applied.updated, undoPath: applied.undoPath};
    console.log(JSON.stringify(out));
    return out;
  }
  const afterId = overrides.afterId !== undefined ? overrides.afterId : readCheckpoint(uid, overrides.fs);
  const {selected, counts} = selectCandidates(expenses, {limit: args.limit, afterId});
  const report = {
    mode: args.apply ? 'APPLY' : 'dry-run',
    scanned: counts.scanned,
    found: 0,
    unknown: 0,
    noGmailId: counts.noGmailId,
    errors: 0,
    wouldUpdate: 0,
  };
  const geminiKey = overrides.geminiKey || process.env.GEMINI_API_KEY || '';
  const canExtract = Boolean(overrides.getMessage || (geminiKey && (args.apply || overrides.extractOnDryRun)));
  if (!canExtract) {
    report.wouldUpdate = selected.length;
    console.log(JSON.stringify(report));
    return report;
  }
  if (args.apply && !geminiKey && !overrides.getMessage) {
    throw new Error('GEMINI_API_KEY is required for --apply.');
  }
  const banks = overrides.banks || await loadBanks(db, uid);
  const tagList = overrides.tagList || await loadTagList(db, uid);
  const projectId = process.env.GCLOUD_PROJECT || process.env.REACT_APP_FIREBASE_PROJECT_ID;
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.REACT_APP_GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET || '';
  let accessToken = overrides.accessToken;
  let getMessage = overrides.getMessage;
  if (!getMessage || !accessToken) {
    const {createTokenStore} = overrides.tokenStoreModule || require('../../functions/gmail/tokenStore');
    const gmailClient = overrides.gmailClient || require('../../functions/gmail/gmailClient');
    const tokenStore = overrides.tokenStore || createTokenStore();
    const refreshToken = await tokenStore.readRefreshToken(projectId, uid);
    accessToken = accessToken || await gmailClient.refreshAccessToken({
      refreshToken,
      clientId,
      clientSecret,
      fetchImpl: overrides.fetchImpl,
    });
    getMessage = getMessage || gmailClient.getMessage;
  }
  const extracted = await runExtraction(selected, {
    parse,
    banks,
    tagList,
    geminiKey,
    fetchImpl: overrides.fetchImpl,
    getMessage: overrides.getMessage || getMessage,
    accessToken,
    sleep: overrides.sleep || sleep,
    sleepMs: overrides.sleepMs === undefined ? 400 : overrides.sleepMs,
  });
  report.found = extracted.found;
  report.unknown = extracted.unknown;
  report.errors = extracted.errors;
  report.wouldUpdate = extracted.updates.length;
  if (!args.apply) {
    console.log(JSON.stringify(report));
    return report;
  }
  const nowMs = overrides.nowMs || Date.now();
  const applied = await applyBackfill(db, uid, extracted.updates, nowMs, parse);
  if (selected.length > 0) {
    writeCheckpoint(uid, selected[selected.length - 1].id, overrides.fs);
  }
  const out = {
    ...report,
    updated: applied.updated,
    undoPath: applied.undoPath,
  };
  console.log(JSON.stringify({
    mode: out.mode,
    scanned: out.scanned,
    found: out.found,
    unknown: out.unknown,
    noGmailId: out.noGmailId,
    errors: out.errors,
    wouldUpdate: out.wouldUpdate,
    updated: out.updated,
    undoPath: out.undoPath,
  }));
  return out;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = {
  isManualMailId,
  isGmailMailId,
  isMissingPaymentSource,
  selectCandidates,
  selectStripBankCandidates,
  extractFromMessage,
  applyBackfill,
  applyStripBank,
  readCheckpoint,
  writeCheckpoint,
  main,
};
