# Vercel DEV deployment and rollback

## Architecture and safety

The `boozer` Vercel project is the only project that should serve the active
application: its `main` branch serves Production, and one owner-selected,
trusted feature-branch Preview may serve DEV through the stable alias
`boozer-dev-fgolos.vercel.app`. Do not create a permanent `dev` branch or
automatically move the alias on pushes. The separate `boozer-dev` project is
deleted. Retain a verified Ready Preview in `boozer` as the rollback target.
Inspect the stable alias and rollback deployment before every switch; do not
use a deployment from the deleted project.

On 2026-12-21, the owner selected Preview deployment
`dpl_7w6Q1C89cj1BxKfVCctMg7nJ9QFb` for DEV. The previous Ready Preview in
`boozer`, `dpl_F5z2SZFbC2Fc8A4F3UYyTRc3Ygkk`, was retained for rollback.
These are historical observations, not a substitute for inspecting the
current alias and deployment status.

Later on 2026-12-21, commit `4214b42` was verified Ready on DEV Preview
`dpl_GQ5FPQAysie9icnSpJN11SfEs4TS` and Production deployment
`dpl_8JizkcxTVGtVUZMN8h3JYZKF1uZy`. The preceding DEV Preview
`dpl_7w6Q1C89cj1BxKfVCctMg7nJ9QFb` was retained for rollback.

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

Use the following DEV variables. Store `NEON_AUTH_COOKIE_SECRET`,
`NEON_MCP_DATABASE_URL`, `BOOZER_MCP_CLIENT_ID`, `BOOZER_MCP_OWNER_ID`, and
`BOOZER_MCP_REDIRECT_URI` as branch-scoped Secrets. The remaining five
non-secret environment selectors and endpoints can be project-wide Preview
Config. Use the existing DEV values, not Production credentials.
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
the pinned DEV endpoint and the Auth issuer matches the DEV issuer. If MCP is
configured, its environment and resource must be DEV, and its database URL
must use the pinned DEV endpoint's direct or pooled hostname. Non-production
builds with no Vercel environment also require DEV services; local `next dev`
is unaffected. Vercel and Node environments must be consistent. Keep Vercel
system environment variables enabled so `VERCEL_ENV` and
`NEXT_PUBLIC_VERCEL_ENV` are available and agree for deployed builds.
These checks do not verify saved credentials, the OAuth client binding or the
database contents; verify those separately when selecting a candidate.

All selected Preview deployments use the same DEV database and Auth identity.
Treat the stable alias as a single active test slot: do not run concurrent DEV
acceptance workflows through it or change its target while an OAuth session,
draft or synthetic test is in progress. Never transfer draft IDs, approvals,
or data between DEV and Production. Use only synthetic DEV data and clean it
up through the approved DEV application workflow.

## Historical status for Issue #34

The following dated records describe the migration as it happened. The former
`boozer-dev` project and its deployments were subsequently deleted; references
to them below are historical and must not be used for rollback.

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
rejected because `feature/34-consolidate-vercel-dev-preview` did not yet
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

Later on 2026-12-21, the reviewed branch was committed and pushed. Vercel
created a Ready Preview for commit `f914d01f0b05cbb1e9654cd219a1cbec77282323`
(deployment `dpl_6BwcaN11c9r73c2smHjHo28Jv5rq`). This build predates the
branch-scoped credentials and is not an eligible DEV candidate. A new
deployment was required after configuring the missing values.

After the owner added the five missing branch-scoped Secrets, their names,
Secret types and branch scopes were verified, but their write-only values
could not be inspected. A subsequent Preview redeployment in `boozer` was
Ready for the same branch and commit, deployment
`dpl_5eXaAJgbccKLp2HgLhRfhUv8BRC4`. Deployment metadata lists all ten
required environment variable names, but does not verify their values.
The five readable Preview Config values match the expected DEV endpoints,
environment and resource. Vercel Authentication, Git Fork Protection and
system environment variable exposure are enabled.

An attempt to add the stable hostname as a Deployment Protection Exception
in `boozer` failed with `boozer-dev-fgolos.vercel.app not found in project
boozer`. No exception was created; the hostname was not a configured project
domain in `boozer` and still resolved to the retained `boozer-dev` deployment.
The exception prerequisite, effective DEV binding, protection behavior and
application functionality were not yet verified.

Vercel's [alias API](https://vercel.com/docs/rest-api/aliases/assign-an-alias)
describes reassigning an existing alias, but does not confirm that this
cross-project `vercel.app` transfer is atomic or that its protection exception
can be established beforehand. Its
[alias troubleshooting](https://vercel.com/docs/cli/alias#troubleshooting-alias-conflicts)
also describes conflicts that require removing an alias, which interrupts
traffic. The stable hostname is an alias, not a registered project domain,
so the documented project-domain move cannot be assumed to apply. On
2026-12-21, the owner accepted a DEV service interruption, confirmed that the
five saved values came from the intended DEV sources, and approved creating
the stable-host exception immediately after the alias move. Vercel's
write-only values cannot be independently read back. Do not remove the alias
without explicit owner authorization or delete `boozer-dev` to work around
the issue.

The stable alias was subsequently reassigned directly to Ready deployment
`dpl_5eXaAJgbccKLp2HgLhRfhUv8BRC4` in `boozer`, and the stable hostname was
added as the project's only Deployment Protection exception. An unauthenticated
request to the candidate's deployment URL still redirects to Vercel
Authentication. On the stable hostname, `/` redirects to the Google sign-in
page, the MCP endpoint returns its OAuth challenge, and OAuth resource
metadata identifies the expected DEV issuer and resource. Authenticated app
sign-in succeeded and the DEV home page loaded. In a fresh ChatGPT
conversation, the existing Boozer DEV app reported a successful read-only
`get_import_context` call with `environment=dev` and contract version 4;
Vercel recorded a corresponding HTTP 200 MCP POST on the selected deployment.
No drafts were prepared during that initial check. The owner confirmed the
sources of the write-only values; Vercel does not allow their saved contents
to be independently read back.

At that time the previous Ready deployment in the retained `boozer-dev`
project was the rollback target:

- Deployment: `dpl_GE5a92EkmDrECVngFKZ4BybHtWaw`
- Deployment URL: `https://boozer-pfebi5xzi-fgolos.vercel.app`

This historical deployment was later deleted with owner approval.

On 2026-12-21, the owner enabled Vercel Authentication for all deployments
in `boozer-dev`. The retained deployment redirects unauthenticated requests
to Vercel sign-in.

Later that day, with owner approval, a fictional DEV import was prepared,
read and discarded through the existing Boozer DEV ChatGPT app. Its discarded
status and zero open drafts were verified afterward; no import was committed.
The first preparation attempt failed because the request included unsupported
`receipt_document` fields; a retry using the supported `receipt_key` succeeded.

An owner-approved rollback drill moved the stable alias to the retained
deployment and then restored `dpl_5eXaAJgbccKLp2HgLhRfhUv8BRC4` in `boozer`.
At each target, the stable hostname bypassed Vercel Authentication, the home
page redirected to app login, MCP returned an OAuth challenge, and protected
resource metadata identified the DEV issuer and resource. After restoration,
the stable-host exception and both deployment-specific Vercel Authentication
gates were verified. This drill did not repeat authenticated Google or MCP
operations on the rollback target.

With separate owner approval, a post-cutover read-only Production check
confirmed that `boozer-app.vercel.app` serves a Ready Production deployment
in `boozer`, Google sign-in reaches the home page, and the MCP endpoint
returns an OAuth challenge and Production resource metadata. In a separate
ChatGPT conversation, the existing Production app reported a successful
`get_import_context` call with `environment=prod` and contract version 4.
No Production writes were performed.

Live cross-environment token rejection was not tested: no token, draft or
data may be transferred between DEV and Production. The owner accepted the
automated issuer and audience isolation tests in its place; the five focused
environment and authentication test files passed (16 tests). At that time,
Issue #34 remained open pending review. Production testing requires separate
owner approval.

After PR #44 merged and Issue #34 closed, the DEV alias moved to a Preview of
commit `34d0ae132875652e061275457ab7b472dca37c97`. Following owner-approved
deletion of `boozer-dev`, checks confirmed DEV and Production hostname routing
and distinct MCP protected-resource metadata.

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

   Record its deployment ID, project, status and deployment URL. Retain this
   verified Ready Preview in `boozer` as the rollback target.
4. Confirm ordinary Preview URLs remain protected and that no hostname other
   than the stable DEV hostname has a Deployment Protection exception.
5. Before switching, obtain explicit owner authorization to select the
   candidate. Only after these checks, assign it to the stable hostname:

   ```powershell
   vercel alias set <candidate-deployment-url> boozer-dev-fgolos.vercel.app --scope fgolos
   ```

6. Inspect the stable alias again and confirm it now resolves to the exact
   candidate deployment in project `boozer`. Verify the Deployment Protection
   exception for `boozer-dev-fgolos.vercel.app` immediately after the move,
   add it if missing, and verify it is the only exception. Never create an
   exception on a deployment-specific URL. Check the stable URL does not show
   a Vercel login gate, the PWA still requires Google sign-in, and an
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
verification fails, report it and obtain explicit owner authorization before
restoring the previous target. Do not remove the alias as a workaround.

## Rollback

To restore a verified Ready Preview in the `boozer` project after explicit
owner approval:

```powershell
vercel alias set <known-good-preview-deployment-url> boozer-dev-fgolos.vercel.app --scope fgolos
vercel inspect boozer-dev-fgolos.vercel.app --scope fgolos
```

Confirm the alias resolves to the selected deployment in `boozer` with Ready
status. Verify the stable-host exception, app and MCP authentication, and
ordinary Preview protection. Preserve all database data during rollback.

Alias reassignment is a hosting operation only. Do not publish a plugin for
it. Changes to the protocol, skill, OAuth identity or App binding require
their own review and the approval gates in
[plugin release channels](BOOZER_PLUGIN_RELEASE.md). Production settings,
deployments, database migrations and plugin publication are outside this
runbook's authorization.
