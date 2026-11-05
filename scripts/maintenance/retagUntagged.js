/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

const {
  parseArgs,
  sinceMs,
  maskSample,
  initAdmin,
  resolveUid,
  loadExpenses,
  loadVendorTags,
  commitPatches,
  writeUndoLog,
  loadParse,
} = require('./lib');

function isUntaggedExpense(expense) {
  const tagsEmpty = !Array.isArray(expense.tags) || expense.tags.length === 0;
  return tagsEmpty && expense.tag == null;
}

function planRetag(expenses, vendorTags, parse, nowMs) {
  const updates = [];
  const samples = [];
  const counts = {
    scanned: expenses.length,
    candidates: 0,
    skippedTagged: 0,
    ambiguous: 0,
    noMatch: 0,
    tagTier: {exact: 0, upi: 0, name: 0, masked: 0},
  };
  for (const expense of expenses) {
    if (!isUntaggedExpense(expense)) {
      counts.skippedTagged += 1;
      continue;
    }
    counts.candidates += 1;
    const match = parse.resolveVendorTagTiered(expense.vendor || '', vendorTags);
    if (match && match.ambiguous) {
      counts.ambiguous += 1;
      continue;
    }
    if (!match || !match.tag) {
      counts.noMatch += 1;
      continue;
    }
    const tagged = parse.withTags({}, parse.normalizeTags(match.tag, []).tags);
    counts.tagTier[match.tier] += 1;
    updates.push({
      id: expense.id,
      patch: {
        tags: tagged.tags,
        tag: tagged.tag,
        tagSource: `vendorTag:${match.tier}`,
      },
      before: {
        tags: expense.tags === undefined ? '__absent__' : expense.tags,
        tag: expense.tag === undefined ? null : expense.tag,
        tagSource: expense.tagSource === undefined ? null : expense.tagSource,
        modifiedDate: expense.modifiedDate,
      },
    });
    if (samples.length < 5) {
      samples.push({id: expense.id, vendor: maskSample(expense.vendor), tier: match.tier});
    }
  }
  return {
    ...counts,
    wouldUpdate: updates.length,
    samples,
    updates,
    nowMs,
  };
}

async function applyRetag(db, uid, plan, nowMs) {
  if (plan.updates.length === 0) {
    return {updated: 0, undoPath: null};
  }
  await commitPatches(db, uid, plan.updates, nowMs);
  const undoPath = writeUndoLog('retagUntagged', uid, plan.updates);
  return {updated: plan.updates.length, undoPath};
}

async function main(argv = process.argv) {
  const args = parseArgs(argv);
  if (!args.email) {
    console.error('Usage: node scripts/maintenance/retagUntagged.js --email <me> [--since YYYY-MM-DD] [--apply]');
    process.exit(1);
  }
  const parse = loadParse();
  const admin = initAdmin();
  const uid = await resolveUid(admin, args.email);
  const cutoffMs = sinceMs(args.since || '');
  const db = admin.firestore();
  const expenses = await loadExpenses(db, uid, cutoffMs);
  const vendorTags = await loadVendorTags(db, uid);
  const nowMs = Date.now();
  const plan = planRetag(expenses, vendorTags, parse, nowMs);
  const report = {
    mode: args.apply ? 'APPLY' : 'dry-run',
    scanned: plan.scanned,
    candidates: plan.candidates,
    wouldUpdate: plan.wouldUpdate,
    skippedTagged: plan.skippedTagged,
    ambiguous: plan.ambiguous,
    noMatch: plan.noMatch,
    tagTier: plan.tagTier,
    samples: plan.samples,
  };
  console.log(JSON.stringify(report));
  if (!args.apply) {
    return report;
  }
  const result = await applyRetag(db, uid, plan, nowMs);
  console.log(JSON.stringify({updated: result.updated, undoPath: result.undoPath}));
  return {...report, ...result};
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = {planRetag, applyRetag, isUntaggedExpense, main};
