# Boozer ChatGPT import

> **Current transport (2026-12-10):** ordinary conversations use the dedicated Boozer (Production) app; explicitly requested synthetic DEV workflows use Boozer DEV. Both use Neon through the Vercel MCP gateway. The Supabase instructions and release notes below are historical evidence, not current deployment or recovery instructions. See [plugin release channels](BOOZER_PLUGIN_RELEASE.md), [MCP deployment](BOOZER_MCP.md), and [Neon recovery](NEON_BACKUP_RUNBOOK.md).

Originally implemented in Issue #12 / PR #13 using a Supabase connector; Boozer PWA remains the system of record. Item forms expose the new links.

## Production release — 2026-12-03

Both reviewed migration files were applied to `boozer` (project ref `buvcwmdnvolbfvaypqti`). Supabase recorded `chatgpt_import` as 20261203074341 and `maximum_enrichment` as 20261203074350; the DEV history retains the original repository migration filenames. Do not replay already applied migrations merely because recorded versions differ between projects. Production single-owner binding was verified against the sole Auth-linked profile and all existing domain ownership. Original 421 purchases, 269 Items, 65 Stores and 7 wishlist entries, EUR 7169.04 total, are unchanged; original five-table data SHA-256 before/after migrations is `a5c8aa1f0e95522d4fbc526146597a6b4e2b01afb4bc410fea4c2d2c0317438c` (excludes the two newly added nullable Item columns). No DEV data, drafts, aliases or approval transferred. Owner-approved Production release only; no purchases imported as part of release. Boozer Protocol 0.2.0 source is Production-only. DEV remains for separately authorized maintenance and tests.

## Historical Supabase deployment

The original release used Supabase Auth and SQL migrations. Its deployment
instructions, SQL setup and tests have been removed from the working tree after
the Neon cutover; the dated release facts below remain historical. Use the
current [MCP deployment](BOOZER_MCP.md) and [Neon recovery](NEON_BACKUP_RUNBOOK.md)
documentation for active procedures.

## Contract

Canonical shared skill: [Boozer Protocol](../plugins/boozer-protocol/skills/boozer-protocol/SKILL.md). It documents the current MCP contract. Build separate App-backed channel update archives with the existing private App manifests as described in [plugin release channels](BOOZER_PLUGIN_RELEASE.md). Direct SQL is not a conversational fallback.

### My Bar

Issue #90 adds the physical bottle inventory (`bar_bottles`, migration
`20261231_my_bar.sql`) to ChatGPT. [Boozer DEV plugin 1.1.11](BOOZER_PLUGIN_RELEASE.md)
uses protocol `0.6.1` with MCP `0.5.0` and twelve tools as of 2027-01-02.
See [conversational UAT](AI_REGRESSION_SUITE.md#my-bar-cases-90) for
observed model variability. Production has not been upgraded.

- **Read:** `get_bar_inventory({query?, item_ids?, status?, limit?, offset?})`
  is read-only and needs no approval. `query` is a case-insensitive literal
  substring of the Item name or category; `status` defaults to active (sealed,
  open or low) and also accepts each state, `out_of_stock` and `all`. Items
  carry status counts and up to 50 bottles with their purchase date, store and
  canonical `purchase_url`. With `query` or `item_ids`, `untracked_items` lists
  matching catalog Items that have never had a bottle: their availability is
  unknown, never "absent". `get_management_record` also reads `kind: bottle`.
- **Import preview v6:** each new purchase line accepts optional
  `bar_quantity` (0 to the line quantity, default 0). The protocol proposes the
  full quantity, as the PWA does, reduced for bottles bought as gifts for
  others. Show the allocation in each purchase row and `bar_bottle_count`
  in the summary on every revision. The approved
  commit creates that many sealed `purchase` bottles in the same transaction
  and the receipt adds `bar_bottles` and `bar_bottle_count`. Open drafts
  prepared for v5 must be revised; committed receipts replay unchanged.
- **Management preview v5:** a draft takes 1–100 changes, at most 20 of them
  non-bottle operations. `add_bottles` adds 1–50 identical bottles (existing
  Item, or a new Item created once per batch) with a source and optional
  state, volume, purchase link, opening date and notes. `update_bottle`
  changes state, dates, removal reason, notes, volume, source, purchase link or
  Item of one bottle. The server fills dates from the state change (opening a
  sealed bottle: today, reopening keeps a known opening date or leaves it
  unknown; Finish: today; Sealed clears them) unless the user states a
  date. Gifts never link a purchase; links stay within the purchase quantity,
  including bottles planned in the same draft. There is no bottle delete:
  offer to mark the bottle Removed instead and wait for a request. Preserve
  a supplied reason verbatim. Saving a draft is a write, so respect a refusal
  without preparing, applying or automatically discarding a proposal.
  `update_purchase` cannot change the Item of, or drop the quantity below, a
  purchase's linked bottles.
- **Unchanged:** context and analytics stay contract v4, so read tools and
  purchase cards are unaffected. Earlier protocols keep working but cannot see
  My Bar.

### Wishlist notes (protocol 0.4.9)

Both channels use plugin `1.1.5` as of 2026-12-22. New or explicitly revised
notes lead with the ordinary single-unit offer when known. Conditions and
alternatives follow below. Simple reminders need no offer. This is a
[formatting convention](../plugins/boozer-protocol/skills/boozer-protocol/SKILL.md#wishlist-notes-formatting),
not a change to the draft contract or existing records.

### Import completeness (import preview v5, protocol 0.4.8)

Migration `20261218_import_completeness.sql` was applied to DEV and Production
on 2026-12-18.
Import drafts check the effective manufacturer URL, Difford URL, retailer
product URL and store coordinates for every line, including existing catalog records and same-draft
enrichments. `preview.completeness` reports each field as `complete`,
`unresolved` or `unavailable`, with the effective value and reason. To
acknowledge genuinely unavailable data, supply `metadata_unavailable` entries
with a 1-based `line`, `field` (`manufacturer_url`, `diffords_url`,
`product_url` or `store_coordinates`) and a meaningful `reason` describing the investigation
or limitation (20–1000 characters after trimming). Reasons apply only to
missing fields. A partially populated
existing coordinate pair cannot be filled through import; acknowledge it or
separately request management correction.

Unresolved findings block commit; the payload and full preview remain covered
by the existing revision and approval hash and are revalidated at commit.
Existing import drafts must be revised; committed receipt replay is unchanged.
Context, analytics and management remain contract v4. URLs remain nullable
database fields. Retailer URL research is required, with an explicit reason
when unavailable or not applicable. The protocol asks for one final approval,
including any explicitly selected wishlist removals.

At the 2026-12-18 release, the DEV plugin page displayed version `1.1.4`. A fresh chat
reported reading protocol `0.4.8` and an authenticated read-only DEV query
returned analytics contract v4. The owner reported successful conversational
DEV acceptance of completeness blocking, revision, approval and commit; the
synthetic fixture was subsequently cleaned up. See
[plugin release channels](BOOZER_PLUGIN_RELEASE.md) for verification details.
For that Production release, the owner confirmed that plugin `1.1.2`
was installed, tools were refreshed, and independent
read-only acceptance passed with protocol `0.4.8`. No Production purchases or
catalog records were changed for release testing.

The current transport is the fixed Boozer MCP gateway, not a SQL connector.
Environment, owner, client and available tools are bound and validated by the
server. Reads are owner-scoped; writes use reviewed, revision-bound previews
and atomic commits with replay receipts. The skill documents the current tool
contract and operating limits. A hash identifies the reviewed revision; it is
not cryptographic proof of user approval.

## Tests / UAT

The former Supabase test SQL and direct-connector UAT instructions have been
retired. Current SQL regression fixtures live under `neon/tests/`; DEV protocol
testing and release status are tracked in [plugin release channels](BOOZER_PLUGIN_RELEASE.md).

## Historical Supabase backups

The Supabase-specific backup scripts and CI rehearsal were retired after the
Neon cutover. Current recovery status and limitations are documented in
[NEON_BACKUP_RUNBOOK.md](NEON_BACKUP_RUNBOOK.md). Production and DEV data remain
isolated; never copy DEV data into PROD.

## Maximum Enrichment (contract version 2)

Migration 20261202204751_maximum_enrichment.sql adds nullable Item manufacturer_url and diffords_url. get_import_context exposes these fields and history.product_url. For new Items, supply optional manufacturer_url and diffords_url on the purchase line; identical new Items must use consistent metadata across lines. For existing Items use top-level item_enrichments: [{item_id,manufacturer_url?,diffords_url?}]. For missing purchase links use purchase_enrichments: [{purchase_id,product_url}]. An enrichment-only draft uses lines: [] and one or both enrichment arrays, with no receipt/wishlist fields. All links are fill-only; ownership, stale preview and exact approval are checked; existing non-null URLs require separately authorized manual correction. commit_import returns enriched_items/enriched_purchases and normal purchase counts. SQL validates URL syntax and Difford product-card domain/path; actual merchant/manufacturer identity is verified by the protocol and owner, not inferred from arbitrary URLs in SQL (stores have no verified domain field). Old open drafts need revision before approval; committed receipts remain replayable. Original receipt and existing domain records are preserved. Other retailers are research evidence, never product_url or Item link values. No autonomous backfill without owner approval.


## Import Preview & Store Enrichment (contract version 3, release 0.2.1)

Migration `20261203082724_store_enrichment_preview.sql` updates functions only. The existing public.stores geo_lat/geo_lng columns are used; no table changes. New store lines accept paired numeric geo_lat/geo_lng with store_name. Repeated new store lines require consistent names and coordinates. Existing store coordinates may be filled through top-level store_enrichments [{store_id,geo_lat,geo_lng,provenance?}] only when both columns are NULL; existing store_id lines cannot set coordinates. No overwrite of full or partial pairs, no foreign IDs, no duplicate enrichment entries, bounds/type checks. Store-only enrichment is supported. Server preview contract_version 3 adds per-line new_item/new_store/new_category flags and catalog_changes counts of distinct objects. Commit revalidates the preview under locks and includes enriched_stores and catalog_changes in its receipt. Old open previews must be revised and approved again; existing committed receipt replay is preserved. Protocol renders inline NEW, explicit additions and grouped nonzero localized counts; verifies actual branch and coordinate evidence. All writes remain in one approved transaction. CI and DEV regression include coordinate cases and recovery. Production release and plugin publication require separate approval.

Production migration applied with explicit owner authorization on 2026-12-03; Supabase recorded version `20261203083540` (DEV/repository version `20261203082724`). The ordered-data SHA-256 of all eight application tables before and after the migration is `ca69a2a2d29731f915b12f01b13d1faf9662901e64adf46b60658c2cdd548afe`. Production contains 421 purchases, 269 Items, 65 Stores, 7 wishes and zero drafts at migration verification. No purchases or enrichment performed by release. The old DEV duplicate-receipt test draft was discarded on owner request using discard_import; committed history remains intact.


## Analytics & Management (contract version 4, proposed Protocol 0.3.0)

Full-history read-only query via query_purchases: typed filter JSON, up to 4 allowed group dimensions, totals calculated over all matching rows, stable paged details/groups (100 rows/page), snapshot fingerprint detects changes between pages. No arbitrary SQL. Spend is sum(quantity*unit_price_eur), known-volume normalization excludes unknown volumes. Use current catalog labels. Exact owned record lookup via get_management_record.

Management mode reuses existing drafts: payload changes array (1..20 explicitly identified operations), no import lines or receipt/wishlist fields. Supported update_item, update_store, update_purchase, add_wish, update_wish, remove_wish. Field allowlists, typed checks, duplicate prevention, owner-scoped references, complete before/after snapshots with linked purchase counts and proposed totals, atomic revalidation under commit locks. No merge or domain deletes other than explicitly chosen wishlist entries, no bulk arbitrary SQL, no photo/owner/timestamp updates. Existing approved import/enrichment semantics remain fill-only. Explicit management corrections can overwrite previously populated values (including full coordinate pair) only after review. Historical committed receipts are preserved. No new table schema. Migrations `20261203090730_analytics_management.sql` and `20261203090807_inline_management_writer.sql` must be applied in order. Second migration places writer directly inside commit_import so there is no separate callable writer. All old open previews need revision to v4; prior committed receipts replay unchanged. See skill for exact payload/filter contract. Production release and plugin publication are separately authorized.
