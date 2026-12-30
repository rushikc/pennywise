/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

const {detect, mergedTags, defaultRules} = require('../dedupe/rules');
const {shouldScanExpense, shouldWriteKeepTags, pickReviewSurvivor, mergeRuleset} =
  require('../dedupe/apply');
const {advanceCursor, readCursor} = require('./cursor');
const {
  addedMessageIds,
  getMessage,
  getProfile,
  listHistory,
  listMessages,
} = require('./gmailClient');

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function emptyIngestStats() {
  return {
    gemini: 0,
    unparsed: 0,
    skippedBank: 0,
    existing: 0,
    tagged: 0,
    untagged: 0,
    ignored: 0,
    geminiErrors: {},
    paymentSourceFound: 0,
    paymentSourceMissing: 0,
  };
}

function bumpGeminiError(stats, code) {
  if (!code) {
    return;
  }
  stats.geminiErrors[code] = (stats.geminiErrors[code] || 0) + 1;
}

function recordIngestResult(stats, result) {
  if (!stats || !result) {
    return;
  }
  if (result.parser === 'gemini') {
    stats.gemini += 1;
  }
  if (result.geminiError) {
    bumpGeminiError(stats, result.geminiError);
  }
  if (result.reason === 'bank') {
    stats.skippedBank += 1;
  }
  if (result.reason === 'unparsed') {
    stats.unparsed += 1;
  }
  if (result.reason === 'ignored') {
    stats.ignored += 1;
  }
  if (result.reason === 'processed' || (result.created === false && !result.skipped && !result.reason)) {
    stats.existing += 1;
  }
  if (result.created) {
    const tags = result.expense && Array.isArray(result.expense.tags) ? result.expense.tags : [];
    if (tags.length > 0) {
      stats.tagged += 1;
    } else {
      stats.untagged += 1;
    }
    const source = result.expense && result.expense.paymentSource;
    if (source && source.kind !== 'unknown' && source.last4) {
      stats.paymentSourceFound += 1;
    } else {
      stats.paymentSourceMissing += 1;
    }
  }
}

function loadParse() {
  return require('../lib/parse');
}

function expensePath(uid, messageId) {
  return `users/${uid}/expense/${messageId}`;
}

function processedIdPath(uid, messageId) {
  return `users/${uid}/private/gmail/processedIds/${messageId}`;
}

function gmailPrivatePath(uid) {
  return `users/${uid}/private/gmail`;
}

function emailParseBanksPath(uid) {
  return `users/${uid}/config/emailParseBanks`;
}

function tagsConfigPath(uid) {
  return `users/${uid}/config/tags`;
}

function paymentSourcesPath(uid) {
  return `users/${uid}/config/paymentSources`;
}

function dedupeRulesPath(uid) {
  return `users/${uid}/config/dedupeRules`;
}

function ingestDocPaths(uid, messageId) {
  return [
    expensePath(uid, messageId),
    processedIdPath(uid, messageId),
    gmailPrivatePath(uid),
    emailParseBanksPath(uid),
    tagsConfigPath(uid),
    paymentSourcesPath(uid),
    dedupeRulesPath(uid),
  ];
}

function expenseRef(db, uid, messageId) {
  return db.doc(expensePath(uid, messageId));
}

function processedIdRef(db, uid, messageId) {
  return db.doc(processedIdPath(uid, messageId));
}

function isAlreadyExists(error) {
  return Boolean(error) && (
    error.code === 6 ||
    error.code === 'already-exists' ||
    error.code === 'ALREADY_EXISTS'
  );
}

function gmailListFailed() {
  const err = new Error('gmail_list_failed');
  err.code = 'failed-precondition';
  return err;
}

function gmailFetchFailed() {
  const err = new Error('gmail_fetch_failed');
  err.code = 'failed-precondition';
  return err;
}

async function loadUserBanks(db, uid) {
  const snap = await db.doc(emailParseBanksPath(uid)).get();
  if (!snap.exists) {
    return [];
  }
  return Array.isArray(snap.data().banks) ? snap.data().banks : [];
}

function hasMatchStrings(banks) {
  return banks.some((bank) => ((bank && bank.matchStrings) || [])
    .some((phrase) => String(phrase).trim()));
}

async function loadVendorTags(db, uid) {
  const snap = await db.collection(`users/${uid}/vendorTag`).get();
  const tags = [];
  snap.forEach((doc) => tags.push({id: doc.id, ...doc.data()}));
  return tags;
}

async function loadUserTagList(db, uid) {
  const snap = await db.doc(tagsConfigPath(uid)).get();
  if (!snap.exists) {
    return [];
  }
  const list = snap.data() && snap.data().tagList;
  return Array.isArray(list) ? list.filter((item) => typeof item === 'string') : [];
}

async function writeIgnoredMarker(db, uid, messageId, nowMs) {
  try {
    await processedIdRef(db, uid, messageId).create({mailId: messageId, at: nowMs, status: 'ignored'});
  } catch (error) {
    if (isAlreadyExists(error)) {
      return {created: false, skipped: true, reason: 'processed', parser: null};
    }
    throw error;
  }
  return {created: false, skipped: true, reason: 'ignored', parser: 'gemini'};
}

async function saveParsedExpense(db, uid, message, parsed, tagList, nowMs, extras = {}) {
  const parse = loadParse();
  const messageId = message.id;
  const vendor = parse.canonicalizeVendor(parsed.vendor);
  const rawTags = Array.isArray(parsed.tags) ? parsed.tags : [];
  const tagged = parse.normalizeTags(rawTags[0], rawTags.slice(1), {tagList: tagList || []});
  const expense = {
    cost: parsed.cost,
    costType: parsed.costType,
    vendor,
    tags: tagged.tags,
    tag: tagged.tags[0] || null,
    type: parsed.type,
    date: parse.mailDateFromMessage(message, nowMs),
    modifiedDate: nowMs,
    mailId: messageId,
    operation: 'add',
    user: parse.extractUsername(parse.getMailSenderReceiver(message).receiverEmail),
    parseSource: 'gemini',
  };
  if (String(parsed.vendor) !== vendor) {
    expense.vendorRaw = String(parsed.vendor);
  }
  if (tagged.tags.length > 0) {
    expense.tagSource = extras.tagSource || 'gemini';
  }
  if (typeof parsed.confidence === 'number' && !isNaN(parsed.confidence)) {
    expense.geminiConfidence = parsed.confidence;
  }
  const paymentSource = parse.normalizePaymentSource(parsed.paymentSource);
  if (paymentSource && (paymentSource.kind !== 'unknown' || paymentSource.last4)) {
    expense.paymentSource = paymentSource;
  }
  const batch = db.batch();
  batch.create(processedIdRef(db, uid, messageId), {mailId: messageId, at: nowMs});
  batch.create(expenseRef(db, uid, messageId), expense);
  if (paymentSource && parse.paymentSourceKey(paymentSource)) {
    const catalogRef = db.doc(paymentSourcesPath(uid));
    const catalogSnap = await catalogRef.get();
    const existing = catalogSnap.exists && Array.isArray(catalogSnap.data().sources)
      ? catalogSnap.data().sources
      : [];
    const next = parse.upsertPaymentSourceCatalog(existing, paymentSource);
    batch.set(catalogRef, {sources: next, modifiedDate: nowMs}, {merge: true});
  }
  try {
    await batch.commit();
  } catch (error) {
    if (isAlreadyExists(error)) {
      return {created: false, parser: 'gemini'};
    }
    throw error;
  }
  return {
    created: true,
    expense: {id: messageId, ...expense},
    parser: 'gemini',
  };
}

async function applyDedupe(db, uid, nowMs) {
  const cutoff = nowMs - 7 * 24 * 60 * 60 * 1000;
  const snap = await db.collection(`users/${uid}/expense`).where('date', '>=', cutoff).get();
  const expenses = [];
  snap.forEach((doc) => {
    const data = doc.data() || {};
    if (!shouldScanExpense(data)) {
      return;
    }
    expenses.push({id: doc.id, ...data});
  });
  let ruleset = defaultRules;
  try {
    const rulesDoc = await db.doc(dedupeRulesPath(uid)).get();
    if (rulesDoc.exists && rulesDoc.data()) {
      ruleset = mergeRuleset(defaultRules, rulesDoc.data());
    }
  } catch (error) {
    ruleset = defaultRules;
  }
  const {pairs, needsReview} = detect(expenses, ruleset);
  const writes = [];
  for (const pair of pairs) {
    const merged = mergedTags(pair.keep, pair.drop);
    if (shouldWriteKeepTags(pair.keep, merged)) {
      const data = {
        tags: merged.tags,
        tag: merged.tags[0] || null,
        modifiedDate: nowMs,
      };
      if (merged.description) {
        data.description = merged.description;
      }
      if (merged.share !== undefined) {
        data.share = merged.share;
      }
      writes.push({
        ref: expenseRef(db, uid, pair.keep.id),
        data,
      });
    }
    writes.push({
      ref: expenseRef(db, uid, pair.drop.id),
      data: {
        duplicateOf: pair.keep.id,
        dupeStatus: 'auto',
        dupeRule: pair.rule,
        modifiedDate: nowMs,
      },
    });
  }
  for (const review of needsReview) {
    const {keep, drop} = pickReviewSurvivor(review.a, review.b);
    writes.push({
      ref: expenseRef(db, uid, drop.id),
      data: {
        dupeCandidateOf: keep.id,
        dupeStatus: 'pending',
        dupeRule: `review:${review.reason}`,
        modifiedDate: nowMs,
      },
    });
  }
  for (const write of writes) {
    await write.ref.set(write.data, {merge: true});
  }
  return {pairCount: pairs.length, reviewCount: needsReview.length};
}

function metadataHaystack(message) {
  const parse = loadParse();
  const subject = parse.getMailSubject(message);
  const snippet = message && message.snippet ? String(message.snippet) : '';
  return `${subject}\n${snippet}`;
}

async function parseAndSaveMessage({
  db, uid, message, banks, vendorTags, tagList, geminiKey, fetchImpl, nowMs,
}) {
  const parse = loadParse();
  const subject = parse.getMailSubject(message);
  const text = parse.messagePlainText(message);
  const haystack = `${subject}\n${text}`;
  const matchedBank = parse.findEmailParseBankMatch(haystack, banks);
  if (!matchedBank) {
    return {skipped: true, reason: 'bank', parser: null};
  }
  if (!geminiKey) {
    return {skipped: true, reason: 'unparsed', parser: null, geminiError: 'noKey'};
  }
  let geminiError = null;
  const onStatus = (status) => {
    geminiError = status;
  };
  const vendorHints = parse.selectVendorHints(haystack, vendorTags);
  let parsed;
  try {
    parsed = await parse.parseExpenseWithGemini(
      text,
      subject,
      geminiKey,
      fetchImpl,
      onStatus,
      {tagList: tagList || [], vendorHints},
    );
  } catch {
    geminiError = geminiError || 'network';
    return {skipped: true, reason: 'unparsed', parser: null, geminiError};
  }
  if (!parsed) {
    return {skipped: true, reason: 'unparsed', parser: null, geminiError};
  }
  if (parsed.ignored) {
    return writeIgnoredMarker(db, uid, message.id, nowMs);
  }
  const saved = await saveParsedExpense(db, uid, message, parsed, tagList || [], nowMs, {matchedBank});
  return {...saved, geminiError: null};
}

async function ingestMessageById({
  db, uid, id, accessToken, banks, vendorTags, tagList, geminiKey, fetchImpl, nowMs,
}) {
  const marker = await processedIdRef(db, uid, id).get();
  if (marker.exists) {
    return {created: false, skipped: true, reason: 'processed', parser: null};
  }
  const parse = loadParse();
  const meta = await getMessage({accessToken, id, format: 'metadata', fetchImpl});
  if (!meta.ok) {
    if (meta.status === 404) {
      return {skipped: true, reason: 'fetch'};
    }
    throw gmailFetchFailed();
  }
  if (!parse.findEmailParseBankMatch(metadataHaystack(meta.payload), banks)) {
    return {skipped: true, reason: 'bank'};
  }
  const full = await getMessage({accessToken, id, format: 'full', fetchImpl});
  if (!full.ok) {
    if (full.status === 404) {
      return {skipped: true, reason: 'fetch'};
    }
    throw gmailFetchFailed();
  }
  return parseAndSaveMessage({
    db,
    uid,
    message: full.payload,
    banks,
    vendorTags,
    tagList,
    geminiKey,
    fetchImpl,
    nowMs,
  });
}

async function collectHistoryIds({accessToken, startHistoryId, fetchImpl}) {
  const ids = [];
  let pageToken;
  let latestHistoryId = startHistoryId;
  for (;;) {
    const result = await listHistory({accessToken, startHistoryId, pageToken, fetchImpl});
    if (!result.ok && result.status === 404) {
      return {stale: true, ids: []};
    }
    if (!result.ok) {
      const err = new Error('gmail_history_failed');
      err.code = 'failed-precondition';
      throw err;
    }
    ids.push(...addedMessageIds(result.payload));
    if (result.payload.historyId) {
      latestHistoryId = String(result.payload.historyId);
    }
    pageToken = result.payload.nextPageToken;
    if (!pageToken) {
      break;
    }
  }
  return {stale: false, ids: [...new Set(ids)], latestHistoryId};
}

async function fallbackList({accessToken, banks, lastProcessedAt, fetchImpl, nowMs}) {
  const parse = loadParse();
  const afterMs = lastProcessedAt || (nowMs - THIRTY_DAYS_MS);
  const q = parse.gmailSearchQuery(banks, afterMs);
  const ids = [];
  let pageToken;
  for (;;) {
    const result = await listMessages({accessToken, q, pageToken, fetchImpl});
    if (!result.ok) {
      throw gmailListFailed();
    }
    ids.push(...((result.payload.messages || []).map((item) => item.id).filter(Boolean)));
    pageToken = result.payload.nextPageToken || null;
    if (!pageToken) {
      break;
    }
  }
  return {ids: [...new Set(ids)], q};
}

async function runBackfillPage({
  db,
  uid,
  cursor,
  accessToken,
  banks,
  vendorTags,
  tagList,
  geminiKey,
  fetchImpl,
  nowMs,
  messageCap,
  stats,
}) {
  if (!cursor.backfillAfterMs || cursor.backfillDone) {
    return {ran: false, created: 0, processed: 0};
  }
  const parse = loadParse();
  const q = parse.gmailSearchQuery(banks, cursor.backfillAfterMs);
  const listed = await listMessages({
    accessToken,
    q,
    pageToken: cursor.backfillPageToken || undefined,
    fetchImpl,
  });
  if (!listed.ok) {
    return {ran: true, created: 0, processed: 0};
  }
  const ids = ((listed.payload && listed.payload.messages) || []).map((item) => item.id).filter(Boolean)
    .slice(0, messageCap);
  let created = 0;
  for (const id of ids) {
    const result = await ingestMessageById({
      db,
      uid,
      id,
      accessToken,
      banks,
      vendorTags,
      tagList,
      geminiKey,
      fetchImpl,
      nowMs,
    });
    recordIngestResult(stats, result);
    if (result && result.created) {
      created += 1;
    }
  }
  const nextToken = listed.payload && listed.payload.nextPageToken;
  await db.doc(gmailPrivatePath(uid)).set({
    backfillPageToken: nextToken || null,
    backfillDone: !nextToken,
    lastProcessedAt: nowMs,
  }, {merge: true});
  return {ran: true, created, processed: ids.length};
}

async function processConnectedUser({
  db,
  uid,
  accessToken,
  geminiKey,
  fetchImpl,
  nowMs = Date.now(),
  messageCap = 50,
}) {
  const cursor = await readCursor(db, uid);
  const stats = emptyIngestStats();
  if (!cursor || cursor.status !== 'connected') {
    return {processed: 0, skipped: true, ...stats};
  }
  const banks = await loadUserBanks(db, uid);
  // With nothing to match, a run would page past the backfill and move the
  // cursor over mail it never imported. Wait until the user adds a bank.
  if (!hasMatchStrings(banks)) {
    return {processed: 0, created: 0, skipped: true, ...stats};
  }
  const vendorTags = await loadVendorTags(db, uid);
  const tagList = await loadUserTagList(db, uid);
  const startedHistoryId = cursor.historyId;
  let backfill = {ran: false, created: 0, processed: 0};
  let messageIds = [];
  let nextHistoryId = startedHistoryId;
  let fallbackQuery = null;
  let created = 0;
  let ingestError = null;
  try {
    backfill = await runBackfillPage({
      db,
      uid,
      cursor,
      accessToken,
      banks,
      vendorTags,
      tagList,
      geminiKey,
      fetchImpl,
      nowMs,
      messageCap,
      stats,
    });
    created += backfill.created || 0;
    if (startedHistoryId) {
      const history = await collectHistoryIds({
        accessToken,
        startHistoryId: startedHistoryId,
        fetchImpl,
      });
      if (history.stale) {
        const listed = await fallbackList({
          accessToken,
          banks,
          lastProcessedAt: cursor.lastProcessedAt,
          fetchImpl,
          nowMs,
        });
        messageIds = listed.ids;
        fallbackQuery = listed.q;
        const profile = await getProfile({accessToken, fetchImpl});
        if (!profile.ok) {
          throw gmailListFailed();
        }
        nextHistoryId = profile.payload.historyId ? String(profile.payload.historyId) : startedHistoryId;
      } else {
        messageIds = history.ids;
        nextHistoryId = history.latestHistoryId || startedHistoryId;
      }
    }
    for (const id of messageIds) {
      const result = await ingestMessageById({
        db,
        uid,
        id,
        accessToken,
        banks,
        vendorTags,
        tagList,
        geminiKey,
        fetchImpl,
        nowMs,
      });
      recordIngestResult(stats, result);
      if (result && result.created) {
        created += 1;
      }
    }
  } catch (error) {
    ingestError = error;
  }
  if (created > 0 || ingestError) {
    try {
      await applyDedupe(db, uid, nowMs);
    } catch (dedupeError) {
      if (!ingestError) {
        throw dedupeError;
      }
    }
  }
  if (ingestError) {
    throw ingestError;
  }
  if (nextHistoryId) {
    await advanceCursor(db, uid, startedHistoryId, nextHistoryId, {lastProcessedAt: nowMs});
  }
  const processed = messageIds.length + (backfill.processed || 0);
  return {processed, created, noop: processed === 0, fallbackQuery, ...stats};
}

module.exports = {
  processConnectedUser,
  parseAndSaveMessage,
  ingestMessageById,
  saveParsedExpense,
  applyDedupe,
  runBackfillPage,
  ingestDocPaths,
  processedIdPath,
  expensePath,
  THIRTY_DAYS_MS,
  emptyIngestStats,
};
