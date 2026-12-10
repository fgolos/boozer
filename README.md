# Boozer

A mobile-first PWA for tracking personal liquor/wine purchases and maintaining a wishlist.

**Production status (2026-12-10):** the PWA is deployed on Vercel and uses Neon
Production. Google sign-in, imported data and hosted reads/writes have been
verified. Local development uses Neon DEV, which has its own Auth identity and
database. The Vercel MCP route and OAuth metadata are deployed. Boozer and
Boozer DEV use the Neon endpoints; the 1.1.0 protocol is published in both
channels. Production reads reported 425 purchases. The owner reports removing
the old Supabase plugins.

## Features

- 🔍 **Fast price comparison** — search past purchases across all stores
- 📍 **Store-aware browsing** — auto-detect current store by geolocation
- ⚡ **Quick capture** — add purchases with typeahead on store/product names
- 🛒 **Wishlist** — remember what to look for, tap to search, prompt to remove after purchase
- 🍾 **Item normalization** — link purchase variants to canonical items
- 📊 **Historical data** — import purchase history through the reviewed ChatGPT workflow

## Tech Stack

- **Frontend:** Next.js App Router, TypeScript, Tailwind CSS, PWA
- **Database:** Neon PostgreSQL, Data API and Auth (separate DEV and Production)
- **Auth:** Google sign-in
- **Hosting:** Vercel

## Getting Started

1. Clone the repo
2. Copy `.env.local.example` to `.env.local` and configure the Neon DEV endpoints and a random cookie secret
3. Install dependencies: `npm install`
4. Start the dev server: `npm run dev`

The Neon schema and private contract are in `neon/`. Applying them to a new
environment requires separate Auth, owner binding and MCP configuration; do
not apply DEV settings to Production. Apply the Neon migrations in order,
including the restrictive Data API policies that keep OAuth clients behind
the MCP gateway. `npm run db:backup` targets Neon. It requires an explicitly
selected environment, a direct database connection and a Neon CLI login. It
saves a database archive and selected Auth settings; roles and external
configuration require separate recovery. Archive data can be restored to the
same environment if its managed Auth and database schema are intact. Schema
changes or loss of the Neon project still require manual recovery.

The Neon DEV and Production environments use separate Auth configurations.
See the [Neon backup and recovery runbook](docs/NEON_BACKUP_RUNBOOK.md) for
current Production backup and rollback status. Routine database maintenance has
two entry points, `scripts/backup.ps1` and `scripts/restore.ps1`:

```powershell
npm run db:backup -- -SourceEnvironment dev
npm run db:backup -- -SourceEnvironment prod -ConfirmProduction
npm run db:restore -- -Environment dev -ArchivePath 'backups\boozer-neon-dev-...' -ConfirmRestore
npm run db:restore -- -RefreshDev -ConfirmRestore
```

Restore and refresh replace the target data and first save a safety backup.
DEV refresh removes DEV drafts and retains DEV Auth and MCP settings. Production
restore requires separate owner approval. Complete Google login after archive
restore and a subsequent refresh was verified on a disposable DEV child using
Neon's shared Google provider; see the runbook for recovery limits.
The npm maintenance commands use Windows PowerShell; on other platforms invoke the
scripts directly with `pwsh -NoProfile -File`. One-off migration wrappers and
the unused encrypted backup workflow have been retired. SQL regression
fixtures remain in `neon/tests/`.

## Testing

Week 1 testing is focused on fast unit tests for pure business logic.

### Commands

- `npm test` — run all unit tests once
- `npm run test:watch` — run tests in watch mode while coding
- `npm run test:coverage` — run tests with coverage report

### TDD Workflow (Red-Green-Refactor)

1. **Red**: Add or update a failing test that describes the behavior you want.
2. **Green**: Implement the smallest code change that makes the test pass.
3. **Refactor**: Improve code structure while keeping tests green.

### Week 1 Definition of Done

- Behavior changes in core logic modules should include tests in the same PR.
- Bug fixes should start with a failing regression test when practical.

## Documentation

See [docs/SPEC.md](docs/SPEC.md) for the full product + technical specification.
See [docs/NEON_BACKUP_RUNBOOK.md](docs/NEON_BACKUP_RUNBOOK.md) for current
Neon backup and recovery status.
