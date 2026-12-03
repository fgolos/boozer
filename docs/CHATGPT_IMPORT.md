# Boozer ChatGPT import

> **Current transport (2026-12-03):** ordinary conversations use the dedicated Boozer Production MCP app; explicitly requested synthetic DEV workflows use Boozer DEV MCP. The former direct-SQL connector workflow below is historical implementation/release evidence, not an authorized conversational transport. The private SQL contract remains behind the fixed MCP gateway. See [plugin release channels](BOOZER_PLUGIN_RELEASE.md) and [MCP deployment](BOOZER_MCP.md).

Implemented in Issue #12 / PR #13. ChatGPT is the multimodal UI/AI; existing Supabase connector calls PostgreSQL; Boozer PWA remains the system of record. No Azure service or separate MCP server. Item forms expose the new links.

## Production release — 2026-12-03

Both reviewed migration files were applied to `boozer` (project ref `buvcwmdnvolbfvaypqti`). Supabase recorded `chatgpt_import` as 20261203074341 and `maximum_enrichment` as 20261203074350; the DEV history retains the original repository migration filenames. Do not replay already applied migrations merely because recorded versions differ between projects. Production single-owner binding was verified against the sole Auth-linked profile and all existing domain ownership. Original 421 purchases, 269 Items, 65 Stores and 7 wishlist entries, EUR 7169.04 total, are unchanged; original five-table data SHA-256 before/after migrations is `a5c8aa1f0e95522d4fbc526146597a6b4e2b01afb4bc410fea4c2d2c0317438c` (excludes the two newly added nullable Item columns). No DEV data, drafts, aliases or approval transferred. Owner-approved Production release only; no purchases imported as part of release. Boozer Protocol 0.2.0 source is Production-only. DEV remains for separately authorized maintenance and tests.

## Deploy safely

Apply `supabase/migrations/20261202191424_chatgpt_import.sql` once to the intended project. DEV application was recorded by Supabase as version 20261202191424. The baseline DEV schema already exists (older baseline migration history was empty; do not blindly replay old migrations). The migration creates a private schema only. No public domain data/schema change. Explicitly verify the intended project and single actual profile against auth.users and existing domain ownership before binding. For DEV only, using the admin connector:

```sql
insert into boozer_import.owner_binding(singleton,owner_id,environment)
select true,p.id,'dev' from public.profiles p join auth.users u on u.id=p.id
where (select count(*) from public.profiles)=1
and not exists (select 1 from public.purchases x where x.user_id<>p.id)
and not exists (select 1 from public.items x where x.user_id<>p.id)
and not exists (select 1 from public.stores x where x.user_id<>p.id)
and not exists (select 1 from public.wishlist_entries x where x.user_id<>p.id)
returning environment;
```
Require exactly one returned binding; if already bound verify, do not overwrite. DEV ref frkiqzufgtcmruycajkp. Production deployment, owner binding ('prod') and production plugin switch were explicitly authorized for PR #13. For any future release obtain explicit authorization and verify the actual target separately. Never transfer DEV binding or test data to production. Use a separately verified production profile and actual project.

## Contract

Canonical shared skill: [Boozer Protocol](../plugins/boozer-protocol/skills/boozer-protocol/SKILL.md). It documents the current MCP contract. Build separate App-backed channel update archives with the existing private App manifests as described in [plugin release channels](BOOZER_PLUGIN_RELEASE.md). Direct SQL is not a conversational fallback.

All functions SECURITY INVOKER, fixed pg_catalog search_path, private schema privileges revoked from public/anon/authenticated/service_role; import requires postgres. All three tables have RLS enabled with deliberately no end-user policies. The connector itself retains full administrative SQL capabilities. The protocol cannot technically constrain it. Bound owner rejects unexpected multiple profiles. Read context is owner-scoped; commit checks references, matches and wishlist again under write-conflicting locks, validates draft revision/hash, and uses one transaction with a stored receipt for exact idempotent retry. Confirming in chat is procedural; a hash is not a cryptographic proof of a user's approval. Draft expiry is 30 days, extended on revisions; expired drafts cannot be used and can be discarded. Receipt keys prevent duplicate documents; same-day store/item candidates require explicit review for genuinely separate purchases. No automatic deletion or cleanup of original attachments in ChatGPT; Boozer never stores those originals. Purchase totals exclude explicitly noted separate adjustments.

## Tests / UAT

DEV-only `supabase/tests/chatgpt_import.sql` uses rollback-only synthetic fixtures, including an actual foreign-owner fixture from an unused DEV auth identity. A successful DO completion means all assertions passed. Requires single bound profile plus second DEV auth identity. Includes a transient trigger injecting a failure on the second purchase, then verifies complete rollback. Run only on an isolated DEV, not production or concurrently with other tests. Verify counts after execution and inspect Supabase security advisors. Existing private-schema RLS-without-policy INFO is intentional; other public/auth warnings are pre-existing, not changed by this migration.

Owner-facing UAT: in normal ChatGPT select private Boozer Protocol with Supabase connected; upload Baltic XL receipt (5 prices 31.99,29.99,21.99,15.99,14.49; EUR 114.45) and inspect/revise proposal. Confirm missing Chinola volume and category choices; wishlist removals opt-in. Save, resume, approve exact revision once in DEV; verify records and idempotent retry. Original receipt not stored in repo/database. Check DEV PWA if configured. No production data changes until explicit approval.

## Backups

New backup archives use one custom-format snapshot of both schemas, verified by a full archive read and SHA-256 manifest. The supported restore is transactional data recovery into a matching pre-provisioned schema; it preserves Auth, platform objects, RLS and grants. See SUPABASE_BACKUP_RUNBOOK.md. The disposable CI restore rehearsal and hosted DEV-to-DEV recovery passed; the owner supplied verified fresh pre-release PROD backup logs on 2026-12-03. After schema releases create a new matching-schema backup. Full project recovery also requires Auth, storage and platform recovery. Never copy DEV data into PROD.

## Maximum Enrichment (contract version 2)

Migration 20261202204751_maximum_enrichment.sql adds nullable Item manufacturer_url and diffords_url. get_import_context exposes these fields and history.product_url. For new Items, supply optional manufacturer_url and diffords_url on the purchase line; identical new Items must use consistent metadata across lines. For existing Items use top-level item_enrichments: [{item_id,manufacturer_url?,diffords_url?}]. For missing purchase links use purchase_enrichments: [{purchase_id,product_url}]. An enrichment-only draft uses lines: [] and one or both enrichment arrays, with no receipt/wishlist fields. All links are fill-only; ownership, stale preview and exact approval are checked; existing non-null URLs require separately authorized manual correction. commit_import returns enriched_items/enriched_purchases and normal purchase counts. SQL validates URL syntax and Difford product-card domain/path; actual merchant/manufacturer identity is verified by the protocol and owner, not inferred from arbitrary URLs in SQL (stores have no verified domain field). Old open drafts need revision before approval; committed receipts remain replayable. Original receipt and existing domain records are preserved. Other retailers are research evidence, never product_url or Item link values. No autonomous backfill without owner approval.


## Import Preview & Store Enrichment (contract version 3, release 0.2.1)

Migration `20261203082724_store_enrichment_preview.sql` updates functions only. The existing public.stores geo_lat/geo_lng columns are used; no table changes. New store lines accept paired numeric geo_lat/geo_lng with store_name. Repeated new store lines require consistent names and coordinates. Existing store coordinates may be filled through top-level store_enrichments [{store_id,geo_lat,geo_lng,provenance?}] only when both columns are NULL; existing store_id lines cannot set coordinates. No overwrite of full or partial pairs, no foreign IDs, no duplicate enrichment entries, bounds/type checks. Store-only enrichment is supported. Server preview contract_version 3 adds per-line new_item/new_store/new_category flags and catalog_changes counts of distinct objects. Commit revalidates the preview under locks and includes enriched_stores and catalog_changes in its receipt. Old open previews must be revised and approved again; existing committed receipt replay is preserved. Protocol renders inline NEW, explicit additions and grouped nonzero localized counts; verifies actual branch and coordinate evidence. All writes remain in one approved transaction. CI and DEV regression include coordinate cases and recovery. Production release and plugin publication require separate approval.

Production migration applied with explicit owner authorization on 2026-12-03; Supabase recorded version `20261203083540` (DEV/repository version `20261203082724`). The ordered-data SHA-256 of all eight application tables before and after the migration is `ca69a2a2d29731f915b12f01b13d1faf9662901e64adf46b60658c2cdd548afe`. Production contains 421 purchases, 269 Items, 65 Stores, 7 wishes and zero drafts at migration verification. No purchases or enrichment performed by release. The old DEV duplicate-receipt test draft was discarded on owner request using discard_import; committed history remains intact.


## Analytics & Management (contract version 4, proposed Protocol 0.3.0)

Full-history read-only query via query_purchases: typed filter JSON, up to 4 allowed group dimensions, totals calculated over all matching rows, stable paged details/groups (100 rows/page), snapshot fingerprint detects changes between pages. No arbitrary SQL. Spend is sum(quantity*unit_price_eur), known-volume normalization excludes unknown volumes. Use current catalog labels. Exact owned record lookup via get_management_record.

Management mode reuses existing drafts: payload changes array (1..20 explicitly identified operations), no import lines or receipt/wishlist fields. Supported update_item, update_store, update_purchase, add_wish, update_wish, remove_wish. Field allowlists, typed checks, duplicate prevention, owner-scoped references, complete before/after snapshots with linked purchase counts and proposed totals, atomic revalidation under commit locks. No merge or domain deletes other than explicitly chosen wishlist entries, no bulk arbitrary SQL, no photo/owner/timestamp updates. Existing approved import/enrichment semantics remain fill-only. Explicit management corrections can overwrite previously populated values (including full coordinate pair) only after review. Historical committed receipts are preserved. No new table schema. Migrations `20261203090730_analytics_management.sql` and `20261203090807_inline_management_writer.sql` must be applied in order. Second migration places writer directly inside commit_import so there is no separate callable writer. All old open previews need revision to v4; prior committed receipts replay unchanged. See skill for exact payload/filter contract. Production release and plugin publication are separately authorized.
