# Boozer ChatGPT import

Implemented in Issue #12. ChatGPT is the multimodal UI/AI; existing Supabase connector calls PostgreSQL; Boozer PWA remains the system of record. No frontend or Azure changes.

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
Require exactly one returned binding; if already bound verify, do not overwrite. DEV ref frkiqzufgtcmruycajkp. Production deployment, owner binding ('prod') and production plugin switch require separate explicit authorization. Never transfer DEV binding or test data to production. Use a separately verified production profile and actual project.

## Contract

Canonical plugin source and SQL signatures/examples: [Boozer Protocol](../plugins/boozer-protocol/skills/boozer-protocol/SKILL.md). Package directory `plugins/boozer-protocol` as one plugin archive; private instructions-only plugin relies on the already connected Supabase app. App dependency ID was not independently exposed by discovery; no fabricated binding, no new server. Verify it works with the installed connector in an ordinary chat. No secrets in package.

All functions SECURITY INVOKER, fixed pg_catalog search_path, private schema privileges revoked from public/anon/authenticated/service_role; import requires postgres. All three tables have RLS enabled with deliberately no end-user policies. The connector itself retains full administrative SQL capabilities. The protocol cannot technically constrain it. Bound owner rejects unexpected multiple profiles. Read context is owner-scoped; commit checks references, matches and wishlist again under write-conflicting locks, validates draft revision/hash, and uses one transaction with a stored receipt for exact idempotent retry. Confirming in chat is procedural; a hash is not a cryptographic proof of a user's approval. Draft expiry is 30 days, extended on revisions; expired drafts cannot be used and can be discarded. Receipt keys prevent duplicate documents; same-day store/item candidates require explicit review for genuinely separate purchases. No automatic deletion or cleanup of original attachments in ChatGPT; Boozer never stores those originals. Purchase totals exclude explicitly noted separate adjustments.

## Tests / UAT

DEV-only `supabase/tests/chatgpt_import.sql` uses rollback-only synthetic fixtures, including an actual foreign-owner fixture from an unused DEV auth identity. A successful DO completion means all assertions passed. Requires single bound profile plus second DEV auth identity. Includes a transient trigger injecting a failure on the second purchase, then verifies complete rollback. Run only on an isolated DEV, not production or concurrently with other tests. Verify counts after execution and inspect Supabase security advisors. Existing private-schema RLS-without-policy INFO is intentional; other public/auth warnings are pre-existing, not changed by this migration.

Owner-facing UAT: in normal ChatGPT select private Boozer Protocol with Supabase connected; upload Baltic XL receipt (5 prices 31.99,29.99,21.99,15.99,14.49; EUR 114.45) and inspect/revise proposal. Confirm missing Chinola volume and category choices; wishlist removals opt-in. Save, resume, approve exact revision once in DEV; verify records and idempotent retry. Original receipt not stored in repo/database. Check DEV PWA if configured. No production data changes until explicit approval.

## Backups

New backup archives include both public and boozer_import where present, in a single consistent custom-format dump. Legacy restore script deliberately refuses any archive/target containing boozer_import until an import-aware restore is rehearsed; see SUPABASE_BACKUP_RUNBOOK.md. A full DEV restore rehearsal (including grants, owner/environment binding and remapped IDs) is required before production rollout; do not use a public-only dump as the sole backup.


## Maximum Enrichment (contract version 2)

Migration 20261202204751_maximum_enrichment.sql adds nullable Item manufacturer_url and diffords_url. get_import_context exposes these fields and history.product_url. For new Items, supply optional manufacturer_url and diffords_url on the purchase line; identical new Items must use consistent metadata across lines. For existing Items use top-level item_enrichments: [{item_id,manufacturer_url?,diffords_url?}]. For missing purchase links use purchase_enrichments: [{purchase_id,product_url}]. An enrichment-only draft uses lines: [] and one or both enrichment arrays, with no receipt/wishlist fields. All links are fill-only; ownership, stale preview and exact approval are checked; existing non-null URLs require separately authorized manual correction. commit_import returns enriched_items/enriched_purchases and normal purchase counts. SQL validates URL syntax and Difford product-card domain/path; actual merchant/manufacturer identity is verified by the protocol and owner, not inferred from arbitrary URLs in SQL (stores have no verified domain field). Old open drafts need revision before approval; committed receipts remain replayable. Original receipt and existing domain records are preserved. Other retailers are research evidence, never product_url or Item link values. No autonomous backfill without owner approval.
