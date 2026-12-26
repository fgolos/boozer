# Vercel DEV deployment and rollback

## Architecture and safety

The `boozer` Vercel project is the only project that serves the application.
Each stable hostname follows the tip of one Git branch automatically:

| Hostname | Git branch | Vercel environment |
| --- | --- | --- |
| `boozer-app.vercel.app` | `main` | Production |
| `boozer-dev-fgolos.vercel.app` | `dev` | Preview with DEV credentials |

`boozer-dev-fgolos.vercel.app` is a project domain assigned to Git branch
`dev`, so Vercel moves it to each Ready `dev` deployment without an alias
command. Production follows `main` unless an Instant Rollback is active. The
former `boozer-dev` project is deleted; never use its deployments.

Changes flow one way, from `dev` to `main`. A commit reaches `main` only after
it has been deployed to DEV from `dev`, so `main` is always an ancestor of
`dev`. Promote by fast-forwarding `main` to a tested `dev` commit; never commit
directly to `main` or force-push either branch. Documentation-only commits
follow the same path because every `main` push redeploys Production.
Production promotion requires explicit owner approval. The
`DEV before Production` GitHub workflow fails when a `main` commit is not on
`dev`; it reports a violation after the push but cannot stop the Production
deployment.

DEV is a single test slot. All `dev` deployments use the same DEV database
and Auth identity, and everything on `dev` is promoted together, so revert an
unwanted change on `dev` before promoting. Do not push to `dev` while a DEV
OAuth session, draft or synthetic test is in progress. Never transfer draft
IDs, approvals or data between DEV and Production. Use only synthetic DEV
data and clean it up through the approved DEV application workflow.

The stable DEV hostname is not a redirect. Keep the DEV MCP resource, OAuth
callback, OAuth client and ChatGPT app binding on it so a server-only DEV
deployment does not require reauthorizing or republishing the DEV plugin.
Keep the existing DEV Google/Neon Auth identity. App sign-in and MCP OAuth
remain mandatory even though the stable hostname is exempt from Vercel
Deployment Protection.

Keep Vercel Authentication enabled for ordinary Preview URLs, including
deployment-specific URLs and `boozer-git-dev-fgolos.vercel.app`. Configure
exactly one Deployment Protection exception, for the stable DEV hostname;
never exempt a deployment-specific Preview URL or a wildcard. Keep Git Fork
Protection enabled. A Preview must not receive Production credentials or
reach Production data. Project-wide Preview scope may hold non-secret DEV
configuration, but DEV credentials must be scoped to the trusted `dev`
branch, so only reviewed code may be pushed to it. Only approve fork
deployments after review; never expose DEV credentials to untrusted code.

Use the following DEV variables. Store `NEON_AUTH_COOKIE_SECRET`,
`NEON_MCP_DATABASE_URL`, `BOOZER_MCP_CLIENT_ID`, `BOOZER_MCP_OWNER_ID`, and
`BOOZER_MCP_REDIRECT_URI` as Secrets scoped to Git branch `dev`. The remaining
five non-secret environment selectors and endpoints can be project-wide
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

Scout retailer search (`/api/scout/search`, see [SCOUT.md](SCOUT.md)) also
needs the residential proxy credentials `SCOUT_SOCKS_USER` and
`SCOUT_SOCKS_PASS` on Vercel, because Pricelio, Bottlery and SmartAkcija
block datacenter IPs. Prike also uses the proxy defensively and goes direct
without it. Store them as Secrets scoped to Git branch `dev`,
never project-wide Preview. They are optional for the rest of the app: if
they are missing, only those Scout sources are expected to fail, with
`access` errors.
`SCOUT_SOCKS_HOST`, `SCOUT_CACHE_DIR` and `SCOUT_CACHE_TTL_HOURS` are
optional overrides; the defaults suit Vercel.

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
The in-app DEV badge also uses the system `VERCEL_GIT_COMMIT_REF`: it is
shown only when `VERCEL_ENV=preview` and the Git ref is `dev`.
These checks do not verify saved credentials, the OAuth client binding or the
database contents; verify those separately after each DEV deployment.

To move the Secrets to another branch without re-entering their values,
push the branch first, then change only each variable's branch scope:

```powershell
vercel api "/v10/projects/boozer/env?decrypt=false" --scope fgolos
vercel api /v9/projects/boozer/env/<variable-id> -X PATCH -f gitBranch=<branch> --scope fgolos
```

Existing deployments keep the values they were built with, so create a new
deployment of that branch afterwards (see the explicit deployment below).

## Function region

All Boozer server functions run in Frankfurt (`fra1`), set by `"regions"` in
the version-controlled [`vercel.json`](../vercel.json) (Issue #50). This covers
server rendering, server actions and every route handler, including
`/api/mcp`, `/api/data-revision` and `/api/scout/search`. There are no
per-route region overrides; Next.js `preferredRegion` is deprecated in this
version. The one exception is the request proxy (`proxy.ts`, Next.js
middleware): Vercel deploys Routing Middleware to multiple regions
regardless of this setting (fewer on the Hobby plan). The DEV and Production Neon databases and Neon
Auth are in AWS `eu-central-1` (Frankfurt), so database round trips stay
in-region. The Lithuanian retailers and the Scout proxy are also
geographically closer than from Washington; the measured effect is recorded
in Issue #50.

The project's dashboard default (Settings > Functions > Function Regions)
remains `iad1`; the `vercel.json` value applies to each deployment built from
a commit that contains it. Before Issue #50, every deployment ran in `iad1`.
The Hobby plan allows a single function region.

Verify placement for a deployment (expect `fra1`):

```powershell
vercel api /v13/deployments/<deployment-id-or-url> --scope fgolos
```

Read only its `regions` field. At runtime, a dynamic response header
`x-vercel-id: <edge>::<function-region>::<request-id>` shows the Vercel edge
that received the request first and the function region second, for example
`fra1::fra1::…`. The edge location depends on the client and is not the
execution region. Use an authenticated dynamic route such as
`/api/data-revision` or `/api/scout/search`, or the unauthenticated MCP
challenge from `POST /api/mcp`; static assets are served from the edge and
show no function region.

To revert to Washington, revert the `vercel.json` change (or set
`"regions": ["iad1"]`) on a feature branch, merge it into `dev` through the
normal workflow and verify the new DEV deployment reports `iad1`. Do not
change the dashboard default to work around a deployment. Production moves
only when that commit is promoted.

## Deploying to DEV

1. Develop on a feature branch created from `dev` and test locally first
   (`npm run dev`, or `npm run dev:phone` on an iPhone). Feature-branch
   Previews lack DEV credentials and fail closed; do not use them for UAT.
2. After review, merge the change into `dev` (fast-forward when possible) and
   push `dev`.
3. Vercel builds the push and assigns the stable hostname once the build is
   Ready. Verify without printing secret values:
   - the new deployment is in project `boozer`, targets Preview, is built
     from branch `dev` at the pushed commit SHA and is Ready:

     ```powershell
     vercel ls boozer --scope fgolos --meta githubCommitSha=<full-sha>
     ```

   - the stable hostname serves it (`deploymentId` must match):

     ```powershell
     vercel api /v4/aliases/boozer-dev-fgolos.vercel.app --scope fgolos
     ```

   - its functions run in the configured region (see
     [function region](#function-region));

   - deployment-specific URLs and `boozer-git-dev-fgolos.vercel.app` redirect
     to Vercel Authentication. On the stable hostname, `/` redirects to app
     login, an unauthenticated `POST /api/mcp` receives the application's
     OAuth challenge and `/.well-known/oauth-protected-resource/api/mcp`
     names the DEV resource and issuer;
   - after MCP, Auth or configuration changes, a read-only
     `get_import_context` through the existing Boozer DEV app reports
     `environment=dev`.
4. Give testers only the stable DEV hostname.

Vercel may skip a push that only creates a branch at an existing commit, as
it did when `dev` was created. To deploy an existing commit, for example
after changing DEV variables, create the deployment from Git explicitly
(repository ID `1211685003`):

```powershell
$f = Join-Path $env:TEMP 'boozer-dev-deploy.json'
[IO.File]::WriteAllText($f, '{"name":"boozer","project":"boozer","gitSource":{"type":"github","repoId":"1211685003","ref":"dev","sha":"<full-sha>"}}')
vercel api /v13/deployments -X POST --input $f --scope fgolos
Remove-Item $f
```

If verification fails, report it, then fix forward or revert on `dev`, or
use the rollback below. Never fall back to Production or another branch.

## Promoting to Production

1. Confirm DEV acceptance of the exact `dev` commit on the stable DEV
   hostname, and obtain explicit owner approval for Production.
2. Fast-forward `main` to that commit without force:

   ```powershell
   git fetch origin
   git merge-base --is-ancestor origin/main <tested-sha>
   git push origin <tested-sha>:main
   ```

   The ancestry check must succeed. If the push is rejected, `main` has
   diverged; stop and investigate rather than force-pushing.
3. Verify that the Production deployment for that SHA is Ready and serves
   `boozer-app.vercel.app`, runs in the configured
   [function region](#function-region), and that the regression and
   `DEV before Production` workflows pass. Run only owner-approved
   Production checks. The first promotion that includes `vercel.json`
   moves Production from `iad1` to `fra1`.

## Rollback

DEV: prefer pushing a revert to `dev`, which redeploys DEV automatically. For
an immediate temporary rollback, with explicit owner approval, point the
stable hostname at a known-good Ready Preview in `boozer`:

```powershell
vercel alias set <known-good-preview-deployment-url> boozer-dev-fgolos.vercel.app --scope fgolos
vercel api /v4/aliases/boozer-dev-fgolos.vercel.app --scope fgolos
```

Deployments keep the environment values they were built with, so older
DEV-configured Previews remain usable rollback targets. The next Ready `dev`
deployment takes the hostname back, so follow up with a revert on `dev`.
This manual reassignment has not been drilled since the hostname became a
branch domain; verify it as for a new deployment.

Production: with explicit owner approval, use Vercel Instant Rollback (the
dashboard, or `vercel rollback <deployment-url> --scope fgolos`). The Hobby
plan can only roll back to the immediately previous Production deployment.
While a rollback is active, new `main` deployments do not go live. Fix
forward through `dev` and `main`, then promote the fixed deployment with
`vercel promote <deployment-url> --scope fgolos` to restore automatic
Production assignment. Preserve all database data during rollback.

Hosting changes are not plugin releases. Do not publish a plugin for a DEV
deployment, promotion or rollback. Changes to the protocol, skill, OAuth
identity or App binding require their own review and the approval gates in
[plugin release channels](BOOZER_PLUGIN_RELEASE.md). Database migrations and
plugin publication are outside this runbook's authorization.

## History

These dated records describe how the setup evolved. They are observations,
not a substitute for inspecting the current deployments.

### Frankfurt function region (2026-12-22)

Issue #50 added `vercel.json` with `"regions": ["fra1"]` to move all Boozer
functions next to the Neon database, as a measured experiment. Until then,
every deployment ran in the dashboard default `iad1`. The last Washington DEV
baseline is commit `85742d75c54a2d4b1fa8d5e66ed73e82bd143208`, deployment
`dpl_8GqPrvWqn478cKDNXBcDg2bQw5Cq`. The project's dashboard default was left
at `iad1`. Production stays in `iad1` until a commit containing `vercel.json`
is promoted. Whether to keep Frankfurt is decided after DEV acceptance and
the Washington/Frankfurt comparison recorded in Issue #50.

### Branch-following DEV (2026-12-22)

After the alias switch recorded below, and with owner approval, DEV moved on
2026-12-22 from manually selected Previews to the branch-following model
above. Branch `dev` was created at
`716c19fd62f57ff94e820cf532f80b1dd1ac2025`, the commit Production and DEV
already served. The five DEV Secrets were moved from
`feature/34-consolidate-vercel-dev-preview` to `dev` by changing only their
`gitBranch`, without re-entering values. Vercel skipped the branch-creation
push, so Preview `dpl_J1sxs6ioxHR4EescavmyNKuXvwBR` was created from Git
explicitly. Adding `boozer-dev-fgolos.vercel.app` as a project domain for
Git branch `dev` replaced the manual alias and assigned the hostname to that
deployment immediately. The stable hostname still bypassed Vercel
Authentication, `/` redirected to app login, MCP returned its OAuth challenge
with unchanged DEV resource metadata, and the deployment-specific and branch
URLs still required Vercel Authentication. A Boozer DEV ChatGPT read-only
`get_import_context` reported protocol 0.4.9, environment `dev` and contract
4, and Vercel recorded its MCP POST on the new deployment with HTTP 200, which
confirmed the moved credentials. A second Git deployment of `dev`,
`dpl_5jerZr5DGGATFJ8oh85xzf4PFSGp`, took over the hostname automatically.
`feature/34-consolidate-vercel-dev-preview` was then deleted from GitHub; its
Previews `dpl_J4pCYPaUSGFqr3KKLGGQAFr7BR4Y` and
`dpl_GQ5FPQAysie9icnSpJN11SfEs4TS` keep their original environment values.
The `DEV before Production` workflow was added and the regression workflow
now also runs on `dev`.

### Owner-selected Previews (2026-12-21 to 2026-12-22)

Before the branch-following model, one owner-selected, trusted feature-branch
Preview served DEV through a manually assigned alias, which moved only on
explicit owner request.

On 2026-12-21, the owner selected Preview deployment
`dpl_7w6Q1C89cj1BxKfVCctMg7nJ9QFb` for DEV. The previous Ready Preview in
`boozer`, `dpl_F5z2SZFbC2Fc8A4F3UYyTRc3Ygkk`, was retained for rollback.
These are historical observations, not a substitute for inspecting the
current alias and deployment status.

Later on 2026-12-21, commit `4214b42` was verified Ready on DEV Preview
`dpl_GQ5FPQAysie9icnSpJN11SfEs4TS` and Production deployment
`dpl_8JizkcxTVGtVUZMN8h3JYZKF1uZy`. The preceding DEV Preview
`dpl_7w6Q1C89cj1BxKfVCctMg7nJ9QFb` was retained for rollback.

On 2026-12-22, the Wishlist shopping release (`c02306d`) reached Production
while DEV still served `4214b42`, because the alias did not follow `main`.
With owner approval, `feature/34-consolidate-vercel-dev-preview` was
fast-forwarded to `716c19fd62f57ff94e820cf532f80b1dd1ac2025` and its Ready
Preview `dpl_J4pCYPaUSGFqr3KKLGGQAFr7BR4Y` was selected for DEV;
`dpl_GQ5FPQAysie9icnSpJN11SfEs4TS` was retained for rollback. After the
switch the stable host still bypassed Vercel Authentication, `/` redirected
to app login, MCP returned its OAuth challenge with unchanged DEV resource
metadata, and both deployment-specific URLs still required Vercel
Authentication. A fresh Boozer DEV ChatGPT check reported protocol 0.4.9,
environment `dev` and contract 4, with HTTP 200 MCP requests recorded on the
new deployment.

### Issue #34 migration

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
