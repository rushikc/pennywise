# Changelog

All notable changes are summarized here. The version in `package.json` is 1.1.0. Older history is in git.

## [Unreleased]

- Gmail import waits until at least one bank is configured, so connecting Gmail before adding banks no longer skips the 30-day backfill.
- Expenses have an optional `share` (0 to 1) for group bills. The original amount stays visible, and every total, budget and chart counts only your share. The write API reads and writes it.
- All totals and excluded-tag filtering run through shared methods. The Insights "vs prior" figure now respects the Paid-from filter, and Top vendors merges names that differ only in letter case.
- Insights uses one filter popup (Period, Group by, Statistic, Paid from). Period combines presets and specific months; stats apply after Apply.
- Insights can exclude selected tags (`config/tags.excludedTags`; kept only in Firestore, with no code default). Home and Budget totals leave them out too; Home still lists them.
- Gmail ingest sends every bank-matched email to Gemini once for the full expense JSON including tags. Regex parsing is removed. Non-transactions are marked ignored and not retried; parse failures leave no marker so the sweep retries.
- Gmail ingest normalises bracketed and masked UPI vendors. Maintenance scripts can rewrite stored vendors and retag empty expenses from vendor–tag maps (dry-run first).
- Existing devices pick up imported budgets and vendor tags on the next load via `SYNC_RESET_VERSION`, or from Settings → Reload Data → Reload all data.
- Tags-v1: `tags[]` plus a deprecated `tag` mirror, an open tag policy, and `shared/tagCases.json` as the spec.
- Playwright end-to-end suite against the local Firebase emulators.
- Public demo deploy on every push to `main` (static Hosting, no Firebase in the bundle).
- `pennywiseApi` is exported and unreleased. It is not a supported API. See [docs/adr/0006-external-write-api.md](docs/adr/0006-external-write-api.md).

## [1.1.0]

Current package version. This file does not reconstruct older releases.
