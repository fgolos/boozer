# Vercel DEV deployment and rollback

## Architecture and safety

The `boozer` Vercel project is the only project that should serve the active
application: its `main` branch serves Production, and one owner-selected,
trusted feature-branch Preview may serve DEV through the stable alias
`boozer-dev-fgolos.vercel.app`. Do not create a permanent `dev` branch or
automatically move the alias on pushes. The separate `boozer-dev` project is
retained as the rollback target until the owner separately approves its
removal.

The stable alias is an alias, not a redirect. Keep the DEV MCP resource,
OAuth callback, OAuth client and ChatGPT app binding on that hostname so a
server-only alias change does not require reauthorizing or republishing the
DEV plugin. Keep the existing DEV Google/Neon Auth identity. App sign-in and
MCP OAuth remain mandatory even though the stable alias is exempted from
Vercel Deployment Protection.

Keep Vercel Authentication enabled for ordinary Preview deployment URLs.
Configure exactly one Deployment Protection exception for the stable DEV
hostname; never exempt a deployment-specific Preview URL or a wildcard.
Keep Git Fork Protection enabled. A Preview must not receive Production
credentials or reach Production data. Project-wide Preview scope may hold
non-secret DEV configuration, but DEV credentials must be scoped to an
explicitly trusted Git branch. Only approve fork deployments after review;
never expose DEV credentials to untrusted code.

Use the following DEV variables. Store the two credentials
`NEON_AUTH_COOKIE_SECRET` and `NEON_MCP_DATABASE_URL` as branch-scoped Secrets;
the other eight URLs, identifiers and environment selectors can be project-wide
Preview Config. Use the existing DEV values, not Production credentials.
Preserve the current DEV OAuth/client identity and callback when configuring
these values:

- `BOOZER_MCP_CLIENT_ID`
- `BOOZER_MCP_ENV` (`dev`)
- `BOOZER_MCP_OWNER_ID`
- `BOOZER_MCP_REDIRECT_URI`
- `BOOZER_MCP_RESOURCE_URL` (the stable DEV hostname's `/api/mcp`)
- `NEON_AUTH_BASE_URL` (the existing DEV Neon Auth issuer)
- `NEON_AUTH_COOKIE_SECRET`
- `NEON_DATA_API_URL`
- `NEON_MCP_DATABASE_URL` (the restricted DEV gateway connection)
- `NEXT_PUBLIC_NEON_DATA_API_URL` (the DEV Data API URL)

Do not put secret values in Git, issue comments, chat, logs or this runbook.
Vercel Secret values are write-only after creation; if the existing value is
not available from an authorized private source, stop and have the owner
re-enter it through Vercel's project settings. Do not attempt to retrieve or
reconstruct a hidden value. If any required variable is missing or invalid,
the deployment is not eligible for DEV use.

Preview requests validate that both server and browser Data API URLs match
the pinned DEV endpoint. Non-production builds with no Vercel environment
also require that endpoint; local `next dev` is unaffected. Keep Vercel system
environment variables enabled so `VERCEL_ENV` and `NEXT_PUBLIC_VERCEL_ENV`
are available and agree for Preview deployments. This guard does not replace
verification of the DEV Auth issuer, MCP gateway or credentials.

All selected Preview deployments use the same DEV database and Auth identity.
Treat the stable alias as a single active test slot: do not run concurrent DEV
acceptance workflows through it or change its target while an OAuth session,
draft or synthetic test is in progress. Never transfer draft IDs, approvals,
or data between DEV and Production. Use only synthetic DEV data and clean it
up through the approved DEV application workflow.

## Verified status for Issue #34

On 2026-12-18, the `boozer` project was confirmed to use `main` as its
Production branch, Vercel Authentication was enabled, and Git Fork Protection
was enabled. Its Preview scope contained four project-wide Neon variables;
the Preview MCP/OAuth variables were absent. The DEV project's Preview
configuration contained the full DEV variable set, but the Secret values
were not readable through Vercel CLI. No Vercel variables were changed as
part of this inspection. No candidate deployment was created because the
trusted-branch credentials could not be provisioned without owner action.

On 2026-12-20, the obsolete Supabase URL and anon-key variables were removed
from the `boozer` project's Development and Production scopes with owner
approval; no deployment was triggered. The four project-wide Neon Preview
variables were subsequently removed so unrelated Preview branches no longer
inherit DEV configuration. A CLI attempt to add branch-scoped values was
rejected because `feature/34-consolidate-vercel-dev-preview` does not yet
exist in the connected GitHub repository. No branch-scoped values were added.
The project-wide Preview scope was then empty. The local DEV Auth issuer,
matching server/browser Data API endpoint and cookie-secret length were
verified without displaying their values. Once the branch has been reviewed
and pushed, those four local values plus the DEV environment selector, stable
MCP resource and ChatGPT callback can be configured for that branch. The
existing DEV client ID, DEV owner ID and restricted gateway database URL
still require an authorized private source; do not copy Production values or
expose secrets in chat.

On 2026-12-21, five non-secret Preview Config values were added and verified:
`BOOZER_MCP_ENV`, `BOOZER_MCP_RESOURCE_URL`, `NEON_AUTH_BASE_URL`,
`NEON_DATA_API_URL` and `NEXT_PUBLIC_NEON_DATA_API_URL`. DEV credentials remain
absent from the project-wide Preview scope. The client ID, owner ID and
callback still need to be verified against the existing DEV binding; the
cookie secret and gateway URL must be configured for a trusted branch.
No Production setting was changed. A CLI error accidentally created seven
Preview deployments in `boozer-dev`, where Vercel Authentication is off.
With owner approval, those deployments were removed and their absence from the
active deployment list was verified. The stable alias remained unchanged.

The stable DEV alias was verified to point to this Ready Preview deployment
in the retained `boozer-dev` project:

- Deployment: `dpl_GE5a92EkmDrECVngFKZ4BybHtWaw`
- Deployment URL: `https://boozer-pfebi5xzi-fgolos.vercel.app`

This deployment ID was read directly from Vercel; use it as the rollback
target rather than a copied or transcribed ID. Do not delete the project or
deployment. The alias has not been moved to `boozer`, and no rollback switch
has been performed.

## Owner-triggered candidate selection

Only select a Preview when the owner explicitly asks to test a specific
branch. A push, successful build, PR event or routine deployment is not
permission to move the stable alias.

1. Confirm the trusted branch has the reviewed change and that no DEV test is
   in progress. Verify the ten DEV variables resolve correctly for that branch,
   DEV credentials are branch-scoped, and no Production credentials are
   available in Preview. Keep Vercel Authentication and Git Fork Protection
   enabled.
   Vercel CLI requires the Git branch to exist in the connected repository
   before it will accept `--git-branch`; review and push the branch before
   configuring its Preview variables. Do not push an unreviewed change just
   to make a branch-scoped variable command succeed.
2. Inspect the candidate deployment and confirm project `boozer`, target
   `preview`, the requested branch and exact commit SHA, and `Ready` status.
   Verify the deployment-specific URL remains protected by Vercel
   Authentication. Confirm the candidate's DEV-only environment binding
   without printing or recording any secret values.
3. Record the current alias target before changing it:

   ```powershell
   vercel inspect boozer-dev-fgolos.vercel.app
   ```

   Record its deployment ID, project, status and deployment URL. If the
   current target differs from the retained rollback target above, use the
   actual verified current target for rollback.
4. Verify that `boozer-dev-fgolos.vercel.app` is the only Deployment
   Protection exception for this project. Do not create the exception on a
   deployment-specific URL. Confirm ordinary Preview URLs remain protected.
5. Before switching, obtain explicit owner authorization both to select the
   candidate and to restore the previous target if verification fails. Only
   after these checks, assign the selected deployment to the stable hostname:

   ```powershell
   vercel alias set <candidate-deployment-url> boozer-dev-fgolos.vercel.app --scope fgolos
   ```

6. Inspect the stable alias again and confirm it now resolves to the exact
   candidate deployment in project `boozer`. Check the stable URL does not
   show a Vercel login gate, the PWA still requires Google sign-in, and an
   unauthenticated MCP request receives the application's OAuth challenge
   rather than a Vercel response or a disabled-service response.
7. Complete DEV authentication and MCP checks using the existing `Boozer DEV`
   app. Verify DEV identity/routing with read-only checks first. Synthetic
   writes require their normal explicit approval and cleanup. Do not test
   writes against Production.
8. Report the branch, commit SHA, project, deployment ID/URL, Ready status,
   DEV configuration checks, protection behavior, active alias target and
   previous rollback target. Give testers only the stable DEV hostname.

If any pre-switch check fails, do not move the alias. If post-switch
verification fails, restore the previous target immediately and verify the
restored mapping before reporting the failure.

## Rollback

To restore the verified pre-consolidation DEV target:

```powershell
vercel alias set boozer-pfebi5xzi-fgolos.vercel.app boozer-dev-fgolos.vercel.app --scope fgolos
vercel inspect boozer-dev-fgolos.vercel.app
```

Confirm the alias again resolves to deployment
`dpl_GE5a92EkmDrECVngFKZ4BybHtWaw` in project `boozer-dev`, with Ready status.
The rollback command is documented but has not been executed; executing it
would change the live alias and requires the same explicit owner authorization
as any other alias switch. Keep both projects and all database data intact
during rollback.

Alias reassignment is a hosting operation only. Do not publish a plugin for
it. Changes to the protocol, skill, OAuth identity or App binding require
their own review and the approval gates in
[plugin release channels](BOOZER_PLUGIN_RELEASE.md). Production settings,
deployments, database migrations and plugin publication are outside this
runbook's authorization.
