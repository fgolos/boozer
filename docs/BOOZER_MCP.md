# Boozer MCP — Neon/Vercel deployment and migration history

> **My Bar (#90, deployed to DEV 2026-12-31 via #91):** MCP `0.5.0` adds the
> read-only `get_bar_inventory` tool (twelve tools in total) and the `bottle`
> kind of `get_management_record`. Import preview contract v6 adds an
> optional per-line `bar_quantity` (sealed bottles created by the same commit);
> management preview contract v5 adds `add_bottles` and `update_bottle`.
> Context and analytics stay contract v4. The schema change is migration
> `neon/migrations/20261231_my_bar.sql`; drafts prepared for earlier contracts
> must be revised before commit. [Boozer DEV plugin 1.1.11](BOOZER_PLUGIN_RELEASE.md)
> shipped on 2027-01-02 with protocol `0.6.1`, retaining the twelve tools
> refreshed for `1.1.10` and the same three consequential writes.
> Production remains on plugin `1.1.9`.
> Its protocol `0.5.3` keeps working against the migrated database
> (context/analytics stay v4 and `bar_quantity` is optional, so its new drafts
> commit without bottles), but it cannot read or change My Bar.
> See [CHATGPT_IMPORT.md](CHATGPT_IMPORT.md#my-bar).

> **Hosting transition (#34, 2026-12-21):** Production remains on Vercel
> project `boozer`, following `main`. Since 2026-12-22 the stable DEV hostname
> follows the `dev` branch in that project, and changes reach `main` only after
> DEV. The former `boozer-dev` project was deleted after explicit approval.
> Google sign-in, a synthetic DEV draft-and-discard workflow, and read-only MCP
> checks passed. Deployment, promotion and rollback are described in the
> [DEV deployment runbook](VERCEL_DEV_DEPLOYMENT.md).

> **Scout Production release (#45, 2026-12-26):** Production runs `main`
> `e602ae4` (MCP `0.4.0`) in `fra1`, with Production plugin `1.1.9`
> (protocol `0.5.3`) and 11 refreshed tools. IDs, hashes, checks and
> rollback are in [BOOZER_PLUGIN_RELEASE.md](BOOZER_PLUGIN_RELEASE.md).
> Signed-in Production read-only acceptance P01–P05 passed the same day; see
> [AI_REGRESSION_SUITE.md](AI_REGRESSION_SUITE.md). Standalone Scout remains
> the fallback until the owner confirms retirement (#45).

> **Targeted import context (#70, DEV release 2026-12-25):** MCP `0.4.0` adds an optional
> `sections` argument to `get_import_context` (a unique, non-empty subset of
> `items`, `stores`, `categories`, `wishlist`, `aliases`, `history`). The
> handler validates it before any gateway call, forwards only `query`, and
> returns the requested sections plus `environment` and `contract_version`
> (`history_limit` with `history`). Omitting it returns the unchanged full
> context, byte-identical to MCP `0.3.2` on DEV data. This is a handler-level
> projection: it shrinks the payload delivered to ChatGPT (DEV Wishlist-only
> response 1,437 bytes instead of 135,607), not the database work or execution
> time. Gateway, SQL, import workflow and
> authorization are unchanged. Deployed to DEV (`24671be`); the DEV App's tools
> were refreshed with the DEV plugin `1.1.9` (protocol `0.5.3`) publication.
> Technically accepted on DEV by UAT round 4 A29 (2026-12-26): one
> Wishlist-only call returning only the required metadata and Wishlist, 48 s vs
> 337 s; see [AI_REGRESSION_SUITE.md](AI_REGRESSION_SUITE.md). Round 4 also
> confirmed stable snapshots and retailer aliases end to end. Promoted to
> Production on 2026-12-26 (see the release note above). Overall
> conversational acceptance remains open (#45, #65).

> **Scout UAT round 2 fixes (#70):** MCP `0.3.2` resolves exact retailer ID
> aliases in `calculate_order_cost` (`promo` → `epromo`, display-name slugs;
> no fuzzy matching, unknown IDs such as `aibe` unchanged) and documents that
> `minimum_met` means "no known minimum violated". Tool descriptions changed;
> input schemas, plugin and protocol are unchanged. Deployed to DEV (`dad55c8`)
> and accepted by direct DEV MCP checks on 2026-12-25; the DEV App's tools
> were refreshed with the DEV plugin `1.1.8` (protocol `0.5.2`) publication
> on 2026-12-25.

> **Scout snapshot fix (#68):** MCP `0.3.1` ranks Scout source results in
> registry order, so `search_offers` page snapshots no longer change between a
> fresh first page and its cached continuation. Tool schemas, plugin and
> protocol are unchanged. Deployed to DEV (`097cd4f`) on 2026-12-24.

> **Scout tools (#48, DEV release 2026-12-23):** MCP `0.3.0` adds the read-only
> `search_offers` and `calculate_order_cost` tools behind the same OAuth and
> `check_access` gate; they never call the gateway or write data. DEV runs
> plugin `1.1.9` with protocol `0.5.3` (#65 search strategy revised after UAT
> rounds 1 and 2; #70 targeted `get_import_context` sections) and refreshed
> tools. ChatGPT acceptance
> is pending and Production remains on `1.1.5`/`0.4.9`. See
> [Scout MCP tools](SCOUT.md#mcp-tools) and
> [plugin release channels](BOOZER_PLUGIN_RELEASE.md).

> **Plugin release (2026-12-22):** Both channels now use plugin `1.1.5` and
> protocol `0.4.9` for wishlist notes. The MCP server, endpoints and contracts
> are unchanged. See [plugin release channels](BOOZER_PLUGIN_RELEASE.md).

> **Backend release (2026-12-18):** The Production import-completeness release
> was merged as `6a7aedba5e6cd5fc6bb8fccf2d2c076ac57b1005`. MCP 0.2.7 and
> import preview v5 are deployed at `https://boozer-app.vercel.app/api/mcp`.
> The Production migration is applied and the App tool descriptions refreshed. Installation
> of Production plugin 1.1.2 / protocol 0.4.8 is visible in settings; the
> owner confirmed refreshed tools and successful independent read-only
> acceptance. The release is complete. See [plugin release channels](BOOZER_PLUGIN_RELEASE.md).

> **Release state (2026-12-10):** the Production PWA runs on Vercel and
> Neon. The owner reports uninstalling the old Supabase DEV and PROD plugins;
> their endpoints and app identities have not been changed. The new
> `https://boozer-app.vercel.app/api/mcp` route and resource metadata are
> deployed. Neon Production OAuth is enabled with CIMD on and legacy DCR off;
> `NEON_MCP_DATABASE_URL` is configured as a Vercel Production secret and the
> restricted gateway role has LOGIN enabled; successful MCP requests verified
> the deployed credential through the gateway. The endpoint also returns the
> expected unauthenticated challenge. The replacement app `Boozer` (formerly
> `Boozer Neon PROD`) completed
> OAuth, and the verified Production binding is enabled. A read-only ChatGPT
> query reported 425 purchases, and Vercel logged successful MCP requests.
> The owner published the Production protocol at version `1.1.0`; Plugin
> Creator reported the expected App binding and a skill hash matching the
> prepared package. A subsequent read-only ChatGPT smoke test reported
> `prod`, contract v4 and 425 purchases. A read-only
> Plugin Creator check reported DEV version `1.1.0`, the expected DEV App
> binding, and a skill hash matching the prepared local package. A limited
> DEV UAT is recorded below. At the owner's request, Vercel Require Log In is
> off and the Neon DEV binding is enabled for ongoing DEV access through
> Google/OAuth. The `boozer_mcp_gateway` database role has `LOGIN=true`.
> Do not reinstall the legacy Supabase apps. Boozer and Boozer DEV now use
> their separate Neon-backed Vercel MCP endpoints.

The current apps use the Boozer protocol hosted by the Vercel application.
The Supabase configuration and UAT below are historical records, not active
deployment instructions.

The former Supabase-backed Production app was App ID
`asdk_app_6b11b7faa9448191abe952d32233a3e9`, version `1.1.3`, with the endpoint
`https://buvcwmdnvolbfvaypqti.supabase.co/functions/v1/boozer-mcp`. Its ChatGPT
settings did not expose the OAuth client ID or callback URI. Plugin Creator's
`update_plugin` tool does not support changing MCP configuration. No connector
URL retarget was attempted. The owner approved creating a replacement
Production ChatGPT app with a new App ID while retaining the old app. The
replacement app, now named `Boozer`, supplied its client ID and redirect URI
in OAuth. The owner later reported uninstalling the old Supabase plugin.

On 2026-12-09, Neon DEV received a snapshot of Supabase Production
application data. The DEV Neon MCP binding was disabled at that time; do not
use the temporary test app for real imports or reuse Production approvals in
DEV.

On 2026-12-09, a separate temporary ChatGPT DEV app connected to the Neon
candidate using OAuth. Read-only context, a synthetic purchase card, and a
synthetic draft prepare/revise/read/discard passed through ChatGPT. The
synthetic purchase, item and store were removed; no open drafts remained.
At the end of that 2026-12-09 test, the temporary app remained installed, its
DEV gateway was disabled and the preview was protected again. Existing
released apps were not changed.

## DEV UAT follow-up (2026-12-10)

The connected `Boozer DEV` app's read-only `get_import_context` returned
`environment=dev` and `result.contract_version=4`. One `prepare_import` call
created an open synthetic draft with a single €13.37 purchase; the preview
showed one new store, item and category, with no duplicate candidates.
Wishlist and aliases were unchanged. The draft remains open at revision 1,
awaiting explicit approval; `commit_import` and other write tools were not
called. Production was not accessed.

After that UAT, Vercel `Require Log In` was restored and the Neon DEV singleton
binding disabled. Do not reuse the DEV draft or its approval hash in Production.

After the DEV 1.1.0 release was identified, a new ChatGPT conversation
reported protocol 0.4.5 loaded and verified `environment=dev`, contract v4.
It displayed a synthetic €13.37 purchase locally, but did not call
`prepare_import` because the request said not to save anything. This did not
test a server draft or commit. Vercel Require Log In and the disabled DEV
binding were restored afterwards.

Later on 2026-12-10, the owner requested ongoing DEV access: the DEV singleton
binding was enabled and Vercel `Require Log In` disabled. An unauthenticated
request to `/purchases` redirected to login and an MCP request returned 401.
The new DEV protocol then created a separate synthetic server draft for
€13.37 and returned its revision 1 preview. Following owner approval, ChatGPT
reported a successful commit and exact replay, then found one purchase for
€13.37 in DEV. With owner approval, the synthetic purchase, item and store
were removed in the DEV PWA. Counts returned to 425 purchases, 272 items and
65 stores; no items matched the test category. Categories are derived from
item values. The earlier open draft is separate.
On the same DEV release, ChatGPT also reported creating a separate draft,
revising it from €13.37 to €13.38 (revision 1 to 2), independently reading
the new preview, and discarding it. A subsequent read showed `discarded` with
empty payload and preview; no purchase was committed in that test.

The migration candidate was built successfully in the separate protected
Vercel DEV project on 2026-12-09. The automatic feature-branch preview in
the existing Production Vercel project failed because that project's preview
environment does not contain Neon DEV configuration. It did not deploy to
Production; do not copy DEV credentials into Production to fix this preview.

The Neon candidate includes restrictive Data API policies for OAuth tokens.
Rollback-only SQL tests cover the policies, and normal PWA writes were
verified. On an isolated synthetic Neon branch, a real public-client OAuth
token could not read, insert, update or delete via the Data API, while the
same synthetic owner's ordinary session could read and update. The API
rejected that OAuth token with an audience error before reaching the RLS
policies; the RLS-specific check remains a rollback-only SQL test. This
fixture used a consent-skipping test client, not the actual ChatGPT client.
Backup, migration and PROD cutover remain separate release gates.

> **Historical release (2026-12-03):** MCP v0.2.0 / backend contract v4 was deployed in both environments with separate OAuth bindings. Production read, full-history analytics, management draft create/revise/discard and combined plugin UAT passed; live Production commit remained unverified. The apps displayed as Boozer (Production) and Boozer DEV. Both channels were built from the same protocol 0.4.1 source; package versions were managed independently. See [plugin release channels](BOOZER_PLUGIN_RELEASE.md) for current status.

## Vercel/Neon Production endpoint (read-only verification complete)

The new Production resource URL is
`https://boozer-app.vercel.app/api/mcp`. The Production deployment now has the
Neon Auth and Data API settings and the restricted gateway connection string.
Neon Auth's OAuth provider is configured with this login page, consent page
and MCP server/resource URL:

- Login: `https://boozer-app.vercel.app/auth/mcp-login`
- Consent: `https://boozer-app.vercel.app/auth/mcp-consent`
- Resource: `https://boozer-app.vercel.app/api/mcp`

CIMD is enabled and legacy Dynamic Client Registration is disabled. A
Production redeployment after adding `NEON_MCP_DATABASE_URL` is ready; an
unauthenticated request receives HTTP 401 and the protected-resource metadata
route returns HTTP 200 with the Neon Auth issuer. The gateway login role is
`boozer_mcp_gateway`; it has login, no elevated role attributes or memberships,
no direct binding-table access and execute permission only on the gateway
function. ChatGPT's observed OAuth request identifies the client as
`https://chatgpt.com/oauth/client.json`, redirect URI as
`https://chatgpt.com/connector_platform_oauth_redirect`, and requests
`openid email offline_access`. The exact client and redirect, along with the
verified Neon Production owner, have been configured in Vercel and deployed.
The replacement app completed OAuth. The Production consent, active owner and
session, client and resource were checked; the matching singleton binding was
enabled with owner approval. An enabled binding also permits write-capable
tools subject to their existing approval checks.

During early verification, a read-only query reported 425 Production
purchases. Later checks confirmed the Production 1.1.0 app and its Neon
binding. The Supabase app was reported uninstalled. Keep the Supabase service
only for rollback until Neon recovery and the final data/configuration review
are complete.

## Retired Supabase implementation

The former Edge Function deployment guide, Supabase OAuth setup and release
checklists were removed after the Neon/Vercel migration. Historical changes
remain in Git history. Current plugin status and operational instructions are
in [plugin release channels](BOOZER_PLUGIN_RELEASE.md) and
[Neon backup and recovery](NEON_BACKUP_RUNBOOK.md).
