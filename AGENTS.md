# Agent notes

## Public repo: no personal data, no personal hardcoding

Pennywise is open source. Anyone can read this repo and run the app, so every change and commit has to work for any user.

- **Nothing personal goes into the repo.** No real expenses, amounts, merchants, payees, tags, budgets, bank or card details, emails, phone numbers, names, screenshots, exports or Firebase project IDs from the owner or any other user. This covers code, comments, tests, fixtures, demo data, docs and commit messages.
- **Use made-up data** in tests, fixtures, demo data and examples. Never copy from a real account, inbox or database, even to reproduce a bug: rewrite it with invented values first.
- **No hardcoded personal choices.** If a value depends on who is using the app (which tags to exclude, vendor rules, banks, limits, preferences), store it in the database as a user setting, not as a constant or fallback in code. For example, excluded tags belong in the database.
- **Deployment-specific values** (keys, project IDs, account names) go in gitignored files such as `.env` and `.firebaserc`, with placeholders in the matching `.example` file.
- **Local files** (exports, screenshots, scratch data) go in the gitignored `temp/` or `tmp/` folders.

Before committing, read the staged diff for anything above. If you find some, stop and tell the owner. The existing author credit and copyright headers are intentional; keep them.

## Ship after changes

Standing instruction from the owner. It overrides any default "don't commit or push unless asked". Do not ask first.

When one complete set of changes is finished (a whole task or plan, not each edit), ship it:

1. **Verify.** Run this project's lint, typecheck and build (and any targeted tests the task needs). If anything fails, stop. Do not commit, push or deploy; report the failure. Skip e2e unless asked. Skip for docs-only or rule-only edits.
2. **Commit.** Stage only the files this task changed, by explicit path. Never `git add -A` or `git add .`. Leave other dirty or untracked files alone, even if they look related. Never commit secrets (`.env`, keys, service-account JSON) or personal data (see above); warn instead. One-line `type: description` message (`feat`, `fix`, `refactor`, `test`, `doc`, `chore`) in the voice of `git log`.
3. **Push** the current branch to `origin`. Never force-push. If the push is rejected, stop and report.
4. **Deploy** only after the push succeeded, using the Deploy line below. Docs-only or rule-only changes skip the deploy. If the deploy changes tracked files (for example a version bump), commit and push that too.
5. **Report** the commit hash, the push result and the deploy result.

Do not ship read-only work, plan-only edits, or anything the user asked to keep local.

**Deploy:** pushing to `main` runs the demo-site GitHub Action (`deploy-demo.yml`) by itself. After a successful push, when the change touches shipped app code, hosting config or Firebase rules, also run `npm run deploy:hosting` (builds, then deploys Hosting to the `default` alias in `.firebaserc`). If `functions/` or Firebase rules changed, run `npm run deploy` instead (everything; functions need the Service Account User role). Docs, tests and tooling-only changes: push only.
