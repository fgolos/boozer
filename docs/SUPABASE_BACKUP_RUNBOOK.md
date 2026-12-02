# Supabase Backup & Restore Runbook

## Prerequisites

- PostgreSQL client tools (`pg_dump`, `pg_restore`, `psql`) installed and in PATH
- `.backup-config.ps1` configured (run `npm run db:init` to generate it)

---

## Setup

```powershell
npm run db:init
```

Interactive wizard that creates `.backup-config.ps1` with:
- PROD source connection details
- DEV target connection details
- Your PROD and DEV `auth.users` UUIDs (optional, needed for combined restore)

The config file is gitignored. Never commit it.

---

## Backup

```powershell
npm run db:backup
```

Creates a timestamped folder under `backups/`, e.g. `backups/prod-20260424-143000/`, containing:

| File | Contents |
|------|----------|
| `public.full.dump` | Custom-format pg_dump (used for restore) |
| `public.schema.sql` | Schema-only SQL (reference) |
| `public.data.sql` | Data-only SQL (reference) |

---

## Restore

### Simple restore (same environment)

```powershell
npm run db:restore -- -BackupPath .\backups\prod-20260424-143000\ -Force
```

Restores `public.full.dump` into the target DB with `--clean --if-exists`.

### Combined restore (PROD → DEV, multiple users)

When both `SUPABASE_SOURCE_AUTH_USER_ID` and `SUPABASE_TARGET_AUTH_USER_ID` are set in `.backup-config.ps1`, combined mode activates automatically:

```powershell
npm run db:restore -- -BackupPath .\backups\prod-20260424-143000\ -Force
```

What it does:
1. Resets the `public` schema
2. Restores schema structures, data, and constraints (excluding `profiles_id_fkey`)
3. Creates stub `auth.users` entries (`devstub+<8chars>@dev.local`) for all profiles whose UUID doesn't already exist in the target — preserving their data under original UUIDs
4. Remaps your PROD UUID → DEV UUID across all `user_id` columns so you can log in normally
5. Recreates `profiles_id_fkey` and reapplies grants

Result: you log in with your email on DEV and see all your PROD data. Other users' data is present under their original UUIDs (accessible via SQL/admin, but those accounts have no password).

### Override UUIDs at the command line

```powershell
npm run db:restore -- -BackupPath .\backups\prod-20260424-143000\ `
  -RemapFromAuthUserId <prod-uuid> `
  -RemapToAuthUserId <dev-uuid> `
  -Force
```

### Dry run (no DB writes)

```powershell
npm run db:restore -- -BackupPath .\backups\prod-20260424-143000\ -DryRun -Force
```

---

## `.backup-config.ps1` reference

```powershell
# Source (PROD)
$env:SUPABASE_SOURCE_DB_HOST     = "aws-0-eu-west-1.pooler.supabase.com"
$env:SUPABASE_SOURCE_DB_PORT     = "5432"
$env:SUPABASE_SOURCE_DB_NAME     = "postgres"
$env:SUPABASE_SOURCE_DB_USER     = "postgres.<project-ref>"
$env:SUPABASE_SOURCE_DB_PASSWORD = "<password>"
$env:SUPABASE_SOURCE_DB_SSLMODE  = "require"

# Target (DEV)
$env:SUPABASE_TARGET_DB_HOST     = "aws-1-eu-west-2.pooler.supabase.com"
$env:SUPABASE_TARGET_DB_PORT     = "5432"
$env:SUPABASE_TARGET_DB_NAME     = "postgres"
$env:SUPABASE_TARGET_DB_USER     = "postgres.<project-ref>"
$env:SUPABASE_TARGET_DB_PASSWORD = "<password>"
$env:SUPABASE_TARGET_DB_SSLMODE  = "require"

# Auth UUIDs (needed for combined restore mode)
$env:SUPABASE_SOURCE_AUTH_USER_ID = "<your-prod-auth-uuid>"
$env:SUPABASE_TARGET_AUTH_USER_ID = "<your-dev-auth-uuid>"
```

> Use the **Session Pooler** host from Supabase Dashboard → Connect. The direct `db.*.supabase.co` host is IPv6-only and won't work from most local machines.

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `pg_restore: command not found` | Install PostgreSQL client tools and ensure they're in PATH |
| Connection refused / timeout | Check you're using the Session Pooler host, not the direct host |
| `Target auth.users id % does not exist` | Log in to DEV at least once before restoring so your DEV UUID exists in `auth.users` |
| FK violation on restore | Combined mode handles `profiles_id_fkey` automatically; simple restore may fail cross-env if FK references missing `auth.users` rows |

## ChatGPT import schema (Issue #12)

Backups made after this change include both `public` and `boozer_import` (if present) in one custom-format dump. The existing filenames are unchanged. Check `pg_restore -l` for the private tables, functions, indexes, and data. A pre-import backup legitimately has no such entries.

The old public-only restore workflow is intentionally blocked if the archive or destination has the private schema: its public schema reset/remap would otherwise lose referential integrity or leave stale drafts/bindings. Do not bypass the guard by dropping the private schema. Before enabling production import, rehearse a full import-aware recovery on a disposable DEV target. Use the custom-format archive to restore both schemas together, verify the auth profile exists, preserve/remap owner IDs in public tables and all three private tables consistently, set the verified target environment binding, and reapply the private-schema grants/revokes from the import migration (the archive uses --no-privileges). Verify RLS, function search_path/security mode, exact data counts and cross-reference integrity, then run the DEV import regression test. Do not expose the private schema to Data API roles. Never restore DEV data into production as an import deployment. Keep a verified full backup before any destructive operation.

This rehearsal has not yet been run; the legacy restore guard is a safety stop, not a claim that import-aware restore is automated or validated.
