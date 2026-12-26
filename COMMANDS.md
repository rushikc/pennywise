# Common commands

Every project in `~/Desktop/Projects` (agent-api, doc-mate, krayon.ai, my-portfolio, pennywise) uses the same command names. This section is identical in every repo. The "This project" section below says what each command runs here.

| Command | What it does |
|---|---|
| `dev` | Frontend and backend together, with hot reload. Frontend only when the project has no backend. |
| `fixed` | Frontend and backend together, with no hot reload or file watchers. Uses a production build where that makes sense. |
| `frontend` | Frontend only, with hot reload. |
| `backend` | Backend only, with hot reload. |
| `test` | Unit and integration tests. Never runs e2e. |
| `e2e` | The full end-to-end suite. |
| `build` | Production build. |
| `lint` | Linters. |
| `typecheck` | Type checking with no output files. |

## Rules

- Run them as `npm run <command>`. If the repo has `pnpm-lock.yaml`, use `pnpm <command>` instead. Go projects use `make <command>` with the same names.
- Use `dev` while editing. Use `fixed` when you need a stable stack with nothing restarting, such as when testing a flow end to end by hand or recording.
- `test` never runs e2e. Run `e2e` only when the user explicitly asks for it.
- A command that doesn't apply to a project prints a one-line message and exits 0. It doesn't fail.
- Older script names still work as aliases. Project-specific scripts (deploy, migrations, tooling) stay as they are and are listed in each project's own docs.

## This project: pennywise (npm)

| Command | Runs |
|---|---|
| `npm run dev` | `frontend` + `backend` together |
| `npm run fixed` | `vite build`, then `vite preview` on 127.0.0.1:3000 + `backend:fixed` |
| `npm run frontend` | `vite --port 3000 --host 127.0.0.1` (the old `dev`; `start` is the same) |
| `npm run backend` | Builds `functions/`, then `tsc --watch` in `functions/` + Firebase emulators (functions :5001, Firestore :8080, Auth :9099, project `demo-pennywise`) |
| `npm run test` | `vitest run` |
| `npm run e2e` | `npm run test:e2e` (Playwright desktop + mobile; Playwright starts its own emulators and app) |
| `npm run build` / `lint` / `typecheck` | `vite build` / ESLint on `src` / `tsc --noEmit` |

Notes:
- The frontend only talks to the emulators in `vite --mode e2e` builds. In `dev` and `fixed` it still uses the Firebase project from `.env`, so the local backend runs next to it but the app does not call it yet.
- `backend:fixed` is the emulators with a one-time functions build and no `tsc --watch`. The Functions emulator still reloads if `functions/` changes.
- The emulators need ports 8080, 9099 and 5001 free. Stop any leftover emulator first.
- `scripts/run-parallel.mjs` runs the parallel commands and stops all of them on Ctrl+C. It has no dependencies.
