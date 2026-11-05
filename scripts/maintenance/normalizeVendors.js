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
  commitPatches,
  writeUndoLog,
  loadParse,
} = require('./lib');

function planNormalize(expenses, parse, nowMs) {
  const updates = [];
  const samples = [];
  for (const expense of expenses) {
    const current = expense.vendor == null ? '' : String(expense.vendor);
    const next = parse.normalizeVendor(current);
    // Skip case/whitespace-only differences: only structural fixes (brackets, UPI labels, id order) are worth a write.
    if (current === next || current.trim().replace(/\s+/g, ' ').toUpperCase() === next) {
      continue;
    }
    const patch = {vendor: next};
    const before = {vendor: expense.vendor, modifiedDate: expense.modifiedDate};
    if (expense.vendorRaw == null) {
      patch.vendorRaw = current;
      before.vendorRaw = null;
    }
    updates.push({id: expense.id, patch, before});
    if (samples.length < 5) {
      samples.push({id: expense.id, from: maskSample(current), to: maskSample(next)});
    }
  }
  return {
    scanned: expenses.length,
    wouldUpdate: updates.length,
    samples,
    updates,
    nowMs,
  };
}

async function applyNormalize(db, uid, plan, nowMs) {
  if (plan.updates.length === 0) {
    return {updated: 0, undoPath: null};
  }
  await commitPatches(db, uid, plan.updates, nowMs);
  const undoPath = writeUndoLog('normalizeVendors', uid, plan.updates);
  return {updated: plan.updates.length, undoPath};
}

async function main(argv = process.argv) {
  const args = parseArgs(argv);
  if (!args.email) {
    console.error('Usage: node scripts/maintenance/normalizeVendors.js --email <me> [--since YYYY-MM-DD] [--apply]');
    process.exit(1);
  }
  const parse = loadParse();
  const admin = initAdmin();
  const uid = await resolveUid(admin, args.email);
  const cutoffMs = sinceMs(args.since || '');
  const db = admin.firestore();
  const expenses = await loadExpenses(db, uid, cutoffMs);
  const nowMs = Date.now();
  const plan = planNormalize(expenses, parse, nowMs);
  const report = {
    mode: args.apply ? 'APPLY' : 'dry-run',
    scanned: plan.scanned,
    wouldUpdate: plan.wouldUpdate,
    samples: plan.samples,
  };
  console.log(JSON.stringify(report));
  if (!args.apply) {
    return report;
  }
  const result = await applyNormalize(db, uid, plan, nowMs);
  console.log(JSON.stringify({updated: result.updated, undoPath: result.undoPath}));
  return {...report, ...result};
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = {planNormalize, applyNormalize, main};
