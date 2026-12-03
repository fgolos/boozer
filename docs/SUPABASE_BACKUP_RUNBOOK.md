# Boozer Backup & Restore

## Scope and requirements

PostgreSQL client tools (pg_dump, pg_restore, psql), PowerShell, and the existing local .backup-config.ps1 (npm run db:init). Use the Supabase session pooler and SSL. Keep backups private, outside Git. Only the Boozer application schemas public and boozer_import are backed up; Supabase Auth, storage objects, platform settings and roles are outside this logical backup. Retain the matching Git revision/migrations and use Supabase platform backups for whole-project recovery.

## Backup

`npm run db:backup` creates a unique backup directory, with public.full.dump (one consistent snapshot), optional public.schema.sql and public.data.sql extracted from that same archive, and a version-2 meta.json with verified source identity, schema coverage and SHA-256 digests. The manifest is written only after all archive blocks can be read. An incomplete directory is not a usable backup. No database writes occur.

## Restore rehearsal and actual recovery

The restore is intentionally a **data restore into a pre-provisioned matching schema**, not a platform/schema reset. Provision the target schema/RLS/import migrations using the exact matching release first, and create the intended target Auth account through Supabase. For an existing target verify its schema matches the source release; never drop public CASCADE. Both schema versions (with or without private tables) require matching target schema. Existing legacy archives remain available for manual recovery; they lack the verified v2 manifest and are not accepted by the automated restore.

Use explicit target connection and environment. The configured DEV target is the usual destination. For a PROD-to-DEV rehearsal:

```powershell
npm run db:restore -- -BackupPath .\backups\prod-... -TargetEnvironment dev -RemapFromAuthUserId <PROD-UUID> -RemapToAuthUserId <DEV-UUID> -DryRun
npm run db:restore -- -BackupPath .\backups\prod-... -TargetEnvironment dev -RemapFromAuthUserId <PROD-UUID> -RemapToAuthUserId <DEV-UUID> -Force
```

For same-environment recovery omit -RemapFromAuthUserId and provide the verified target Auth UUID. Production recovery additionally requires -AllowProductionRestore and an explicit production connection, never just -Force. DEV-to-PROD is rejected. DryRun verifies archive and target read-only; it does not prove COPY/restore will succeed. Only the actual disposable restore test does.

Before any actual replacement, restore creates a new verified safety backup of the target. It locks and truncates only the known application tables, restores data in FK dependency order and validates ownership, source/target binding and the Auth FK within a single transaction. No schema reset, no CASCADE, no auth user stubs. Same-environment recovery preserves owner IDs and draft state. PROD-to-DEV remaps the single owner across all application tables; preserves committed receipt history and aliases, closes open drafts to prevent reuse of PROD approvals. Committed receipts retain historical environment as provenance. No source auth credentials transferred. Non-null URL metadata is included with Items. Failed restore rolls back all database changes. Private schema access remains restricted.

Check counts and IDs, price totals, Item links, aliases, committed receipt keys, open drafts (same-env), and RLS/grants; run DEV import regression after restore. A test with local disposable PostgreSQL validates the data pipeline, not the hosted Supabase platform; perform a hosted disposable rehearsal before live release. Keep the target safety backup until verified. Production deployment is separately authorized.


Automated rehearsal: GitHub Actions `Boozer regression` provisions disposable PostgreSQL databases with synthetic Auth identities, exercises the archive/recovery pipeline and both SQL regression suites, and runs frontend checks separately. It never uses hosted Supabase credentials. See the run for the exact commit before release.
