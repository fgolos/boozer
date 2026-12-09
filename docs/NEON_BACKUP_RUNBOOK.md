# Neon backup and recovery (migration in progress)

The existing Production system is still on Supabase. Continue using
[its backup runbook](SUPABASE_BACKUP_RUNBOOK.md) until Production has been
migrated, backed up and recovery-tested on Neon. This document does not yet
define a complete long-term backup or Production migration procedure.

## What has been rehearsed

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
a paid plan. Encrypted GitHub artifacts are the chosen candidate for
independent application-data retention, but key management and the workflow
are not yet configured or operational.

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

The [Neon application backup](../scripts/neon-backup.ps1) now verifies the
project and branch, creates one custom-format snapshot of `public` and
`boozer_import`, checks the eight expected tables, reads the entire archive
and writes its checksum and manifest. It intentionally excludes Neon Auth,
MCP bindings, database roles and external settings; it is **not** a complete
environment backup. The archive is unencrypted and contains private
application data. Keep it outside Git with restricted access; retention,
encryption and off-machine storage are not yet configured.

The candidate [GitHub backup workflow](../.github/workflows/neon-backup.yml)
is designed to run daily on `main` and retain encrypted artifacts for 30 days.
It is **not active or verified in GitHub Actions**. The job runs only when
`NEON_PROD_BACKUP_ENABLED` is exactly `true`; no activation is authorized
until the Neon Production cutover and its backup procedure have been approved.
For each completed run it creates an application backup, packages the archive
and manifest, encrypts them with AES-256-GCM, decrypts and compares the
package before uploading only the encrypted artifact. The archive still
excludes Auth, MCP bindings, database roles and external settings.

An encrypted package was created from synthetic data, decrypted, extracted
and restored using the same-branch restore drill on an isolated Neon branch.
The restored fixture matched. This was not an actual GitHub Actions run, a
Google Auth recovery test or a Production restore.

Before any activation:

- Review and test the workflow on a safe synthetic environment and verify
  that failure notifications reach the owner. A skipped job is not a backup.
  Scheduled GitHub workflows can be disabled after repository inactivity;
  periodically check the timestamp and downloadability of the last artifact.
- Store the unpooled Production host and password as the GitHub secrets
  `NEON_PROD_PGHOST` and `NEON_PROD_PGPASSWORD`, not in the repository.
- Generate a random 32-byte key encoded as unpadded base64url and store it as
  the GitHub secret `BOOZER_BACKUP_KEY`. Keep an independent copy in a
  password manager. Never paste the key into chat or commit it. Losing the
  key makes encrypted backups unrecoverable; retain old keys until all
  backups made with them have expired. GitHub repository access can expose
  secrets through a modified workflow, so encryption is not a defense
  against a compromised GitHub account or repository writer.
- Understand that GitHub artifacts expire after 30 days, consume shared
  Actions/Packages allowance, and are not an independent recovery path if the
  GitHub account or repository is lost. No external monitoring or additional
  long-term retention is configured.

To generate a key, run the following in a private local terminal and save the
result directly in the password manager and GitHub Secrets, not in chat:

```shell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

For a recovery rehearsal, download a trusted artifact into a private
directory, provide its key in the `BOOZER_BACKUP_KEY` environment variable,
and run `node scripts/neon-backup-crypt.mjs decrypt INPUT OUTPUT` with the
encrypted file and a new output path. The command refuses existing output and
removes it on authentication failure. Inspect the tar members before
extracting into an empty private directory; expect only `application.dump`
and `meta.json`. Check the manifest hash and fully read the dump with
`pg_restore` before attempting a restore. The current restore script permits
disposable branches only; it is not a live DEV or Production recovery tool.
Remove decrypted files after the rehearsal.

On a disposable DEV clone, all eight tables were restored into an empty
matching database with a synthetic Auth fixture and compared against the
source, including full row fingerprints. The
[same-branch restore drill](../scripts/neon-restore-drill.ps1) additionally
creates a verified safety backup before replacement. A forced mid-COPY failure
rolled back target data; after a successful restore, the safety backup was
itself restored and its different purchase, wishlist and open draft verified.
That script rejects live DEV and Production, does not restore Auth, and is
not yet an operational recovery procedure. No real Neon Auth login was tested
in these logical-restore drills.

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
the new job has not yet run in GitHub Actions. The SQL regressions also passed
on a fresh disposable Neon branch. Neither validates the complete managed
Auth recovery procedure or the PowerShell backup and restore wrappers.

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

The [migration drill](../scripts/neon-migration-drill.ps1) now repeats this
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

A separate [data-only refresh drill](../scripts/neon-refresh-drill.ps1)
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
committed write. Both live branch IDs are forbidden by the drill.

On another disposable branch with managed Neon Auth and Data API, a synthetic
email/password owner signed in and read its wishlist before and after the
data-only refresh; the second read returned the remapped source data. This
does not test Google sign-in, a real ChatGPT client or recovery of Auth.

This approach avoids an exposed scratch clone containing Production Auth, but
is not yet an operational refresh: the comparison does not cover Auth, roles,
MCP binding or external configuration. Access shutdown, real Google sign-in,
failure monitoring and full DEV recovery remain to be verified before touching
the live DEV branch. The temporary files and safety backups are unencrypted.

## Production and DEV refresh gates

- Never restore or migrate Production without the owner's explicit approval.
- Never restore DEV into Production.
- A branch restore from Production overwrites DEV and copies Auth, drafts,
  approvals and database bindings. A data-only refresh instead preserves DEV
  Auth but still replaces application data. Stop DEV access before either
  operation; verify the DEV environment, client, resource and disabled MCP
  bindings before reopening it. Do not reuse Production approvals in DEV.
- The complete refresh procedure, durable backup, Auth/configuration recovery
  and their end-to-end rehearsals remain outstanding. Do not use this note as
  authorization or as an operational restore procedure.
