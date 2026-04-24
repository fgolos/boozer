# Boozer

A mobile-first PWA for tracking personal liquor/wine purchases and maintaining a wishlist.

## Features

- 🔍 **Fast price comparison** — search past purchases across all stores
- 📍 **Store-aware browsing** — auto-detect current store by geolocation
- ⚡ **Quick capture** — add purchases with typeahead on store/product names
- 🛒 **Wishlist** — remember what to look for, tap to search, prompt to remove after purchase
- 🍾 **Item normalization** — link purchase variants to canonical items
- 📊 **Historical data** — import existing Excel/CSV purchase history

## Tech Stack

- **Frontend:** Next.js 15 App Router, TypeScript, Tailwind CSS, PWA
- **Backend:** Supabase (Postgres + Auth)
- **Auth:** Passwordless email magic link via Supabase Auth

## Getting Started

1. Clone the repo
2. Copy `.env.local.example` to `.env.local` and fill in your Supabase credentials
3. Run the SQL files in `supabase/schema.sql` and `supabase/rls.sql` in your Supabase project
4. Install dependencies: `npm install`
5. Start the dev server: `npm run dev`

## Database Setup

Run in order in the Supabase SQL editor:
1. `supabase/schema.sql` — tables, functions, triggers
2. `supabase/rls.sql` — row level security policies

## Data Import

To import historical purchase data from CSV:

```bash
NEXT_PUBLIC_SUPABASE_URL=<url> SUPABASE_SERVICE_ROLE_KEY=<key> IMPORT_USER_ID=<uuid> \
  npx ts-node --esm scripts/import-excel.ts
```

See `scripts/sample-data.csv` for the expected CSV format.

## Supabase Auth Settings

In Supabase Dashboard → Auth → Settings:
- Set refresh token lifetime to **90 days**

## Documentation

See [docs/SPEC.md](docs/SPEC.md) for the full product + technical specification.
See [docs/SUPABASE_BACKUP_RUNBOOK.md](docs/SUPABASE_BACKUP_RUNBOOK.md) for backup/restore operations.
