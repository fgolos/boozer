# Boozer

A mobile-first PWA for tracking personal liquor/wine purchases and maintaining a wishlist.

**Migration in progress:** the code in this working tree targets Neon DEV.
The existing Production service remains on Supabase until separately approved
and migrated. The Neon DEV MCP endpoint is not yet released.

## Features

- 🔍 **Fast price comparison** — search past purchases across all stores
- 📍 **Store-aware browsing** — auto-detect current store by geolocation
- ⚡ **Quick capture** — add purchases with typeahead on store/product names
- 🛒 **Wishlist** — remember what to look for, tap to search, prompt to remove after purchase
- 🍾 **Item normalization** — link purchase variants to canonical items
- 📊 **Historical data** — import purchase history through the reviewed ChatGPT workflow

## Tech Stack

- **Frontend:** Next.js App Router, TypeScript, Tailwind CSS, PWA
- **DEV backend:** Neon PostgreSQL, Data API and Auth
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
the MCP gateway. The existing `npm run db:*` commands still operate on
Supabase and must not be used as Neon backup or restore commands.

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
See [docs/NEON_BACKUP_RUNBOOK.md](docs/NEON_BACKUP_RUNBOOK.md) for the Neon
migration and recovery status. The existing
[Supabase backup runbook](docs/SUPABASE_BACKUP_RUNBOOK.md) still applies to
the current Production service.
