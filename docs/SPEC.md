# Boozer — Product + Technical Specification (v1.1)

## 1. Overview

**Boozer** is a mobile-first PWA for tracking personal liquor/wine purchases and maintaining a wishlist. Single-user data ownership with multi-user support (each user sees only their own data). Authentication is passwordless email magic link via Supabase Auth.

### Primary goals
- **Fast price comparison in-store**: search past purchases by name across all stores, see prices, decide whether to buy
- **Store-aware browsing**: auto-detect current store by geolocation, link to that store's purchase history
- **Quick capture**: add purchases with minimal friction (typeahead on store/product names, inline item creation)
- **Simple wishlist**: remember what to look for, tap to search, prompt to remove after purchase
- **Item normalization**: link variant purchase names to canonical items for reliable search
- **Historical data**: import existing Excel purchase history for immediate access

### Non-goals (v1)
- Shared households / collections
- Photo uploads
- Inventory depletion tracking
- FX currency conversion (columns reserved)
- Automatic item matching / AI suggestions
- Category normalization (freeform text for v1)

---

## 2. Core Use Cases

### Use Case 1: "Does this store have a good price on this bottle?"
1. User is in a store, opens the app
2. User types part of a bottle name into the search bar on dashboard
3. App shows **ALL** matching purchases **across all stores** (matches on `raw_name` OR linked `item.name`), sorted most recent first
4. Each result shows:
   - **Line 1:** `raw_name` (left) + `price_per_liter` (right)
   - **Line 2:** `unit_price_eur` · `unit_volume_ml` · `quantity`
   - **Line 3:** `store.name` (link to store detail page) · `purchased_at`
   - If linked to item: item badge showing `item.name` + `category`
5. User compares the shelf price with historical prices across all stores

### Use Case 2: "What did I buy at this store?"
1. User is near a store, opens the app
2. Dashboard shows geo-detected store as informational link: "📍 You're near: BevMo →"
3. User taps the store link → navigates to `/stores/[id]`
4. Store page shows all purchases at that store (searchable, sorted most recent first)
5. Alternatively, user goes to `/stores` and picks any store

### Use Case 3: Quick purchase capture
1. User taps `[+]` in the bottom navigation bar
2. If geo-detected store is available, store field is pre-filled (editable)
3. User selects or confirms store (typeahead from existing stores, or create new inline)
4. User types product name (typeahead from existing **items** and past **raw_names**)
   - **If user selects an existing item** → `item_id` set, `raw_name` pre-filled (editable)
   - **If user types a new name** → option to create a new item inline
   - **If user skips item creation** → purchase saved with `raw_name` only, `item_id` null
5. User enters price, volume, quantity, date (defaults to today)
6. Optional: notes, product URL
7. Submit → back to dashboard

### Use Case 4: Wishlist
1. User adds an entry (free text + optional notes)
2. **Wishlist is shown prominently on dashboard** as a shopping checklist
3. User taps a wishlist entry → search bar pre-fills with entry text → results appear
4. User reviews prices across stores
5. User taps "Add Purchase" → purchase form pre-fills product name
6. **After purchase is saved**, app prompts: *"Purchase saved. Remove '[entry text]' from wishlist? [Yes] [No]"*
7. If Yes → wishlist entry is deleted. If No → entry remains.
8. User can also delete wishlist entries manually at any time

### Use Case 5: Organize purchases
1. User goes to `/items` to see all canonical items
2. User opens an item → sees all linked purchases (price history across stores)
3. User sees suggested unlinked purchases that might match
4. User links them with one tap
5. **Most items are created during purchase entry** (Use Case 3); this page is for cleanup

### Use Case 6: Import historical data
1. User exports existing Excel spreadsheet to CSV
2. User runs one-time import script against Supabase
3. All historical purchases and stores appear in the app immediately
4. User manually adds geolocation to imported stores as desired
5. User creates canonical items and links imported purchases via the app UI

---

## 3. Architecture

**Frontend:** Next.js App Router (React, TypeScript), PWA (manifest + service worker), Tailwind CSS

**Backend:** Supabase (Postgres + Auth)

**Auth flow:**
- `@supabase/ssr` for cookie-based session management
- Next.js middleware refreshes session on every request
- Supabase Auth settings: refresh token lifetime → **90 days** (configure in Supabase Dashboard → Auth → Settings)

**Write path:** Next.js Server Actions (`lib/actions/`)

**Read path:** Server Components using server-side Supabase client

**Environment variables:**
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=

# Import script only (never used by the app, never committed to repo):
# SUPABASE_SERVICE_ROLE_KEY=
```

---

## 4. Data Model

```sql
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table public.stores (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  name        text not null,
  geo_lat     double precision,
  geo_lng     double precision,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.items (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles(id) on delete cascade,
  name              text not null,
  default_volume_ml integer,
  category          text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.purchases (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  store_id        uuid not null references public.stores(id) on delete restrict,
  raw_name        text not null,
  purchased_at    date not null default current_date,
  quantity        integer not null default 1,
  unit_volume_ml  integer,
  unit_price_eur  numeric(12,2) not null,
  fx_currency     text,
  fx_unit_price   numeric(12,2),
  product_url     text,
  notes           text,
  photo_urls      text[],
  item_id         uuid references public.items(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.wishlist_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  text        text not null,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
```

---

## 5. RLS Policies

Each table has policies for select/insert/update/delete scoped to `auth.uid()`. See `supabase/rls.sql`.

---

## 6. Application Routes & UI

### Route map

| Route | Purpose |
|---|---|
| `/login` | Email input → magic link |
| `/auth/callback` | Exchange code for session (route handler, no UI) |
| `/` | Dashboard: search, geo link, wishlist, recent purchases |
| `/purchases` | Full purchase history |
| `/purchases/new` | Add purchase form (inline item creation, query param pre-fill) |
| `/purchases/[id]/edit` | Edit purchase (includes store reassignment) |
| `/stores` | List stores + inline add/delete |
| `/stores/[id]` | Store detail: inline edit, purchases at this store |
| `/items` | List items + inline add/delete |
| `/items/[id]` | Item detail: inline edit, linked purchases, link suggestions |
| `/wishlist` | List + inline add/edit/delete entries |

### Bottom navigation bar
🏠 Home | 📋 Purchases | [+] Add | 🏪 Stores | 🍾 Items

The [+] button is context-aware:
- On `/stores/[id]`: pre-fills store_id
- On `/items/[id]`: pre-fills item_id + name
- Elsewhere with geo-detected store: pre-fills store_id from geo
- Otherwise: no pre-fill

### Dashboard layout (top to bottom)
1. Search bar (searches ALL purchases, no store filter)
2. Geo-detected store info link (hidden if no detection)
3. Wishlist section (prominent, tappable entries pre-fill search)
4. Recent purchases list
5. Bottom nav

### Purchase card display
- Line 1: raw_name (left) + €/L price (right)
- Line 2: unit_price · volume · quantity
- Line 3: store name (link) · date
- Badge if linked: item.name + category

### Wishlist → Purchase → Remove flow
Tap wishlist entry → pre-fill search → user taps Buy → `/purchases/new?from_wishlist=<id>&name=<text>` → after save, prompt to remove wishlist entry

### Store deletion
Show error if store has purchases, suggest editing purchases to reassign

### Typeahead
Debounced 300ms ILIKE queries, store selector allows inline creation, purchase name searches items + past raw_names

### Geolocation
Haversine distance, 200m threshold, client-side

### `/purchases/new` query params
store_id, item_id, name, from_wishlist (all optional)

---

## 7. Server Actions

- `lib/actions/stores.ts`: createStore, updateStore, deleteStore (returns has_purchases error)
- `lib/actions/purchases.ts`: createPurchase (with optional inline item creation), updatePurchase, deletePurchase
- `lib/actions/items.ts`: createItem, updateItem, deleteItem, linkPurchasesToItem, unlinkPurchaseFromItem
- `lib/actions/wishlist.ts`: createWishlistEntry, updateWishlistEntry, deleteWishlistEntry

Each action: server Supabase client → insert/update/delete → revalidatePath → return result

---

## 8. Onboarding

visit `/` → no session → `/login` → magic link → `/auth/callback` → session → `/` → empty state

---

## 9. Data Import

`scripts/import-excel.ts` reads CSV, creates stores, inserts purchases.
`scripts/sample-data.csv` contains test data.

CSV format:
```
store_name,raw_name,purchased_at,quantity,unit_volume_ml,unit_price_eur,notes
```
