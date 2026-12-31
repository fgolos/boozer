# Neon backup and recovery

The Production PWA now uses Neon. The full-database dump includes `neon_auth`;
new backups also capture selected non-secret Neon Auth settings. Google OAuth
secrets, Vercel settings and database roles are not captured. The dump may
contain credentials and tokens. Archive data restoration and PROD-to-DEV
refresh were tested on a disposable DEV child. Managed Auth ownership was
preserved and the owner signed in with Google after restoration and a subsequent
refresh, using Neon's shared provider. Schema changes and project-loss recovery
are not automated.
The replacement Neon MCP connection works for Production reads, and its full
Production ChatGPT protocol is published at version 1.1.0. DEV reports version
1.1.0, with a skill hash matching the local package; DEV draft, revision,
commit, replay and discard have been exercised through ChatGPT. The old
Supabase scripts, one-off migration wrappers and encrypted backup workflow
are retired. Local rollback archives remain untouched.

## Two entry points

- [backup.ps1](../scripts/backup.ps1): local, unencrypted full-database archive.
- [restore.ps1](../scripts/restore.ps1): same-environment archive data restore,
  PROD-to-DEV data refresh, Neon history/snapshot recovery, or an isolated
  diagnostic restore.

[backup-common.ps1](../scripts/backup-common.ps1) and
[recovery-data.ps1](../scripts/recovery-data.ps1) are internal helpers, not
commands to run. One-off migration wrappers and encryption tooling were
removed on 2026-12-10. Their SQL regression fixtures remain under
[neon/tests/helpers](../neon/tests/helpers); tests of retired wrappers and
encryption were removed. Existing archives are not deleted or converted.

The npm commands below use Windows PowerShell. On other platforms, run the
same scripts directly with `pwsh -NoProfile -File`.

## Neon-native restore

This replaces the selected environment's entire database state, including
`neon_auth`, drafts, sessions and MCP bindings. It is not a PROD-to-DEV refresh.
Stop using the target while it is being restored. Production requires the
owner's explicit approval before running the command.
Neon-native recovery also rewinds revision counters. Close all open app tabs
before restoring and reopen them afterwards; unlike archive recovery, native
restore cannot guarantee automatic detection by clients left open.

```powershell
npm run db:restore -- -Environment dev -Timestamp '2026-12-10T17:05:30Z' -ConfirmRestore
# Production, only after owner approval:
npm run db:restore -- -Environment prod -SnapshotId '<snapshot-id>' -ConfirmRestore -ConfirmProduction
```

Choose an actual recovery point; the timestamp above is only an example.
The script refreshes Neon CLI credentials, checks the target, sends one
restore request, and waits for the returned operations. It never retries a
restore automatically. If it fails after submission, inspect Neon Console
before retrying.

History restore preserves the previous state as `<branch>-before-restore-<time>`.
Child branches may be reparented to that preserved branch. Snapshot restore
uses Neon's finalization, which preserves the old branch automatically and
may change branch IDs. Recheck branch names, connection/Auth/Data API URLs and
the branch ID mapping in `backup.ps1` before taking further backups. The backup
identity check rejects a stale mapping rather than backing up the wrong branch.
Snapshot recovery only accepts a snapshot from the target branch, never from
the other environment. Old snapshots whose source branch no longer matches
must be reviewed in the Console rather than bypassing the guard.

On 2026-12-10 a temporary DEV child was restored after deleting 425 purchases;
425 purchases and one Auth user were present afterward. The temporary branches
were deleted.

Later that day, a separate DEV child was given a synthetic `old` value, changed
to `new`, and restored to the intervening timestamp. `restore.ps1` completed,
the value returned to `old`, and 425 purchases and one Auth user remained.
The owner signed in with Google before and after the restore; a new Auth
session after the restore was also verified. This rehearsal redirected the
script's branch lookup to the disposable child, and used Neon's shared Google
provider for that child, not the live DEV or Production OAuth configuration.
Snapshot restore and the live environments' Google configuration were not
rehearsed. Temporary branches and the test app were removed afterward.

After any recovery, verify Google login, PWA reads/writes and the intended MCP
channel before resuming normal use. Neon recovery does not back up Vercel or
Google Cloud configuration.

The current history window is six hours. Snapshots retain an older point
inside Neon, not an independent copy if the project is lost. Free allows one
manual snapshot; snapshot storage is billed separately.

### Create a manual snapshot

In Neon Console select Boozer, then `main`, then **Backup & restore**.
Enable **Enhanced view** if needed, click **Create snapshot**, and check that
the resulting Manual snapshot belongs to `main` with the expected timestamp.
Do not click Restore. If the manual limit is already used, inspect the existing
snapshot before deleting it. A manual `main` snapshot was verified on
2026-12-10, created at 17:11 UTC from 17:10:55 UTC. It consumes the Free
plan's manual snapshot slot.

## Manual full-database backup and restore

Fill in the direct, unpooled Neon host and password once for each environment
in `.env.local`, using the `BOOZER_NEON_{PROD,DEV}_PGHOST` and
`BOOZER_NEON_{PROD,DEV}_PGPASSWORD` variables shown in `.env.local.example`.
Use no `NEXT_PUBLIC_` prefix. Do not send values in chat. The backup is local
and unencrypted; `.env.local` and `backups` are ignored by Git. The npm
command loads only the selected environment's backup variables from
`.env.local`; process variables take precedence. Sign in to the Neon CLI before
running it; the backup reads the selected branch's Auth settings via Neon API.
The Production backup was run against Neon on 2026-12-10; its full archive was
read and its checksum verified. Application data was restored to a disposable
Neon branch, but managed Auth was not operational after that restore.
See Neon's [pg_dump guide](https://neon.com/docs/manage/backup-pg-dump).

On 2026-12-10, `npm run db:backup -- -SourceEnvironment dev` created
`backups\boozer-neon-dev-20261210-172859-cafec1b1`. The archive was restored
using `restore.ps1` into a new empty database on a disposable DEV child:
425 purchases, 272 items, 65 stores and one Auth user were present. This
does not establish operational Auth from an archive; the previous restore
showed that Neon Auth could not access the restored tables.

On a later disposable DEV child, `recovery-data.ps1` restored all 25 application
and Auth tables into the existing, unchanged schemas in one transaction.
This preserved Neon-managed Auth ownership. After the archive restore and a
subsequent PROD-to-DEV refresh, the owner signed in with Google to a local app
using that child and Neon's shared provider; a new Auth session, 425 purchases
and one Auth user were verified. This did not test the live environments' OAuth
clients, schema changes, service configuration outside the database, or a lost
Neon project. The temporary app and branch were removed.

```powershell
npm run db:backup -- -SourceEnvironment dev
```

For Production, use:

```powershell
npm run db:backup -- -SourceEnvironment prod -ConfirmProduction
```

The output directory contains a custom-format database dump,
`auth-config.json` with selected non-secret Auth settings, and a manifest with
their checksums. The settings include domains, provider identifiers, localhost
access and plugin configuration; they do not include Google client secrets,
database roles, Vercel configuration or every Neon service setting. Older
archives do not contain this file. Validation checks archive readability, not
that an operational recovery works.

### Restore archive data to the same environment

Stop using the target environment first. Select a backup created from that same
environment. This replaces its application and Auth table data, including
sessions, signing keys, OAuth clients, drafts and MCP bindings. It first saves
a new safety backup under `backups`, then checks that the target has not changed
since that backup before committing the replacement.

```powershell
npm run db:restore -- -Environment dev -ArchivePath 'backups\boozer-neon-dev-...' -ConfirmRestore
# Production: only after explicit owner approval.
npm run db:restore -- -Environment prod -ArchivePath 'backups\boozer-neon-prod-...' -ConfirmRestore -ConfirmProduction
```

The target must still have its working Neon-managed Auth and a matching schema.
The command refuses differing schema or table columns; it does not recreate
schema objects, grants, roles, Neon service configuration, Vercel settings or
Google credentials. Rebuilding those after project loss remains a manual,
unverified procedure. Schema comparison ignores ownership and ACLs. The
database transaction rolls back on SQL failure; if the connection drops during
commit, check the target and safety backup before retrying. Verify Google login,
PWA and MCP after restoration.

Revision counters are included in backups for safety verification, but the
source counters are not restored. The transaction advances the target
revisions past their pre-restore values, including when restored data is empty.
An overflow aborts and rolls back the recovery.

If the schema differs, keep both the selected archive and the safety backup.
The schema recorded in the archive can be extracted for inspection without
changing a database:

```powershell
pg_restore --schema-only --no-owner --no-acl --file=backup-schema.sql 'backups\boozer-neon-dev-...\database.dump'
```

Reconcile the target schema manually, then rerun the restore. Do not apply this
file blindly: the dump also contains Neon-managed Auth objects. There is not
yet a tested automatic schema or lost-project rebuild.

### Refresh DEV from PROD

Stop using DEV first:

```powershell
npm run db:restore -- -RefreshDev -ConfirmRestore
```

The command backs up PROD and DEV locally, then replaces DEV stores, items,
purchases, wishlist, aliases and My Bar bottles with the PROD backup, remapping ownership to
the existing DEV owner. DEV drafts are deleted; PROD drafts, approvals, Auth
data and MCP bindings are not imported. DEV Auth, owner and MCP binding remain
in place. PROD is read only. The command aborts if the DEV data changed after
the safety backup or the expected ownership/schema checks fail. DEV revision
counters are advanced transactionally rather than copied from PROD. On a
disposable DEV child, 425 PROD purchases were imported while the DEV owner
was retained; stale safety and schema mismatch cases were rejected. A synthetic
PostgreSQL test also checks DEV MCP binding and Auth isolation.

### My Bar table (#90)

Since migration `20261231_my_bar.sql`, archive restore and PROD-to-DEV refresh
also cover `public.bar_bottles`, with owner remapping and row-fingerprint
verification like the other application tables. Both sides must have the
migration: until Production is migrated, a refresh stops with "Backup is
missing table public.bar_bottles" before changing DEV, so migrate Production
first. An archive taken before the migration can only be restored into a
database without the migration, using the recovery scripts from before #90.
Full-database backups need no change.

### Diagnostic restore into an empty database

The following is only a diagnostic restore, not a way to recover a working
service. Restore only to a new, empty Neon database. Set the target's direct
connection in the `PG*` environment variables, then run:

```powershell
.\scripts\restore.ps1 `
  -BackupPath 'backups\boozer-neon-dev-...' `
  -TargetProjectId '<new-project-id>' `
  -TargetBranchId '<new-branch-id>' `
  -ConfirmNewTarget -AllowIncompleteAuth
```

The restore refuses the known live DEV/PROD branches and any target database
that already has user schemas or database objects. It restores database objects
and data transactionally, omitting default privileges belonging to Neon-managed
roles. Objects are owned by the restoring role. In the recovery test, `neon_auth`
could not access its restored schema or tables, so managed Auth is not recovered.
PostgreSQL roles referenced by the archive must exist. Neon Auth provisioning
and permissions, Google OAuth, MCP and Vercel configuration need a separately
verified recovery procedure. Do not route traffic to a restored branch.

For project-loss recovery, manual follow-up is currently required:

1. Provision Neon Auth using its supported setup, configure the Google client
   and callback URI in Google Cloud, and configure trusted domains.
2. Resolve the restored managed-schema permissions/schema compatibility before
   attempting sign-in. The archive import alone does not do this.
3. Sign in with Google and check the profile/owner binding, MCP binding and
   roles. Update Vercel's Auth/Data API/MCP settings if the endpoints changed.
4. Verify PWA and MCP behavior before routing traffic. This complete manual
   recovery procedure has not yet been rehearsed end to end.

## Current Production state (2026-12-10)

- The Production PWA is deployed to Vercel `boozer` at
  `https://boozer-app.vercel.app` and uses Neon Production. The current
  Production deployment is `https://boozer-fvhnl0sc8-fgolos.vercel.app`.
- Neon Production branch `br-withered-boat-bg1x1qu8` has managed Auth,
  application-owned Google OAuth, a `public`-only Data API and the reviewed
  application schema/migrations. Google sign-in and the guarded import have
  completed. The hosted PWA verified 65 stores, 272 items, 425 purchases and
  3 wishlist entries; a temporary hosted wishlist write was deleted and the
  original count was rechecked.
- The post-cutover application backup is
  `backups\post-neon-prod-cutover\neon-prod-20261209-200820-c92b548a`.
  Its custom-format archive was fully read, and its manifest SHA-256 was
  independently verified. It is unencrypted and local; keep it private.
  The pre-import target safety backup is
  `backups\pre-neon-prod-target-safety\neon-prod-20261209-195245-29be8fda`.
  The checksum-verified Supabase source archive used for the import is
  `backups\pre-neon-prod-cutover\prod-final-20261209-215244-f18719c9`.
- A newer local full-database archive is
  `backups\boozer-neon-prod-20261210-152621-ed2bf7d7`. Its archive was read
  and checksum verified; it includes `public`, `boozer_import`, `boozer_mcp`
  and `neon_auth`. On 2026-12-10 it was restored to an isolated empty Neon
  database: 425 purchases, 272 items, 65 stores and one Auth user were
  recovered. Managed Auth could not access its restored tables; login and
  full service recovery remain unverified.
- A DEV full-database archive was created and fully read at
  `backups\boozer-neon-dev-20261210-153559-9bedb1d8`; its restore has not
  been verified.
- Vercel Production has the Neon Auth/Data API settings. Legacy Supabase
  variables remain for rollback. Neon OAuth is enabled with Client ID
  Metadata Documents (CIMD) enabled and legacy Dynamic Client Registration
  disabled. The restricted `boozer_mcp_gateway` role has a Production
  connection string stored as the sensitive `NEON_MCP_DATABASE_URL` Vercel
  secret. The MCP route is redeployed and its protected-resource metadata
  returns HTTP 200; an unauthenticated request receives HTTP 401. The
  owner-created `Boozer` app (formerly `Boozer Neon PROD`) completed OAuth. Its verified client,
  owner and resource are in the enabled Production binding; the client ID,
  redirect URI and owner ID are deployed in Vercel. A read-only ChatGPT query
  reported 425 purchases and Vercel logged successful MCP requests, which pass
  the gateway authorization check. The owner reports uninstalling the old
  Supabase plugins; Boozer and Boozer DEV now use the Neon MCP endpoints.
- The cutover used the explicitly guarded one-time import wrapper
  `neon-refresh-drill.ps1` (retired on 2026-12-10) with
  `-AllowLiveProd` and a verified Production safety backup. It accepts only a
  Supabase Production source and an empty Neon Production application target;
  it created the initial profile/owner binding from the single active Neon
  Auth identity and imports data in one transaction. It does not configure
  Vercel, Auth, MCP or external services.

## Initial cutover findings (historical)

The initial read-only checks on 2026-12-09 found Neon Production Auth
unconfigured and Vercel Production still on Supabase. Those findings were
superseded by the Production setup and deployment above. Do not use this
section as the current configuration record.

An earlier DEV rehearsal imported a fresh Supabase Production application
backup into Neon DEV. Before replacement, the exact DEV application safety
archive was restored on a disposable DEV clone and all eight tables matched.
The import transaction locked the application tables, rejected any change
since the safety snapshot, remapped the owner, discarded open source drafts
and verified row fingerprints. DEV Auth and external configuration were not
replaced. The MCP binding and gateway remained disabled. Owner RLS was checked
with simulated claims. An authenticated DEV PWA session displayed the imported
data, and a synthetic wishlist entry was created, verified, deleted and
verified absent. This rehearsal is separate from the guarded Production
import described above.

The historical pre-import archive is
`backups/pre-neon-dev-refresh-safety/neon-dev-20261209-141156-0b3469f2`.
The old application-only rollback wrapper is retired. This archive is retained
as evidence, not input to the new full-database restore format. Use the current
recovery instructions above, not historical migration commands.

## What has been rehearsed (historical)

The following records describe earlier experiments, including tooling since
retired. They are not current commands or a claim of complete Auth recovery.

On 2026-12-09, a disposable branch cloned from Neon DEV was restored to an
earlier LSN using Neon instant restore. Verification confirmed that a later
test table disappeared, the Auth user and application profile remained, and
the test branch's MCP binding and gateway login stayed disabled. Both
disposable branches, including Neon's automatic pre-restore backup branch,
were deleted after verification. DEV and the empty Neon Production root were
not restored or modified by this drill.

Instant restore is limited by the branch's configured history window. It is
not a substitute for an independently retained, tested backup. Neon restores
all databases, including `neon_auth` data, on the target branch. Settings and
external integrations require separate verification. The current Free plan
has a six-hour history window. Neon also offers one manual snapshot on Free,
with separately billed snapshot storage; automated snapshot schedules require
a paid plan. The manual scripts above are the chosen local approach; the older
encrypted GitHub workflow described below was removed on 2026-12-10.

Neon's documentation warns that restoring a root branch from another branch
makes it a child branch, so it can no longer have its own snapshots or backup
schedules. Do not use that operation to move data into the Production root.
See [Neon instant restore](https://neon.com/docs/postgres/backup-restore/branch-restore)
and [backup and restore](https://neon.com/docs/guides/backup-restore).

On the same date, a separate disposable DEV clone was populated with a
synthetic store, item and purchase. A custom-format, data-only `pg_dump` of
those three tables was fully read with `pg_restore`, then restored after
removing the test rows. The restored IDs, ownership relationships and
purchase values were verified. The clone and test archive were deleted.
This limited drill does not cover the complete application database, Auth,
configuration, backup retention or a usable safety backup.

The retired `neon-backup.ps1` application-only wrapper verified the
project and branch, creates one custom-format snapshot of `public` and
`boozer_import`, checks the eight expected tables, reads the entire archive
and writes its checksum and manifest. It intentionally excludes Neon Auth,
MCP bindings, database roles and external settings; it is **not** a complete
environment backup. The archive is unencrypted and contains private
application data. Keep it outside Git. Automated retention and off-machine
storage are not configured.

The older candidate encrypted GitHub backup workflow was never active or
verified in GitHub Actions. It was removed on 2026-12-10 following the owner's
decision to use unencrypted local archives. Independent off-machine storage
and complete Auth/configuration recovery remain unverified.

An encrypted package was created from synthetic data, decrypted, extracted
and restored using the same-branch restore drill on an isolated Neon branch.
The restored fixture matched. This was not an actual GitHub Actions run, a
Google Auth recovery test or a Production restore.

No encrypted backup is created by the current scripts. Existing encrypted
archives, if retained, are not supported by the new restore entry point; keep
their keys and the historical tool version if needed. No backup archives or
keys were removed by the script cleanup.

On a disposable DEV clone, all eight tables were restored into an empty
matching database with a synthetic Auth fixture and compared against the
source, including full row fingerprints. The
retired same-branch restore drill additionally
creates a verified safety backup before replacement. A forced mid-COPY failure
rolled back target data; after a successful restore, the safety backup was
itself restored and its different purchase, wishlist and open draft verified.
The script now permits an explicitly guarded live DEV application restore;
it still rejects Production and does not restore Auth. No real Neon Auth login
was tested in these logical-restore drills.

A second disposable DEV clone was used to create and fully read a
custom-format archive of `public`, `boozer_import`, `boozer_mcp` and
`neon_auth`. The archive and clone were deleted after inspection. This
demonstrates archive readability only, not Auth restoration: the administrative
application role could read and insert into all 16 Auth tables but lacked
`TRUNCATE` privileges. Neon also rejected a schema-only clone because this
project uses the legacy `anonymous` web access role. Managed Auth recovery,
external Auth configuration and secure retention still require a supported,
end-to-end tested procedure. Auth archives may contain credentials and tokens
and must never be published or committed.

On an isolated empty branch with managed Neon Auth, a synthetic
email/password user signed in, was deleted, then had the Auth `user` and
`account` data restored from an archive. The same synthetic user signed in
again. In a separate point-in-time restore on that branch, another synthetic
user could no longer sign in after deletion but could sign in again after
the branch restore. These tests did not restore Google login, OAuth clients,
sessions, signing keys or full external configuration; they do not establish
an independently supported complete Auth recovery procedure.

The `neon-sql` CI job is configured to exercise schema, import, restore and
refresh SQL regressions against disposable PostgreSQL with a minimal local Auth fixture;
the new job has not yet run in GitHub Actions. On 2026-12-09, GitHub refused
to start the regression jobs because of an account payment or spending-limit
restriction. An equivalent Neon SQL suite passed locally on isolated
PostgreSQL 18, as did the existing Supabase recovery fixture using PowerShell
7 and PostgreSQL 18; the latter normally uses PostgreSQL 16 in CI. The Neon
SQL regressions also passed on a fresh disposable Neon branch. These checks do
not validate the complete managed Auth recovery procedure or the Neon
PowerShell backup and restore wrappers in GitHub Actions. The deferred backup
and Actions follow-up is tracked in [issue #33](https://github.com/fgolos/boozer/issues/33).

On 2026-12-09, a verified logical backup of the current Supabase Production
application schemas was imported into a new, empty database on a disposable
Neon DEV clone. The target used a synthetic Auth identity, not Neon Auth.
The source owner was remapped in one transaction, source open drafts were
discarded, and the MCP binding remained empty with the gateway login disabled.
Counts and row fingerprints excluding owner IDs matched for stores, items,
purchases, wishlist, aliases and committed drafts; the checks included
purchase amounts, IDs, links and historical receipts. Simulated owner RLS and
OAuth-claim restrictions also passed. The clone and temporary extracted SQL
were deleted; the private source backup was retained locally.

The retired migration drill repeated this
import transaction against an empty, separately provisioned disposable Neon
database with a fixed synthetic Auth identity. It rejects the live DEV and
Production branch IDs, validates the source manifest and archive checksum,
checks table columns, and requires disabled MCP and RLS. A hosted disposable
rehearsal passed against the Supabase backup; wrong branch, nonempty target,
corrupt archive, incompatible columns and an injected COPY failure were
rejected. The COPY failure rolled back the profile foreign key and all
imported rows. A separate synthetic archive confirmed that an open approval
was discarded and a committed receipt retained. SQL regression includes that
case; it does not exercise the PowerShell wrapper.

This drill is not a test of a real Neon Auth identity, hosted Data API,
existing-target replacement, safety backup recovery or Production cutover.
It deliberately cannot perform a live migration and is not an operational
restore or cutover procedure.

On 2026-12-09, a separate refresh experiment used disposable branches cloned
from DEV. A source fixture contained a Production-style binding, enabled MCP
binding and open draft; a target fixture contained different data. The
target's compute was disabled before restore. Neon preserved a safety branch,
whose old target data and Auth identity were verified. The compute remained
reported as disabled after restore. A second read-write compute could not be
added to that target while its original read-write compute existed.

The source copy was then sanitized before a second restore: the import binding
was set to DEV, the open draft discarded, the MCP binding disabled and the
gateway role set to `NOLOGIN`. A separate clone of the disabled target, then
the target itself after re-enabling its compute, confirmed the expected source
fixture, Auth identity and disabled MCP state. All experiment branches were
deleted. This does not verify managed Auth login, Data API, external
configuration, actual network rejection by the disabled compute, or the
complete PROD-to-DEV refresh procedure. In particular, a scratch branch can
contain copied Production Auth sessions, credentials and database roles; its
compute needs an independently verified access boundary before real data is
used. Creating a branch or using an unadvertised hostname is not an access
control.

In this experiment, the CLI's restore JSON `backup_branch` identified the
source rather than the separately created safety branch. The safety branch
was identified by listing branches and checking its identity and contents;
do not treat that response field alone as proof of a usable backup.

A separate, now retired data-only refresh drill
uses an application backup instead of cloning Production Auth or database
roles. On two disposable branches with synthetic owners, the target retained
its DEV Auth identity and binding, source data was remapped to that identity,
open source drafts were discarded and the MCP gateway stayed disabled.
Both matching and different source/target owner IDs passed rollback-only SQL
tests. A foreign-key failure after target replacement rolled the transaction
back, a source with a DEV binding was rejected, and the target's pre-refresh
safety backup was restored and checked. The updated drill compares all eight
target tables with the verified safety archive while holding exclusive locks;
in a hosted concurrent-write test it rejected a stale backup and preserved the
committed write. At the time of this rehearsal, Production was forbidden and live DEV required
the explicit guard and a verified DEV safety archive. The separate explicit
Production path described in the current status above was added later; this
disposable-branch rehearsal does not exercise it.

On another disposable branch with managed Neon Auth and Data API, a synthetic
email/password owner signed in and read its wishlist before and after the
data-only refresh; the second read returned the remapped source data. This
does not test Google sign-in, a real ChatGPT client or recovery of Auth.

The retired refresh drill (removed on 2026-12-10) also accepted the verified
Supabase Production application backup using `-SourceKind supabase`. On 2026-12-09, an isolated branch from the empty Neon
root was provisioned with a synthetic Auth fixture and existing DEV data,
without managed Auth or Data API. The retained Supabase backup was imported,
fingerprints matched, the synthetic DEV owner and disabled MCP state were
preserved, and the previous target state was restored from the safety backup.
The drill rejected an incorrect source manifest, corrupt archive, conflicting
source arguments and an unguarded live DEV target. An injected mid-import failure rolled
back the existing target state. A separate synthetic Neon source verified the
original default refresh path. Both temporary branches and test archives were
removed. This rehearsal does not verify Google login, hosted Data API access,
or safe shutdown and recovery of the actual DEV environment.

This approach avoids a scratch clone containing Production Auth. The safety
comparison does not cover Auth, roles, MCP binding or external configuration.
The table locks serialize application access during replacement; they do not
provide an independent shutdown of every external service. Real Google
sign-in, failure monitoring and full environment recovery remain to be
verified independently. The authenticated PWA and Data API were checked
after the import as described above. Temporary files and safety backups are
unencrypted.

## Production and DEV refresh gates

- Never restore or migrate Production without the owner's explicit approval.
- Never restore DEV into Production.
- A branch restore from Production overwrites DEV and copies Auth, drafts,
  approvals and database bindings. A data-only refresh instead preserves DEV
  Auth but still replaces application data. Stop DEV access before either
  operation; verify the DEV environment, client, resource and disabled MCP
  bindings before reopening it. Do not reuse Production approvals in DEV.
- The Production PWA and both plugin channels now use Neon; the owner reports
  uninstalling the old Supabase plugins. The full database archive restored
  application data, but its `neon_auth` objects lost managed-service access.
  Neon-native branch recovery is the operational path; synthetic Auth
  recovery was tested, but Google OAuth/account recovery from an independent
  archive is not. On 2026-12-10 the owner paused both Supabase projects;
  they can be resumed for rollback. Deleting them requires separate owner
  approval. No Supabase services were deleted.
