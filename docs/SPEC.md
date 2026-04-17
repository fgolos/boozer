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
- FX currency conversion to EUR (API integration reserved for future)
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
   - **If user types a new name** → option to create a new item inline:
     - Item name (pre-filled from typed text)
     - Category (freeform, optional)
     - Default volume (optional)
   - **If user skips item creation** → purchase saved with `raw_name` only, `item_id` null
5. User enters price (EUR), volume, quantity, date (defaults to today)
6. Optional: notes, product URL, FX currency + FX unit price (for foreign purchases)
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
-- ============================================================
-- PROFILES (auto-created on signup)
-- Needed because: RLS cannot query auth.users, and FKs from
-- public tables need a public reference target.
-- ============================================================
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- STORES (user-scoped)
-- No type enum. Null geo = online store.
-- No address field.
-- ============================================================
create table public.stores (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  name        text not null,
  geo_lat     double precision,
  geo_lng     double precision,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ============================================================
-- ITEMS (user-scoped canonical products)
-- category is freeform text for v1.
-- ============================================================
create table public.items (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles(id) on delete cascade,
  name              text not null,
  default_volume_ml integer,
  category          text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ============================================================
-- PURCHASES (user-scoped)
-- No geo columns (store carries the location).
-- photo_urls reserved for future.
-- item_id nullable: linked purchases have it, unlinked don't.
-- purchased_at is date (not timestamptz) - time of day is not needed.
-- ============================================================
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
  photo_urls      text[],          -- reserved for future
  item_id         uuid references public.items(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ============================================================
-- WISHLIST ENTRIES (user-scoped)
-- No status enum. Just create and delete.
-- ============================================================
create table public.wishlist_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  text        text not null,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ============================================================
-- UPDATED_AT TRIGGER (reusable)
-- ============================================================
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger stores_updated_at
  before update on public.stores
  for each row execute function public.set_updated_at();
create trigger items_updated_at
  before update on public.items
  for each row execute function public.set_updated_at();
create trigger purchases_updated_at
  before update on public.purchases
  for each row execute function public.set_updated_at();
create trigger wishlist_updated_at
  before update on public.wishlist_entries
  for each row execute function public.set_updated_at();
```

---

## 5. RLS Policies

```sql
alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.items enable row level security;
alter table public.purchases enable row level security;
alter table public.wishlist_entries enable row level security;

-- Profiles
create policy "select own profile" on public.profiles
  for select using (id = auth.uid());
create policy "update own profile" on public.profiles
  for update using (id = auth.uid());

-- Stores
create policy "select own stores" on public.stores
  for select using (user_id = auth.uid());
create policy "insert own stores" on public.stores
  for insert with check (user_id = auth.uid());
create policy "update own stores" on public.stores
  for update using (user_id = auth.uid());
create policy "delete own stores" on public.stores
  for delete using (user_id = auth.uid());

-- Items
create policy "select own items" on public.items
  for select using (user_id = auth.uid());
create policy "insert own items" on public.items
  for insert with check (user_id = auth.uid());
create policy "update own items" on public.items
  for update using (user_id = auth.uid());
create policy "delete own items" on public.items
  for delete using (user_id = auth.uid());

-- Purchases
create policy "select own purchases" on public.purchases
  for select using (user_id = auth.uid());
create policy "insert own purchases" on public.purchases
  for insert with check (user_id = auth.uid());
create policy "update own purchases" on public.purchases
  for update using (user_id = auth.uid());
create policy "delete own purchases" on public.purchases
  for delete using (user_id = auth.uid());

-- Wishlist
create policy "select own wishlist" on public.wishlist_entries
  for select using (user_id = auth.uid());
create policy "insert own wishlist" on public.wishlist_entries
  for insert with check (user_id = auth.uid());
create policy "update own wishlist" on public.wishlist_entries
  for update using (user_id = auth.uid());
create policy "delete own wishlist" on public.wishlist_entries
  for delete using (user_id = auth.uid());
```

No helper functions. No cross-table lookups. Every policy is `user_id = auth.uid()`.

---

## 6. Application Routes & UI

### Route map

| Route | Purpose | UI model |
|---|---|---|
| `/login` | Email input → magic link | Standalone page |
| `/auth/callback` | Exchange code for session | Route handler (no UI) |
| `/` | **Dashboard**: search (all stores), geo link, wishlist, recent purchases | Standalone page |
| `/purchases` | Full purchase history (searchable, all stores) | Standalone page |
| `/purchases/new` | Add purchase form (with inline item creation) | Standalone page |
| `/purchases/[id]/edit` | Edit purchase (includes store reassignment) | Standalone page |
| `/stores` | List stores + inline add/delete | Single page |
| `/stores/[id]` | **Store detail**: edit store inline, all purchases at this store (searchable) | Standalone page |
| `/items` | List canonical items + inline add/delete | Single page |
| `/items/[id]` | **Item detail**: edit item inline, linked purchases, link suggestions | Standalone page |


### Bottom navigation bar

All authenticated pages include a persistent bottom navigation bar:

```
┌──────────────────────────────────────────┐
│  🏠 Home   📋 List   [+]   🏪 Stores   🍾 Items │
└──────────────────────────────────────────┘
```

| Icon | Label | Links to |
|---|---|---|
| 🏠 | Home | `/` (dashboard) |
| 📋 | List | `/purchases` (full history) |
| [+] | Add | `/purchases/new` (context-aware) |
| 🏪 | Stores | `/stores` |
| 🍾 | Items | `/items` |

**The `[+]` button is context-aware with geo-detection fallback:**

| Current page | Store detected? | `[+]` links to | Pre-filled fields |
|---|---|---|---|
| `/stores/[id]` | (irrelevant) | `/purchases/new?store_id=<page_store_id>` | Page's store |
| `/items/[id]` | (irrelevant) | `/purchases/new?item_id=<id>&name=<name>` | Item + name |
| Any other page | Yes | `/purchases/new?store_id=<detected_id>` | Geo-detected store |
| Any other page | No | `/purchases/new` | None |

**Priority:** Explicit page context (store detail, item detail) > geo-detected store > no pre-fill.

**The pre-filled store is always editable** — it's a convenience default, not a constraint.

**Implementation:** `BottomNav` reads geo-detected store from a React context (`GeoContext`) that is set by the `GeoLocator` component in the root layout. The context holds `{ detectedStore: Store | null }`.

**Wishlist** is accessed from the dashboard (prominent section). It does not need its own bottom nav slot.

### Dashboard (`/`) — the primary screen

**Layout (top to bottom):**

```
┌─────────────────────────────────┐
│  🔍 Search purchases...        │  ← searches ALL purchases (any store)
├─────────────────────────────────┤
│  📍 You're near: BevMo →       │  ← informational link to /stores/[id]
├─────────────────────────────────┤
│  📋 Wishlist (3)                │
│  ┌─────────────────────────┐    │
│  │ Torres 10 brandy     [→]│    │  ← tap to pre-fill search
│  │ Hendrick's Gin       [→]│    │
│  │ Oban 14              [→]│    │
│  └─────────────────────────┘    │
├─────────────────────────────────┤
│  🏠    📋    [+]    🏪    🍾  │
└─────────────────────────────────┘
```

**Dashboard rules:**
- Search bar searches ALL purchases across all stores (matches `raw_name` OR linked `item.name` via `ILIKE`)
- **No store filter on dashboard — ever**
- Geo-detected store shown as informational link → tapping goes to `/stores/[id]`
- Geo bar is hidden when no store is detected
- App is fully functional with no geo/store detection
- Wishlist shown prominently on dashboard as primary quick-access feature
- Wishlist entries are tappable → pre-fill search bar with entry text

**Purchase card display** (used in search results, item detail, store detail pages):
- **Line 1:** `raw_name` (left-aligned) + `price_per_liter` (right-aligned, calculated as `unit_price_eur / unit_volume_ml * 1000`) if volume available
- **Line 2:** `unit_price_eur` · `unit_volume_ml` (if present) · `quantity`
- **Line 3:** `store.name` (link to `/stores/[id]`) · `purchased_at`
- **Badge (if linked):** `item.name` + `category` (if present)

### Wishlist → Purchase → Remove flow

1. User taps wishlist entry "Torres 10" on dashboard
2. Search bar pre-fills "Torres 10", matching purchase results appear
3. User reviews prices across stores
4. User taps "Add Purchase" → navigates to `/purchases/new?from_wishlist=<wishlist_entry_id>&name=Torres+10`
5. Purchase form opens with product name pre-filled from `name` param
6. User completes and submits the purchase
7. Success screen detects `from_wishlist` param and shows prompt:
   > ✅ Purchase saved. Remove "Torres 10" from wishlist? **[Yes]** [No]
8. If user taps **Yes** → `deleteWishlistEntry(id)` is called → redirect to dashboard
9. If user taps **No** → redirect to dashboard, wishlist entry remains

**Implementation notes:**
- `from_wishlist` is an optional URL query parameter, not stored in the database
- The `createPurchase` server action does NOT delete the wishlist entry
- The client-side success handler reads `from_wishlist` and shows the prompt
- The delete is a separate `deleteWishlistEntry` call triggered by user confirmation

### Store deletion flow

When user taps delete on a store:

1. Server action `deleteStore(id)` attempts to delete the store
2. **If no purchases reference it:** store is deleted, UI refreshes
3. **If purchases reference it:** Postgres `on delete restrict` prevents deletion, action returns error
4. Client shows message: *"Cannot delete this store — it has N purchases. Edit those purchases to reassign them to a different store first."*

The user can reassign purchases manually by editing each purchase and changing its store via the store selector on the edit form.

### Typeahead behavior

**Store selector** (on add-purchase form, on edit-purchase form):
- Query: `select id, name from stores where user_id = auth.uid() and name ilike '%' || $1 || '%' order by name limit 10`
- Debounced input (300ms)
- Show dropdown with matches
- Allow creating new store inline

**Purchase name** (on add-purchase form):
- Query two sources, merge results:
  - Canonical items: `select id, name, category from items where user_id = auth.uid() and name ilike '%' || $1 || '%' order by name limit 10`
  - Past raw names: `select distinct raw_name from purchases where user_id = auth.uid() and raw_name ilike '%' || $1 || '%' order by raw_name limit 10`
- Display items first (with category badge), then raw names
- Debounced input (300ms)
- Selecting an item → sets `item_id`, pre-fills `raw_name` (editable)
- Selecting a raw name → sets `raw_name`, `item_id` remains null
- Typing a new name → option to create item inline or skip

**Dashboard search:**
- Query: matches on `raw_name` OR linked `item.name` via `ILIKE`
- Debounced input (300ms)
- Results update in real-time below the search bar

### Geolocation matching logic

```typescript
function findNearestStore(
  userLat: number,
  userLng: number,
  stores: Store[],
  maxDistanceMeters: number = 200
): Store | null {
  // Haversine formula for each store with non-null geo_lat/geo_lng
  // Return closest store within maxDistanceMeters, or null
}
```

- Runs client-side (stores list is small, already fetched)
- Only considers stores with non-null `geo_lat` and `geo_lng`
- Threshold: 200m (configurable)

### `/purchases/new` query parameters

```
/purchases/new
  ?store_id=<uuid>           # pre-select store
  &item_id=<uuid>            # pre-select item
  &name=<text>               # pre-fill raw_name
  &from_wishlist=<uuid>      # track wishlist entry for post-purchase prompt
```

All params are optional. The form works with none, some, or all of them.

---

## 7. Server Actions

```
lib/actions/stores.ts
  → createStore(formData: { name, geo_lat?, geo_lng? })
  → updateStore(id, formData: { name, geo_lat?, geo_lng? })
  → deleteStore(id)
    // Attempts delete. If store has purchases, Postgres rejects (restrict).
    // Returns { error: 'has_purchases', count: N } so client can show message.

lib/actions/purchases.ts
  → createPurchase(formData: {
      store_id, raw_name, purchased_at, quantity,
      unit_volume_ml?, unit_price_eur,
      item_id?, notes?, product_url?
    })
    // Optionally creates a new item in the same action if user
    // chose to create one inline (receives item fields instead of item_id).
  → updatePurchase(id, formData)
  → deletePurchase(id)

lib/actions/items.ts
  → createItem(formData: { name, category?, default_volume_ml? })
  → updateItem(id, formData)
  → deleteItem(id)
  → linkPurchasesToItem(itemId, purchaseIds: string[])
  → unlinkPurchaseFromItem(purchaseId)

lib/actions/wishlist.ts
  → createWishlistEntry(formData: { text, notes? })
  → updateWishlistEntry(id, formData: { text, notes? })
  → deleteWishlistEntry(id)
```

Each action:
1. Creates server Supabase client (cookie-aware)
2. Performs insert/update/delete (RLS enforces ownership)
3. Calls `revalidatePath()` to refresh the page
4. Returns `{ success: true }` or `{ error: string }`

**Note on `createPurchase` with inline item creation:**
- If the form includes `new_item: { name, category?, default_volume_ml? }` instead of `item_id`, the action:
  1. Creates the item first (`insert into items`)
  2. Uses the returned `item.id` as `item_id` for the purchase
  3. Both operations in a single action call

---

## 8. Onboarding Flow

1. User visits `/` → middleware detects no session → redirect to `/login`
2. User enters email → `supabase.auth.signInWithOtp({ email })`
3. User clicks magic link in email
4. `/auth/callback` exchanges code for session → redirect to `/`
5. Trigger auto-creates `profiles` row
6. `/` shows empty state: *"Welcome to Boozer! Start by adding a store you shop at, then log your first purchase."*
7. User creates a store → adds a purchase → app is live

**No manual SQL. No env vars. No admin setup.**

---

## 9. Data Import (Excel Migration)

**Purpose:** Seed the database with historical purchase data from an existing Excel spreadsheet. This is a one-time migration run after initial deployment.

**Source format (Excel/CSV):**

| Column | Example |
|---|---|
| Date purchased | 2024-03-15 |
| Store name | Maxima |
| Product name | Torres 10 |
| Volume in liters | 1 |
| Price per bottle/item | 14.99 |
| Notes | freeform — FX info, tax, sale, gift, quantity, discounts |
| Price per 1l | 14.99 (calculated, not imported) |

**Column mapping:**

| Excel column | Schema field | Transformation |
|---|---|---|
| Date purchased | `purchases.purchased_at` | Direct (date) |
| Store name | `stores.name` → `purchases.store_id` | Deduplicate, create stores, reference by FK |
| Product name | `purchases.raw_name` | Direct |
| Volume in liters | `purchases.unit_volume_ml` | `value × 1000` |
| Price per bottle/item | `purchases.unit_price_eur` | Direct |
| Notes | `purchases.notes` | Direct (import as-is) |
| Price per 1l | (not imported) | Calculated at display time |

**Import script:** `scripts/import-excel.ts`

**Script behavior:**
1. Reads CSV (exported from Excel)
2. Extracts unique store names → bulk-creates `stores` rows (no geo for imported stores)
3. For each purchase row:
   - Looks up `store_id` by name
   - Converts volume: `liters × 1000` → ml
   - Sets `quantity = 1` (default; notes may contain actual quantity but parsing is deferred)
   - Sets `user_id` from environment variable or script argument
4. Bulk-inserts purchases
5. Uses Supabase service role key (`SUPABASE_SERVICE_ROLE_KEY`) to bypass RLS for import

**Post-import manual steps (via app UI):**
- Review imported stores, add geolocation where desired
- Create canonical items (e.g., "Torres 10" / Brandy)
- Link imported purchases to items using the `/items/[id]` suggestion UI

**Timing:** Run after v1 is deployed and tested with a few manual entries. The import validates that the schema handles real data correctly.

---

## 10. Project Structure

```
app/
  layout.tsx                    # root layout, includes BottomNav + GeoContext
  page.tsx                      # dashboard (home)
  login/page.tsx                # magic link form
  auth/callback/route.ts        # code exchange
  purchases/
    page.tsx                    # full history + search
    new/page.tsx                # add form (inline item creation, query param pre-fill)
    [id]/edit/page.tsx          # edit form (includes store reassignment)
  stores/
    page.tsx                    # list + inline add/delete
    [id]/page.tsx               # detail + inline edit + purchases at store
  items/
    page.tsx                    # list + inline add/delete
    [id]/page.tsx               # detail + inline edit + linked purchases + suggestions
  wishlist/page.tsx             # list + inline add/edit/delete

components/
  BottomNav.tsx                 # persistent nav bar, reads GeoContext for [+] pre-fill
  StoreSelector.tsx             # typeahead store picker (create new inline)
  PurchaseNameInput.tsx         # typeahead: searches items + raw_names, inline item creation
  PurchaseCard.tsx              # display: raw_name + €/L, price + vol + qty, store link + date
  GeoLocator.tsx                # sets GeoContext with detected store
  WishlistPanel.tsx             # dashboard wishlist section (tappable entries)
  ItemBadge.tsx                 # item.name + category chip on purchase cards
  LinkSuggestions.tsx           # unlinked purchase suggestions on item detail page
  InlineEditor.tsx              # reusable edit-in-place component (stores, items)
  EmptyState.tsx                # reusable empty state component
  WishlistRemovePrompt.tsx      # post-purchase prompt to remove wishlist entry

lib/
  supabase/
    client.ts                   # browser client (for typeahead queries)
    server.ts                   # server client (cookie-aware, for actions)
    middleware.ts                # session refresh logic
  actions/
    stores.ts
    purchases.ts
    items.ts
    wishlist.ts
  geo.ts                        # Haversine distance, findNearestStore
  types.ts                      # DB types
  context/
    GeoContext.tsx               # React context for geo-detected store

supabase/
  schema.sql                    # all tables, triggers
  rls.sql                       # all policies
  seed.sql                      # optional dev seed data

scripts/
  import-excel.ts               # one-time CSV import
  sample-data.csv               # sanitized test data

middleware.ts                    # Next.js middleware → calls lib/supabase/middleware.ts
public/
  manifest.json
  icons/
```

---

## 11. Acceptance Criteria (MVP)

### Authentication
- [ ] User can sign in with magic link and stays logged in across browser restarts (90-day refresh token)

### Dashboard
- [ ] Dashboard shows: search bar, geo-detected store (as informational link), wishlist, recent purchases
- [ ] Dashboard search returns ALL purchases across all stores (matches `raw_name` OR linked `item.name`)
- [ ] Dashboard does NOT filter by store
- [ ] Geo-detected store is an informational link to `/stores/[id]`, not a filter
- [ ] Geo bar is hidden when no store is detected
- [ ] App is fully functional with no geo/store detection

### Wishlist
- [ ] Wishlist is shown prominently on dashboard above recent purchases
- [ ] Wishlist entries are tappable → pre-fill dashboard search bar
- [ ] User can add/edit/delete wishlist entries (text + optional notes)
- [ ] After purchase via wishlist tap flow, user is prompted to remove the wishlist entry

### Purchases
- [ ] User can add a purchase with typeahead on store name and product name
- [ ] Typeahead shows both canonical items and past raw_names
- [ ] User can create a new item inline during purchase creation
- [ ] User can skip item creation (save with raw_name only)
- [ ] `purchased_at` defaults to today's date (date picker, not datetime)
- [ ] User can view purchase history with search-by-name filtering
- [ ] Each purchase displays: raw_name + €/L (line 1), unit price + volume + qty (line 2), store link + date (line 3)
- [ ] Linked purchases show item badge (item.name + category)
- [ ] Store names on purchase cards link to `/stores/[id]`
- [ ] User can edit/delete a purchase
- [ ] Editing a purchase allows reassigning to a different store

### Stores
- [ ] User can create/edit/delete stores (with optional geolocation)
- [ ] Store editing is inline on the detail page
- [ ] Store detail page shows all purchases at that store (searchable)
- [ ] Deleting a store with no purchases works immediately
- [ ] Deleting a store with purchases shows clear error message with count
- [ ] User can reassign purchases to a different store by editing each purchase

### Items
- [ ] User can create/edit/delete canonical items (name, category, default volume)
- [ ] Item editing is inline on the detail page
- [ ] Item detail page shows all linked purchases
- [ ] Item detail page shows suggested unlinked purchases (name match)
- [ ] User can link/unlink purchases to items

### General UX
- [ ] Persistent bottom navigation bar is visible on every authenticated page
- [ ] Bottom nav includes: Home, List, Add (+), Stores, Items
- [ ] `[+]` pre-fills geo-detected store when available
- [ ] `[+]` pre-fills store when on a store detail page (overrides geo)
- [ ] `[+]` pre-fills item + name when on an item detail page
- [ ] `[+]` carries `from_wishlist` param through the wishlist → purchase flow

### Data Import
- [ ] Import script reads CSV and creates stores + purchases
- [ ] Imported stores have correct names, no geolocation (to be added manually)
- [ ] Imported purchases have correct date, raw_name, volume (converted from L to ml), unit price, and notes
- [ ] Imported purchases default to `quantity = 1`
- [ ] All imported data belongs to the correct user
- [ ] After import, purchases are searchable on the dashboard
- [ ] After import, canonical items can be created and linked to imported purchases via the app UI

### Security
- [ ] Second user signing up sees only their own data
- [ ] RLS blocks cross-user data access
- [ ] App works on mobile (responsive, PWA-installable)

---

## 12. Future Enhancement Paths

| Enhancement | Migration path | Breaking? |
|---|---|---|
| **Household sharing** | Add `households`, `household_members` tables. Add nullable `household_id` to all user-scoped tables. Backfill with default household per user. Update RLS. | No |
| **Photo uploads** | Enable Supabase Storage bucket. Build upload UI. Populate existing `photo_urls` column. | No |
| **Category normalization** | Replace freeform `items.category` text with a `categories` table + FK. Migrate existing values. | No |
| **FX conversion API** | `fx_currency` + `fx_unit_price` columns already stored. Add real-time conversion to EUR on input using exchange rate API. Display converted price alongside FX price. | No |
| **Store address** | Add `address text` column to stores. | No |
| **Wishlist status tracking** | Add `status` column + enum instead of delete. | No |
| **Wishlist store targeting** | Add `store_ids UUID[]` column to `wishlist_entries`. On wishlist form, add optional multi-select to link one or more stores. On dashboard, display stores below each wishlist entry (e.g., "Looking at: BevMo, Maxima"). Helps user remember where to look, or buy from specific preferred locations. | No |
| **Wishlist + nearby stores** | Add optional `item_id` FK to `wishlist_entries`. On dashboard, show items from wishlist with available stores where you've bought similar items in the past. Requires (1) item linking UI in wishlist form, (2) query past purchases by item to find stores, (3) display as "Available at: [Store A, Store B]" on dashboard wishlist panel. | No |
| **Better search** | Replace `ILIKE` with `pg_trgm` trigram matching or Postgres full-text search (`tsvector`/`tsquery`). | No |
| **Auto item matching** | Use `pg_trgm` similarity scoring to auto-suggest item links on purchase creation. | No |
| **Barcode scanning** | Add `barcode_ean` to items. Integrate camera scan library. | No |
| **Bulk store reassignment on delete** | Add `deleteStoreAndReassign(storeId, targetStoreId)` action. Show store picker dialog before deletion. | No |
| **Volume unit toggle** | UI-only change. Accept ml/cl/L input, convert to ml for storage, display in preferred unit. No schema change. | No |
| **Parse structured data from notes** | Script or UI to extract FX amounts, quantities, gift recipients, discounts from imported notes into proper fields. | No |
| **In-app CSV import** | Build a `/settings/import` page with file upload, column mapping UI, preview, and confirm. Replaces the script for future imports. | No |
