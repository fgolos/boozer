# Boozer

A mobile-first PWA for tracking personal liquor/wine purchases, maintaining a wishlist and keeping a home-bar inventory.

**Production status (2026-12-10):** the PWA is deployed on Vercel and uses Neon
Production. Google sign-in, imported data and hosted reads/writes have been
verified. Local development uses Neon DEV, which has its own Auth identity and
database. The Vercel MCP route and OAuth metadata are deployed. Boozer and
Boozer DEV use the Neon endpoints; the 1.1.0 protocol is published in both
channels. Production reads reported 425 purchases. The owner reports removing
the old Supabase plugins.

## Features

- 🔍 **Fast price comparison** — search past purchases across all stores
- 📍 **Store-aware capture** — the purchase form preselects the nearest store by geolocation
- ⚡ **Quick capture** — add purchases with typeahead on store/product names
- 🥃 **My Bar** — track every bottle at home (sealed, open, low, finished) with one-tap state changes; new purchases add their bottles
- 🧾 **Recent Shopping** — Home summarizes the latest shopping trips per store and date
- 🛒 **Wishlist** — scan first-line shopping notes, tap a store link or expand an item to compare offers, edit it or record a purchase
- 🛰️ **Scout** — search current offers at 12 Lithuanian retailers, compare with your last purchase and save an offer to the Wishlist
- 🍾 **Item normalization** — link purchase variants to canonical items
- 📊 **Historical data** — import purchase history through the reviewed ChatGPT workflow. My Bar reads and changes are available in [Boozer DEV only](docs/BOOZER_PLUGIN_RELEASE.md) for now.

## Tech Stack

- **Frontend:** Next.js App Router, TypeScript, Tailwind CSS, PWA
- **Database:** Neon PostgreSQL, Data API and Auth (separate DEV and Production)
- **Auth:** Google sign-in
- **Hosting:** Vercel

The open app checks an owner-scoped database revision every 30 seconds while
visible and active. It stops in hidden tabs and after five minutes without
activity, then refreshes the current route immediately when the revision
changes. If an edit is in progress, refresh waits until it is finished or
cancelled; conflicting saves are rejected rather than overwriting changes.
Purchase edits and their inline item/store creation commit atomically.
The small authenticated revision endpoint never exposes application data and
is also owner-isolated through Neon row-level security.

The revision and atomic purchase-update migrations have been applied to DEV
for testing, not Production.
The current Production app does not yet include this refresh behavior.

## Getting Started

1. Clone the repo
2. Copy `.env.local.example` to `.env.local` and configure the Neon DEV endpoints and a random cookie secret
3. Install dependencies: `npm install`
4. Start the dev server: `npm run dev`

### Testing on an iPhone

The phone and computer must be on the same trusted network. Neon Auth requires
HTTPS on a network hostname; plain HTTP works on `localhost`, but not on the phone.
For this computer, the local development certificate and key are kept under
`%LOCALAPPDATA%\Boozer\dev-local`, outside Git. Only install the public
`boozer-dev-ca.cer` on the phone, never the private key. Transfer it securely,
install the profile and enable full trust in iOS Certificate Trust Settings.
Remove that trust when it is no longer needed.

Set `BOOZER_DEV_ORIGIN` in `.env.development.local` to the computer's `.local`
hostname (without scheme or port), and add the exact `https://<hostname>:3443`
origin to Neon **DEV** Auth trusted domains. Keep Production separate. Stop
any running dev server, then start:

```powershell
npm run dev:phone
```

The command binds to the current IPv4 address of the Windows `Wi-Fi` interface.
For another interface, pass `-- -InterfaceAlias <name>`. Open
`https://<hostname>:3443` on the phone. The name is independent of the IP, but
requires local name discovery and communication between devices; some guest or
corporate networks block these. The certificate must cover that hostname; if
it changes or expires, issue a new certificate and install its CA on the phone.
The current local certificate expires on 2027-12-10. Run this server only on a
trusted network; devices that can reach it can access the development app.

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
- `npm run scout:smoke` — manual live Scout source health check against the
  36 approved controls; `npm run scout:smoke -- --source <id>` checks one
  source. It contacts real retailers, so it is not part of `npm test` or CI;
  see [docs/SCOUT.md](docs/SCOUT.md#source-health-checks)

### TDD Workflow (Red-Green-Refactor)

1. **Red**: Add or update a failing test that describes the behavior you want.
2. **Green**: Implement the smallest code change that makes the test pass.
3. **Refactor**: Improve code structure while keeping tests green.

### Week 1 Definition of Done

- Behavior changes in core logic modules should include tests in the same PR.
- Bug fixes should start with a failing regression test when practical.

## Documentation

See [docs/SPEC.md](docs/SPEC.md) for the full product + technical specification.
See [docs/SCOUT.md](docs/SCOUT.md) for the Scout retailer search engine, its
owner-only streaming API, configuration and source health checks.
See [docs/NEON_BACKUP_RUNBOOK.md](docs/NEON_BACKUP_RUNBOOK.md) for current
Neon backup and recovery status. See
[docs/VERCEL_DEV_DEPLOYMENT.md](docs/VERCEL_DEV_DEPLOYMENT.md) for the
`dev` → DEV and `main` → Production deployment flow, promotion and rollback.
