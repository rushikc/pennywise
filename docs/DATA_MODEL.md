# Expense data model (tags-v1)

This is the source of truth for expense tags after the multi-tag change. The executable spec is [`shared/tagCases.json`](../shared/tagCases.json), implemented in [`src/domain/tags.ts`](../src/domain/tags.ts) and [`functions/src/parse/tags.ts`](../functions/src/parse/tags.ts).

## Expense fields

| Field | Type | Invariant |
|---|---|---|
| `tags` | `string[]` | Source of truth. `[]` means untagged. Never `null`. Max 8 entries. |
| `tag` | `string \| null` (deprecated) | Mirror of `tags[0] ?? null`. Always write it until a later release removes it. Old clients still call `expense.tag.toLowerCase()`. |
| `description` | `string` optional | User-entered only (Add/Edit UI and pennywiseApi). Trimmed, max 280 characters. **Omit the field** when empty; never store `""`. Gemini never produces or writes this field. |
| `enrichedAt` | `number` optional | Epoch ms set by the external local enrichment process. The app only displays and preserves it. |
| `vendorRaw` | `string` optional | Original parser vendor when it differs from the stored canonical `vendor`. Never overwritten once set. |
| `parseSource` | `'gemini'` optional | Gmail ingest only; omitted on manual and imported rows. |
| `tagSource` | `string` optional | Ingest writes `gemini` when tags were set. The retag maintenance script writes `vendorTag:<tier>`. |
| `geminiConfidence` | `number` optional | Model confidence from Gmail ingest when Gemini returned a number. |
| `share` | `number` optional | The part of `cost` that is yours, 0 to 1, for group bills. **Omitted means 1**; 1 is never stored. At most 6 decimals. `cost` always stays the original amount. See [Share and totals](#share-and-totals). |
| `paymentSource` | object optional | `{kind, last4?, network?}`. `kind` is `credit_card`, `debit_card`, `bank_account`, `upi`, `wallet`, or `unknown`. `last4` is exactly four digits when present. Never store a full PAN, bank name, or UPI handle. Old docs may still have `bank` / `upiHandle`; readers ignore them and writers omit them. |

`costType` is typed as `'credit' | 'debit'` in the app. Prepared import data also uses `'payment'` on some rows; that is out of scope for this schema.

## Share and totals

Your share of an expense is `cost * share`, rounded to two decimals ([`src/domain/share.ts`](../src/domain/share.ts)). Every total, chart, budget, group header and amount range counts that figure, for debits and credits alike. Lists show the original amount with "Your share" beside it. Export has `Amount`, `Share` and `Your share`.

[`src/domain/spend.ts`](../src/domain/spend.ts) is the only place that adds expense money up, and it also applies the date, excluded-tag and payment-source filters. Grouping by vendor, tag or amount comes from [`src/domain/groups.ts`](../src/domain/groups.ts). New screens should use these instead of summing `cost`.

Merging keeps the signed sum of the original amounts and suggests the share that leaves the your-share total unchanged. Automatic dedupe keeps the survivor's share, and copies the duplicate's only when the survivor has none. If someone repays you and that arrives as a credit, it counts under Received; give it an excluded tag to leave it out.

## Primary tag (`tags[0]`)

- Any short label is a valid primary. Trim, collapse inner whitespace, keep original casing, cap at 40 characters (`TAG_LIMITS.maxTagLength`). Firestore rules require each `tags[i]` string to be 1–40 characters. There is no membership check.
- `config/tags.tagList` is a picker and spelling hint only. Comparisons use `sameTag()`. Editors and grouping pass the lists into `normalizeTags` / `displayTag` so a listed name is stored and labelled with list spelling; an unmatched primary is kept as given.
- Gmail ingest loads `config/tags` once per run and passes `tagList` into `normalizeTags` so listed spelling is stored. Unlisted tags are kept. Gemini tags e-mandate / auto-pay confirmations and pre-debit notices (not the primary charge alert) with `e-mandate` first, even when it is not on the list, so they can be marked non-expense by hand. The retag maintenance script still writes vendor-map tags as given.
- Grouping keys on `groupKey()` (lowercased primary). The label is `displayTag()` (list spelling when listed, otherwise first-seen). Unlisted primaries are their own group, marked in the UI as `"<tag> (not in tag list)"`.
- A **legacy tag** is informational: a name retired from the picker. Saving it still succeeds. Pickers offer Untagged + `tagList`, plus current primaries labelled `(retired)` or `(not in list)`. The budget editor offers `tagList` only.

## Extra tags (`tags[1..]`)

- Free text (for example `["food", "zomato", "online food ordering"]`).
- Normalise: trim, collapse inner whitespace, lowercase, max 40 characters, drop empties, de-dupe case-insensitively against the primary and each other, preserve order, cap at 8 tags total (1 primary + 7 extras).
- Extras need a primary. `normalizeTags(primary, extras)` returns `[]` and reports dropped extras when there is no primary. It never invents a primary.

## Config: `users/{uid}/config/tags`

```json
{ "tagList": ["food", "rent"], "legacyTagList": ["alcohol", "tech"], "excludedTags": ["loan", "credit card repayment", "yash"] }
```

`legacyTagList` is optional on read and defaults to `[]`. `excludedTags` is optional on read: missing or a non-array means nothing is excluded. The list lives only in Firestore. Writes must include `tagList`, `legacyTagList`, and `excludedTags` so a full-document set cannot drop a field.

On read, `loan` and `credit card repayment` are appended to `tagList` if they are absent. `yash` is not invented on live lists.

`excludedTags` removes expenses from totals. An expense matches when **any** of its tags (`readTags`, including legacy `tag`) is in the list (`sameTag`, case-insensitive). Insights omits matches from its figures and lists them separately. Home keeps them in the list but leaves them out of the header, day-group, and dashboard totals. Budgets leave them out of spend. The public API does not read this list.

Deleting a tag in Settings moves the stored spelling to `legacyTagList` (suggestion-only; expenses keep that primary). Adding a name that is already retired restores it to `tagList`.

## Config: `users/{uid}/config/paymentSources`

```json
{ "sources": [{ "id": "credit_card-1234", "kind": "credit_card", "last4": "1234", "nickname": "Regalia" }], "modifiedDate": 1 }
```

The catalog key is `${kind}|${last4}`. Ingest creates a row on first sighting. Later upserts never overwrite `nickname` or `hidden`. Duplicate catalog rows that share `kind+last4` merge into one, keeping the first non-empty nickname. Settings can nickname or hide a row; auto-detected rows are not deleted. The public API GET includes `paymentSource` (without bank); PATCH does not write it.

## VendorTag

`VendorTag.tag` is the **primary tag only** (vendor → category is 1:1). Ingest, auto-tag, and Manage Vendor Tags stay on that string.

`extraTags?: string[]` on VendorTag is a **future** extension. Do not implement it yet. Extra tags are per-expense context from the local process.

Gmail ingest does not apply vendor–tag tiers. It passes similar `vendorTag` rows to Gemini as hints only. The retag script still matches a canonical vendor against `users/{uid}/vendorTag` in four tiers. The first tier that yields **exactly one distinct tag** wins. Several keys with the same tag still count as one. If a tier yields more than one tag, matching stops (no guess, no fall-through) and the expense stays untagged.

1. **exact** — canonical strings are equal.
2. **upi** — full UPI ids are equal.
3. **name** — name parts are equal, or the vendorTag key is that bare name.
4. **masked** — masked last-4 plus handle matches exactly one vendorTag VPA that ends in those digits with the same handle.

Gemini is never used for tagging. Extra tags may still come from the external local enrichment process via pennywiseApi. Description is user-entered only (UI + pennywiseApi), never from Gemini.

Stored vendors are normalised (brackets and `UPI:` labels stripped, name then id, uppercase, max 100 characters). See [`functions/src/parse/vendorKey.ts`](../functions/src/parse/vendorKey.ts).

## Budgets

`Budget.tagList` matches **primary tags** only, including legacy names. `'All'` is special and includes every debit.

## Filters, charts, Insights

Grouping, dashboard tag totals, Insights, and budgets use the **primary** tag via `groupKey` / `displayTag` (and case-insensitive budget matching). Home totals, Insights, and budgets first drop expenses that match `excludedTags` on **any** tag. Search matches vendor, cost, **any** tag, and description. Export keeps `Tag` as the display primary (or `Untagged`) and adds `Extra tags` and `Description`.

## Local enrichment process (external)

A separate local worker (not in this repo) may add extras (and may PATCH `description` only as a user-entered field via the API). The sanctioned write path is the token-protected [`pennywiseApi`](API.md) Cloud Function (Admin SDK). Direct client writes are still owner-only via rules.

- Write path: `users/{uid}/expense/{id}` using `update()` only. Never `set()` a whole doc. Never `create()`. Never delete.
- May add or replace `tags[1..]` and `description`.
- Must **not** change `tags[0]` once it is set, unless the API caller sets `replacePrimary: true`.
- On an untagged expense, may set `tags[0]` to any short primary; the tag list is not a membership gate.
- Must keep the `tag` mirror equal to `tags[0] ?? null`.
- Sets `enrichedAt` and `modifiedDate = Date.now()`.
- Respects the limits above.
- Uses `normalizeTags` semantics; [`shared/tagCases.json`](../shared/tagCases.json) is the executable spec.
- Idempotency and rate-limit docs live at `users/{uid}/private/api/*` (clients cannot read or write `private/**`).

Gmail ingest may write 0–3 tags from Gemini (primary first) plus the `tag` mirror. Gemini never writes `description`; ingest does not create or overwrite that field. Non-transaction mail is recorded only as `users/{uid}/private/gmail/processedIds/{mailId}` with `{mailId, at, status: 'ignored'}`.

## Vendor maintenance scripts

Dry-run first. `--apply` writes. `--email` is required. `--since YYYY-MM-DD` (IST calendar day) is optional. Project id comes from `.env`; never pass it on the command line. Both scripts need `npm run build --prefix functions` so they can load the compiled parser. `--apply` writes a JSON undo log under `temp/` (gitignored).

```text
node scripts/maintenance/normalizeVendors.js --email <your-email>
node scripts/maintenance/normalizeVendors.js --email <your-email> --apply

node scripts/maintenance/retagUntagged.js --email <your-email>
node scripts/maintenance/retagUntagged.js --email <your-email> --apply
```

`normalizeVendors.js` rewrites `vendor` when `normalizeVendor` changes it, sets `vendorRaw` only if that field is absent, and bumps `modifiedDate`. It never touches tags, cost, or date.

`retagUntagged.js` only considers expenses with empty or missing `tags` and `tag: null`. A unique tier match sets `tags`, `tag`, `modifiedDate`, and `tagSource: 'vendorTag:<tier>'`. Already-tagged and ambiguous docs are skipped.

## Deprecated `tag` mirror

Keep writing it from the app, Cloud Functions, and migrations while old cached PWA bundles and currently deployed functions still read `.tag`. Remove it in a later release, not this one.

## `updateExpense`

Persisted edits go through `ExpenseAPI.updateExpense` (Live: `runTransaction`). Re-read the doc; fail if it is gone (do not recreate). Write `tags`, `tag`, `modifiedDate`, and only the edited fields. Never write `enrichedAt`.

- Primary comes from the edit or the server. Extras = (server extras − `removeExtras`) ∪ `addExtras`, then `normalizeTags`.
- Description only when the edit includes it (`null` clears the field).
- Duplicate Review writes dupe fields only (`null` deletes the field).
- Merge updates the keep doc and soft-deletes the others with `{operation: 'delete', modifiedDate}` only.
- Create (`AddExpense`, non-persisted ids) still uses `setDoc`.
- Offline: a failed transaction surfaces the API error alert and leaves IndexedDB unchanged.

## Cache

IndexedDB is not version-bumped. On startup, if config `expenseSchemaVersion` is not `tags-v1`, the app resets `expenseLastUpdate` to 2020-01-01 so the next fetch pulls every expense once (including imported docs whose original `modifiedDate` is older than last sync). Every expense loaded from IndexedDB or Firestore goes through `readTags`.

## Migration

Operator steps, flags, and rollback live in [the tags-v1 runbook](runbooks/tags-v1-migration.md). This page stays the schema.
