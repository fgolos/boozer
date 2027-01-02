# Boozer - Product and Technical Specification (v1.4)

## 1. Overview

Boozer is a mobile-first PWA for tracking personal alcohol purchases, comparing prices, managing a shopping wishlist and keeping a home-bar inventory (My Bar).

Core goals:
- Fast in-store lookup of historical prices.
- Store-aware browsing with optional geolocation convenience.
- Low-friction purchase capture with type-ahead and inline entity creation.
- Item-centric data model for cleaner history and analytics.
- Physical bottle inventory kept separate from purchase history.
- Consistent, predictable UX patterns across pages.

## 2. Current Product Behavior (Source of Truth)

This spec describes application behavior. DEV and Production use separate
Neon environments, with the PWA and MCP endpoint hosted on Vercel.

Major characteristics:
- Purchases are item-centric: `item_id` is mandatory in DB.
- `legacy_name` exists as an optional compatibility/display field.
- Item category is required in the database and enforced as non-empty.
- Category suggestions are served by a dedicated DB function: `search_item_categories(text, integer)`.
- Purchase cards are context-aware (`default`, `store`, `item`).
- Error display is standardized via a shared red alert component.
- Page titles are standardized via route metadata and a root title template.
- Route construction is centralized in `lib/routes.ts`.

## 3. Architecture

Frontend:
- Next.js App Router + React + TypeScript.
- Tailwind CSS.
- PWA manifest in `public/manifest.json`.

Backend:
- Neon Auth, Data API, PostgreSQL and RLS in separate DEV and Production environments.
- Server writes via Next.js server actions (`lib/actions/*`).
- Reads via server components and client components (as needed).

Auth/session:
- Google sign-in using Neon Auth.
- User data isolation via per-table `user_id = auth.uid()` RLS policies.

Scout retailer search:
- Server-only engine in `lib/scout/`, independent of the purchase, item, store and Wishlist models.
- Owner-only streaming API `GET /api/scout/search`, used by the `/scout` screen (`app/scout/`, `lib/scout-ui/`). See `SCOUT.md`.

## 4. Data Model

For a fresh database, apply `neon/schema.sql` followed by every file in
`neon/migrations/` in filename order. The baseline creates `bar_bottles` with
RLS enabled and no app access. `20261231_my_bar.sql` creates the table only
on older databases, then installs the indexes, integrity and revision triggers,
policies, grants and RPCs on both paths. Apply only pending migrations to an
existing database. Neither path infers stock from purchase history.

```sql
create extension if not exists pgcrypto;

create table public.profiles (
  id          uuid primary key references neon_auth."user"(id) on delete cascade,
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
  category          text not null check (btrim(category) <> ''),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.purchases (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  store_id        uuid not null references public.stores(id) on delete restrict,
  legacy_name     text,
  purchased_at    date not null default current_date,
  quantity        integer not null default 1,
  unit_volume_ml  integer,
  unit_price_eur  numeric(12,2) not null,
  fx_currency     text,
  fx_unit_price   numeric(12,2),
  product_url     text,
  notes           text,
  photo_urls      text[],
  item_id         uuid not null references public.items(id) on delete restrict,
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

-- One row per physical bottle (abridged).
create table public.bar_bottles (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  item_id       uuid not null references public.items(id),
  purchase_id   uuid references public.purchases(id) on delete set null,
  volume_ml     integer check (volume_ml > 0),          -- nominal size, not remaining volume
  status        text not null default 'sealed',         -- sealed | open | low | finished | removed
  source        text not null,                          -- purchase | gift | initial
  opened_at     date,                                   -- never on sealed
  finished_at   date,                                   -- finished only, not before opened_at
  notes         text,
  removal_note  text,                                   -- removed only
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
```

Indexes in use:
- `purchases_item_id_idx`
- `purchases_store_id_idx`
- `purchases_user_purchased_at_idx`
- `stores_user_name_idx`
- `items_user_name_idx`
- `bar_bottles_user_status_idx`, `bar_bottles_item_id_idx`, `bar_bottles_purchase_id_idx`

Functions in use:
- `handle_new_user()` trigger helper for profile bootstrap
- `set_updated_at()` trigger helper
- `search_item_categories(p_query text, p_limit integer default 10)` for category type-ahead
- `create_purchase_atomic(p_id, p_purchase, p_bar_quantity)` saves a purchase, any inline store or item and its sealed My Bar bottles in one transaction; replaying the same client-generated purchase ID with the same details returns the saved purchase without new bottles, and a replay with changed details is refused (only an explicit edit changes a saved purchase)
- `add_bar_bottles(p_ids, p_bottle)` adds 1–50 identical bottles (optionally creating the Item) with client-generated IDs, so a retried save is idempotent; a retry must repeat exactly the saved batch, otherwise it is refused
- `check_bar_bottle()` and `check_purchase_bar_links()` triggers enforce owner-scoped Items, same-Item purchase links within the purchase quantity, and block purchase edits that would change the Item or drop the quantity below its linked bottles

Implications:
- A purchase cannot exist without an item.
- Deleting a referenced item/store is blocked by FK restrictions; an Item with any bottle (including finished or removed ones) cannot be deleted.
- `legacy_name` is optional and primarily backward-compatibility metadata.
- Categories are not nullable at the database layer.
- Bottles are never physically deleted by the app (no delete grant); a mistaken bottle is marked Removed. Deleting a purchase keeps its bottles and clears their link.
- A gift bottle cannot link a purchase. Stock is never inferred from purchase history.

## 5. Routes and Page Titles

Root metadata title template:
- `%s | Boozer` (default title: `Boozer`).

Route metadata currently implemented:
- `/` -> Home
- `/login` -> Sign In to Boozer (UI heading; route has no explicit metadata export)
- `/bar` -> My Bar (optional `?q=` search and `?filter=open|sealed|low|out`)
- `/bar/new` -> Add Bottle (optional `item_id`, `purchase_id` and `returnTo`)
- `/bar/[id]` -> Bottle details and corrections (optional `returnTo`)
- `/purchases` -> Purchases
- `/purchases/new` -> Add Purchase
- `/purchases/[id]/edit` -> Edit Purchase (canonical permanent purchase URL, without returnTo)
- `/stores` -> Stores (Catalog; optional `?q=` name filter)
- `/stores/new` -> Add Store
- `/stores/[id]` -> Store; `?edit=1` -> Edit Store
- `/items` -> Items (Catalog; optional `?q=` name/category filter)
- `/items/new` -> Add Item
- `/items/[id]` -> Item; `?edit=1` -> Edit Item
- `/scout` -> Scout (retailer search; see `SCOUT.md#scout-screen`)

## 6. Design System and Core UX Patterns

### 6.1 App UI foundation

- Keep the system font, light surfaces and indigo identity. Tailwind `@theme` aliases in `app/globals.css` define brand, text, surfaces, borders and status roles. Use `ink`, `ink-muted` and `ink-subtle` for text; placeholders also use `ink-subtle`. Purchase cards share standalone CSS with the ChatGPT widget; price tiers use green, lime, amber and red at shade 700.
- On migrated surfaces, use Tailwind's 18/28 page, 16/24 section, 16/22 row, 14/20 secondary and 12/16 caption roles. Keep captions at 12 px or larger. Section counts use an inline `Badge`. Use 4, 8, 12, 16 and 24 px spacing; keep mobile gutters at 16 px.
- Use the shared `components/ui` buttons and labelled fields. Inputs are 16 px and at least 44 px high. Primary actions, list links and preset chips have 44 px targets; secondary inline links target 24 px rather than the size of a button. Use `ui-focus` for visible keyboard focus and leave pinch zoom enabled.
- In `InlineField`, focus on the input outlines the entire bordered field. Tabbing to a trailing link outlines only the link.
- Items and Stores use `ListGroup` / `ListRow`: each row is at least 58 px high, with wrapping names, a whole-row detail link and a trailing chevron. Map, distance and Directions links are independent secondary-line targets, never nested. Stores show immediately and re-sort by distance when location resolves.
- Home has exactly two sections, Wishlist then Recent Shopping, with a shared section heading and right-hand action. Wishlist still collapses without losing expanded rows or drafts; its notes are secondary text, not prices promoted to headings. Scout uses the same controls, surfaces, badges and feedback roles.
- Recent Shopping summarizes the five most recent shopping groups (or fewer): purchases at the same store on the same date form one group. It shows the combined total of those groups, then per group the store (linking to the store), date, item count and total, and each purchase's name, quantity and known volume linking to the purchase. Groups with more than five lines show four and a Show more toggle. Groups sort by date, then the newest creation time. Home reads through the entire fifth group's date across API pages so totals include every purchase, computed in cents. All purchases opens the full history.

### 6.2 Purchase card

Purchase card layout:
- Use 16 px for the title and €/L and 14 px for metadata and notes. The title link is stretched across the card to open the purchase. Store, Item details, merchant and note links are separate keyboard and tap targets.
- Below the title, show category where relevant, volume, unit price and quantity. The next line shows date and related links, followed by notes if any. Long titles take the full card width, with €/L moving below them when it doesn't fit beside the title. Detail lines wrap as running text, and separator dots stay attached to the preceding part so no wrapped line starts with one.
- Cards and the compact Table use the same four-position €/L marker. The taller bar and accessible label convey the quarter of that item's observed price range without relying on colour. Item detail and Purchases explain the marker. Tier boundaries and single-price histories are unchanged; a single known price is in the lowest quarter, and missing volume shows a dash without a marker. If the history range isn't available, a calculable €/L remains numeric without claiming a tier.

Context variants:
- `default`: show category and store link.
- `store`: omit the redundant store link.
- `item`: lead with the purchase date and omit the redundant item link and category.

Display-name resolution:
- Prefer linked `item.name`.
- Fallback to `legacy_name` only if item object is not present.

### 6.3 Error handling

- Migrated screens use `EmptyState` for empty results, `InlineError` for actionable failures, and `Notice` for hints and status. Query failures on Items and Stores reach the in-app error boundary rather than masquerading as empty lists.
- The app has styled not-found and retryable route error states. Form action failures stay on the form with an accessible alert; deletion failures appear with the docked actions. A purchase saved without successful Wishlist cleanup is reported as saved and cannot be submitted twice.

### 6.4 Input copy consistency

Type-ahead/select inputs use aligned action-language placeholders:
- Store selector: "Search or add store..."
- Item selector: "Search or create item..."

### 6.5 Header and navigation behavior

- The 52 px sticky header and bottom navigation stay centered at a maximum of 512 px. Forms use 512 px, lists 672 px and tables up to 1152 px. Tab headers offer Account (identity, environment and POST Sign out) via a native popover with keyboard and light-dismiss fallback.
- Main navigation has five equal tabs: Home, My Bar, Purchases, Scout, Catalog. SVG icons, 12 px labels, an active pill and `aria-current` distinguish tabs. There is no central Add button. Reserve the iPhone bottom inset.
- Catalog links to Items and Stores. Remember the section in local storage and tab URLs in session storage. Filters replace the URL rather than adding history entries. Re-selecting the active tab scrolls to the top (from detail, opens its Catalog list). Re-selecting Scout also focuses search.
- Remember scroll positions in memory by URL, including delayed purchase results. Preserve the selected view per list, using the last global preference for a new list. Scout tab returns never trigger a retailer request or focus a populated field.
- A DEV badge appears in page headers and sign-in only for Vercel Preview deployments built from the trusted `dev` branch. Production and feature previews do not show it.
- Create and purchase edit forms show `Cancel` on the right, returning to `returnTo` when supplied or the corresponding list otherwise (Home for purchases created from the wishlist). Catalog edit mode docks Cancel followed by Save changes.
- Header and form actions keep a minimum 44px touch target; the fixed form action bar retains the bottom safe-area inset. Error messages in the bar reserve additional scroll space so the last field stays reachable.
- A stable scrollbar gutter keeps aligned controls from shifting between short and long pages.
- Item/store details show a contextual Back link and Edit. Back from edit leaves edit mode. Cancel and Save return to the same read view, retaining its search and origin.
- The redundant header home icon is removed; Home remains available in bottom navigation.
- Forms replace bottom navigation with docked actions. Item/store Delete is separate from Save and only appears in edit mode. Related purchases appear in read mode with Catalog active.
- Contextual Add actions sit in page headers (`HeaderAdd`), with a plus icon whose label collapses to an accessible name below 380 px: Add purchase on Home and Purchases, Add bottle on My Bar, Add item on Items and Add store on Stores. Item and Store details keep their prefilled Add purchase links. Each passes the current URL as `returnTo`; field prefill is resolved by the destination form.

## 7. Purchase Flows

### 7.1 New purchase (`/purchases/new`)

Form fields:
- Store (required)
- Item (required, type-ahead)
- Price EUR (required)
- Volume, quantity, date
- FX currency and FX price under **More details**
- Notes
- Product URL

Behavior:
- If `store_id` is present in the URL, that store is loaded and selected.
- If `item_id` is present in the URL, that item is loaded and selected.
- If no `store_id` is present, the form can auto-select the nearest nearby store via geolocation, including on direct deep links.
- Selecting an existing item sets `item_id` and may prefill default volume.
- If no existing item is selected, submit auto-creates item using entered name.
- New item auto-creation uses `new_item_name` (+ default volume, optional category in action contract).
- Wishlist-origin purchases offer a checked-by-default `Remove from wishlist` option before saving.
- Use the authenticated owner's saved Wishlist name. Select a single exact catalogue match (ignoring case and repeated whitespace); require a choice for multiple matches. With no match, keep the new item and category flow. Recheck inline creation for duplicates before writing.
- When the authenticated owner's Wishlist entry contains one distinct product URL, prefill Product URL. Identical repeated URLs count once; different URLs or a retailer homepage alone are not used. The first line-leading euro price is a hint above the price field, never the value of Price.
- Add, Edit and Wishlist purchases share this field and tab order: Store, Item (Category when needed), Volume, Quantity, Price, Date, Product URL, Notes, More details. Validation focuses the first invalid field in that order.
- Keep the native date picker. Price and Date each fill a separate row below `sm` (640 CSS px) and share a row from that breakpoint up.
- Quantity (1–6) and Volume (previous sizes) each use a full-width row. Custom inputs fill the remaining space; controls wrap rather than shrink below 44 × 44 px.
- New purchases show a checked-by-default **Add to My Bar** option below Quantity. For quantities above one, a Sealed bottles count follows the quantity until the owner lowers it (for example a bottle bought as a gift). Saving calls `create_purchase_atomic` with a client-generated purchase ID, so the purchase, any inline store or item and the sealed `purchase` bottles are written in one transaction and a retried submit never duplicates them.

<details>
<summary>Price and Date regression check (run in the DEV Add Purchase browser console at each test width)</summary>

```js
(() => {
  const form = document.querySelector('form.ui-form')
  const price = form.querySelector('input[id$="-price"]').getBoundingClientRect()
  const input = form.querySelector('input[type="date"]')
  const date = input.getBoundingClientRect()
  const field = input.parentElement.getBoundingClientRect()
  const bounds = form.getBoundingClientRect()
  const css = getComputedStyle(form)
  const left = bounds.left + parseFloat(css.paddingLeft)
  const right = bounds.right - parseFloat(css.paddingRight)
  const full = rect => Math.abs(rect.left - left) <= 1 && Math.abs(rect.right - right) <= 1
  const fits = date.left >= field.left - 1 && date.right <= field.right + 1 && date.right <= right + 1
  const layout = matchMedia('(min-width: 40rem)').matches
    ? Math.abs(price.top - date.top) <= 1 && price.right < date.left
    : full(price) && full(date) && full(field) && price.bottom < date.top
  if (!fits || !layout || date.height < 44) throw new Error(`Price/Date layout failed at ${innerWidth}px`)
  return { width: innerWidth, left, right, price, date, field }
})()
```
</details>


### 7.2 Edit purchase (`/purchases/[id]/edit`)

Capabilities:
- Reassign store.
- Re-link to existing item or create a new item from typed value.
- Edit all numeric/date/notes/URL fields.
- Edit optional `legacy_name` and FX fields under **More details**. It starts open if any of those fields already has a value.
- Delete purchase. Its linked My Bar bottles stay in My Bar without a purchase link; the confirmation says how many.
- A My Bar box shows how many of the purchase's bottles are linked and, while fewer than the quantity, an **Add to My Bar** link that opens Add Bottle prefilled with the Item and purchase. Editing a purchase never creates bottles by itself, and the database rejects changing the Item or lowering the quantity below the linked bottle count.
- Purchase dates link directly to the purchase edit route; browser copy-link is available without an extra button. MCP returns the canonical environment-specific HTTPS URL without transient returnTo. The existing edit route checks authenticated ownership and returns not found for missing or inaccessible IDs. Google authentication preserves validated same-origin destinations.

## 8. Search Behavior

### 8.1 Purchases search (`/purchases`)

Home has no search. The Purchases page searches all purchases by:
- `legacy_name`
- linked `item.name`
- linked `item.category`
- linked `store.name`
- `notes`

Results:
- Deduplicated merge of query branches.
- Sorted by `purchased_at` descending.
- Section includes count badge.

My Bar has its own client-side search (section 12).

### 8.2 Store detail search (`/stores/[id]`)

Scoped to selected store ID, matching by:
- `legacy_name`
- linked `item.name`
- linked `item.category`
- `notes`

Cards render in `store` context.

### 8.3 Item detail search (`/items/[id]`)

Scoped to selected item ID, matching by:
- linked `store.name`
- `notes`

Cards render in `item` context.

## 9. Item and Store Management

### 9.1 Item detail enhancements

- Show the wrapping name, category, purchase count, available €/L range, manufacturer and Difford's links, and an explicit Scout search. Price history maintains its aspect ratio and date axis. Edit opens `ItemForm` at `?edit=1`.
- An **In My Bar** section lists the Item's bottles, including finished and removed history, with the active count and an Add bottle link prefilled with the Item.
- Category entry supports type-ahead suggestions from existing categories via `CategoryTypeaheadInput`.
- Users can pick a suggested category or enter a new free-form category.

### 9.2 Store detail enhancements

- Show the wrapping name, purchase count and Maps link when coordinates exist. Edit opens `StoreForm` at `?edit=1`.
- Store selector/search UI ranks stores by distance when browser location is available.

### 9.3 Safe deletion behavior

Store deletion:
- Server action checks purchase count before delete.
- If count > 0, returns descriptive message with count.

Item deletion:
- Same pre-check and descriptive message with count.
- Also blocked while any My Bar bottle (including finished or removed) references the Item.

UI:
- Delete errors are shown next to the docked actions without navigating away.
- Store and item delete actions require explicit `window.confirm(...)` acknowledgement in the detail headers.

## 10. Geolocation and Add Actions

Bottom navigation is persistent on tab and read-first detail pages, not forms. Add actions are page-header buttons (section 6.5), not a navigation button:
1. Item detail (`/items/[id]`) -> Add purchase prefilled with that item; Add bottle in its In My Bar section.
2. Store detail (`/stores/[id]`) -> Add purchase prefilled with that store.
3. Items and Stores lists -> `/items/new` and `/stores/new`.
4. My Bar -> `/bar/new`.
5. Home and Purchases -> `/purchases/new` with no URL prefill.

Geolocation:
- Optional convenience only.
- App remains fully usable without location match.
- Nearby-store prefill is resolved in `PurchaseForm`; Home no longer lists nearby stores.

## 11. Wishlist

- The dashboard `WishlistPanel` starts open. Its heading and count toggle the whole list without discarding drafts or expanded rows. `+ Add` opens a name field above the list; `+ Add notes` reveals the optional multiline field.
- The dashboard shows all wishlist entries in case-insensitive A-Z title order, using Unicode English collation and ID ascending as a tie-breaker. The server supplies the same order after additions and renames, independent of browser collation.
- Each row shows the name and an optional one-line preview of the first note line, emphasizing a leading euro price. A retailer link on that line opens independently. Displayed links use the hostname without leading `www.` and preserve the full destination.
- Tap a row, even one without notes, to expand or collapse it independently. Expansion shows the full note in its original order with line breaks and all links, then `Record purchase`, `Edit`, `Find prices` and `Delete`. Deletion requires confirmation. Inline editing preserves plain text and full URLs. Add/edit note fields grow from one to twelve lines; Ctrl/Cmd+Enter submits and Escape cancels.
- `Record purchase` opens the existing purchase form with `name`, `from_wishlist` and `returnTo`. The optional removal happens only after saving the purchase.
- `Find prices` opens `/scout` and searches the wish name. A Scout offer can open the same Wishlist form prefilled with provenance notes, to create a wish or append to an existing one; only Save writes.
- ChatGPT's [wishlist note convention](../plugins/boozer-protocol/skills/boozer-protocol/SKILL.md#wishlist-notes-formatting) puts a comparable single-unit offer first, conditions and alternatives below, and the verification date last when known. It is not a schema: handwritten notes still work and existing data is not rewritten.
- Wishlist CRUD actions live in `lib/actions/wishlist.ts`.

## 12. My Bar (Issue #90)

My Bar is the physical home-bar inventory: one `bar_bottles` row per bottle, separate from purchase history. Purchases record buying; bottles record what is at home.

States and dates:
- Active states are Sealed, Open and Low; Finished and Removed are history. Volume is the nominal bottle size, not a remaining amount.
- Dates follow the action (`statusChange` in `lib/bar.ts`, mirrored by the MCP rules): opening a Sealed bottle records today, Finish records today and Sealed clears both dates. Correcting a Low, Finished or Removed bottle back to Open keeps its known opening date, or leaves it unknown: an unknown opening date is never invented. Removed takes an optional reason that is never required.
- Sources are Initial stock, Gift and Purchase. Only Purchase bottles may link a purchase of the same Item, within its quantity.

List (`/bar`):
- Groups active bottles by category, then Item A–Z. A single bottle is one row; several bottles collapse to the Item name with status counts (`1 open · 2 sealed`) and expand in place (remembered for the session; a search with one matching Item opens it, even if it was collapsed before).
- Filters: All (active), Open, Sealed, Low and Out of stock (tracked Items with no active bottle). Search matches every word against the Item name and category, ignoring case and accents. Both live in the URL for Back navigation. The summary counts matching bottles in stock (`3 of 6 bottles in stock`) or matching Items out of stock. Rows retained after a change count only if they still match, including after Undo.
- Each bottle row has one quick action (Sealed → Open, Open → Mark low, Low → Finish) and a `…` state menu for any other state, with Remove set apart at the end; Remove asks for the optional reason inline. Changes save immediately and show a 10-second Undo toast. Changed bottles stay visible until the filter or search changes. Saves are guarded by `updated_at`, so a stale change reports a conflict instead of overwriting.
- A failed or interrupted change reloads that bottle (`getBottle`). If the read also fails, only that row's state controls are replaced by **Reload** until a read succeeds. Reload never repeats the write. A confirmed change shows Undo as usual; otherwise the row shows the saved state and a new action uses its dates and `updated_at`.

Add Bottle (`/bar/new`):
- Item type-ahead (or a new Item with category), number of bottles (1–6 presets, custom up to 50), volume (previous sizes; a single known size is prefilled), state, opening date for non-sealed bottles, source and notes.
- The purchase selector appears only for the Purchase source and lists the Item's latest 50 purchases with their linked counts; a purchase without room for the bottles is disabled. Item detail and the purchase Add to My Bar link prefill the Item and purchase.

Bottle details (`/bar/[id]`):
- The Item name links to the Item. A linked purchase links to its edit page. **Find prices** opens Scout for the Item and **Add to Wishlist** adds the Item name once (an existing same-name wish shows as already listed).
- The form corrects state, dates, removal reason, volume, source, purchase link and notes. The Item cannot be changed in the PWA; there is no delete.

ChatGPT reads My Bar with `get_bar_inventory` and changes it through management drafts (`add_bottles`, `update_bottle`); purchase imports can add their bottles with a per-line `bar_quantity`. See [CHATGPT_IMPORT.md](CHATGPT_IMPORT.md#my-bar-boozer-protocol-060).

## 13. Server Actions

Main actions:
- `lib/actions/purchases.ts`
  - `createPurchase` (atomic with its My Bar bottles via `create_purchase_atomic`)
  - `updatePurchase`
  - `deletePurchase`
- `lib/actions/bar.ts`
  - `addBottles`
  - `updateBottle` (optimistic `updated_at` check)
  - `getBottle` (reloads one bottle after a failed list change)
  - `getPurchaseOptions`
- `lib/actions/stores.ts`
  - `createStore`
  - `updateStore`
  - `deleteStore`
  - `parseGoogleMapsUrl`
- `lib/actions/items.ts`
  - `createItem`
  - `updateItem`
  - `deleteItem`
- `lib/actions/wishlist.ts`
  - wishlist CRUD

Write-path behavior:
- Validate auth via the Neon server session.
- Perform mutation under RLS.
- Return typed success/error result.
- Revalidate relevant routes.

## 14. RLS

RLS policy model remains straightforward:
- All user-scoped tables enforce ownership via `user_id = auth.uid()`.
- Profiles table uses `id = auth.uid()`.

Policies are defined in `neon/schema.sql` and `neon/migrations/`.

## 15. Project Structure (Current)

```text
app/
  error.tsx
  layout.tsx
  not-found.tsx
  page.tsx
  login/
    layout.tsx
    page.tsx
  auth/
    callback/route.ts
    signout/route.ts
  bar/
    page.tsx
    BarList.tsx
    BottleFields.tsx
    new/
      page.tsx
      NewBottleForm.tsx
    [id]/
      page.tsx
      BottleForm.tsx
      WishlistButton.tsx
  purchases/
    page.tsx
    _components/PurchaseForm.tsx
    new/
      page.tsx
    [id]/edit/
      page.tsx
  stores/
    page.tsx
    StoresList.tsx
    [id]/
      page.tsx
      StoreDetailHeader.tsx
      StorePurchasesSearchList.tsx
  items/
    page.tsx
    ItemsList.tsx
    [id]/
      page.tsx
      ItemDetailHeader.tsx
      ItemBar.tsx
      ItemPurchasesSearchList.tsx

components/
  BottomNav.tsx
  ErrorAlert.tsx
  HeaderAdd.tsx
  PurchaseCard.tsx
  PurchaseNameInput.tsx
  SectionHeader.tsx
  StoreSelector.tsx
  WishlistPanel.tsx
  ui/
  ...

lib/
  routes.ts
  actions/
  bar.ts          My Bar types, state/date rules, grouping and search
  context/GeoContext.tsx
  format.ts
  geo.ts
  neon/
  recent-shopping.ts  Home Recent Shopping groups and totals
  scout/          retailer search engine (see SCOUT.md)
  scout-ui/       Scout screen helpers (browser storage, stream client, display, purchase matching)
  types.ts

neon/
  schema.sql
  migrations/
  tests/
```

## 16. Acceptance Checklist

Authentication and session:
- [ ] Google sign-in works end-to-end.
- [ ] Authenticated routes are protected.

Schema and integrity:
- [ ] `purchases.item_id` is non-null and FK-restricted.
- [ ] `legacy_name` is optional.
- [ ] Required indexes exist in schema.

Purchase workflow:
- [ ] New purchase supports existing item selection.
- [ ] On Add Purchase at 320, 375, 390, 414 and 430 CSS px, compare both inputs' `getBoundingClientRect()` edges to the form's inner edges (excluding padding, 1 px tolerance). Date must sit below Price and fit its own field wrapper. At 1280 px verify the inputs share one row without overlap. Repeat in WebKit and tap Date on iPhone to confirm the native picker opens.
- [ ] New purchase auto-creates item when no item selected.
- [ ] Edit purchase supports relink/create item and legacy name edits.
- [ ] New purchase with Add to My Bar creates exactly the chosen number of sealed bottles, once, even after a retried submit.

My Bar:
- [ ] Filters, search and grouping match section 12; changing a bottle's state keeps it visible and Undo restores the previous state and dates.
- [ ] Add Bottle supports several identical bottles, new Items, purchase links within the purchase quantity and gift/initial sources.
- [ ] Deleting a linked purchase keeps its bottles unlinked; deleting an Item with bottles is refused.

Search:
- [ ] Purchases search covers item/store/category/notes/legacy name.
- [ ] Store and item detail searches are correctly scoped.

UI consistency:
- [ ] Count badges are inline and circular by default.
- [ ] Purchase cards follow context-aware layout behavior.
- [ ] Migrated screens share UI primitives and show delete failures beside the form actions.
- [ ] Selector placeholders match implemented copy (`Search or add store...`, `Search or create item...`).

Navigation and routing:
- [ ] `lib/routes.ts` remains the primary source of truth for route strings and builders.
- [ ] Home order is Wishlist -> Recent Shopping; the five bottom tabs are Home, My Bar, Purchases, Scout, Catalog.
- [ ] Header Add actions match the page and defer nearby-store prefill to the purchase form.

Wishlist:
- [ ] Toggle the Wishlist and multiple rows independently, including one with no notes. Add a name with and without notes; inline edit and confirmed deletion still work.
- [ ] Only the first note line is previewed. Store links open without toggling the row; expanded notes preserve line breaks and complete destinations.
- [ ] `Record purchase` opens prefilled purchase creation, not dashboard search.

Scout:
- [ ] The Scout tab restores the previous query and available results without a retailer request. Wishlist `Find prices`, Item detail and purchase edit links retain explicit search intent and an origin-labelled return action.
- [ ] Opening a `/scout?q=` URL does not contact retailers until a search is explicitly started.
- [ ] Ordinary purchase search remains local and independent from Scout.

Deletion safeguards:
- [ ] Store/item deletion blocked with clear count-based messaging when referenced.

Metadata and titles:
- [ ] Route titles map correctly to page intent.
- [ ] Root title template applies on all routes.

## 17. ChatGPT purchase import (Issue #12)

ChatGPT handles extraction, enrichment and review through the Boozer MCP app and private `boozer_import` schema. Persistent drafts, explicit revision/hash approval, atomic commit, exact replay receipts, confirmed aliases and optional wishlist removal are supported. See [MCP deployment](BOOZER_MCP.md) and [plugin release channels](BOOZER_PLUGIN_RELEASE.md) for the current transport and contract. Ordinary use is Production-only; synthetic tests stay in DEV.

---

If implementation changes again, update this spec in the same PR to keep docs and behavior synchronized.


### Maximum Enrichment (PR #13)

Items have optional manufacturer_url and diffords_url for direct official product and Difford's Guide product cards. Purchases.product_url is the direct exact product/volume page of the actual seller only; other retailers may be research evidence, never saved as links. Item forms edit/open the two optional links. Imports search all missing fields and propose fill-only enrichment of existing Items in the same approved draft, or standalone enrichment of existing Items and purchases without creating duplicate purchases. Existing non-null URLs are never automatically overwritten. See CHATGPT_IMPORT.md.


### Import Preview & Store Enrichment (Boozer Protocol 0.2.1)

Contract v3 adds canonical inline new-object flags, grouped unique-object summary and fill-only coordinate enrichment for new and existing physical Stores. Reuse existing geo_lat/geo_lng columns. Coordinates must be verified for the actual branch, displayed with a map link and included in the exact approved draft. No overwrites of existing full/partial pairs. No changes to the PWA UI or table schema.


### Boozer Protocol 0.3.0 — Analytics & Management

Complete historical purchase analytics via scoped typed queries and paginated detail, no approval for reads. Explicit corrections to item/store/purchase and wishlist create/edit/remove use changes-only drafts and exact before/after confirmation; atomic, idempotent and owner-bound. No merge, item/store/purchase deletion or automatic bulk enrichment. No changes to PWA or table schema.
