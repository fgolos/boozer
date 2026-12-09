# Boozer MCP — Issue #18, DEV and Production active

> **Neon migration in progress:** Production remains on the existing Supabase
> implementation. The Neon/Vercel DEV replacement is a candidate, not a
> released ChatGPT endpoint; its protected Vercel preview has MCP disabled.
> The existing Supabase instructions below describe the current release and
> its history, not the new candidate.

On 2026-12-09, a separate temporary ChatGPT DEV app connected to the Neon
candidate using OAuth. Read-only context, a synthetic purchase card, and a
synthetic draft prepare/revise/read/discard passed through ChatGPT. The
synthetic purchase, item and store were removed; no open drafts remained.
The temporary app remains installed but its DEV gateway is disabled and the
preview is protected again. Existing released apps were not changed.

The Neon candidate includes restrictive Data API policies for OAuth tokens.
Rollback-only SQL tests cover the policies, and normal PWA writes were
verified. On an isolated synthetic Neon branch, a real public-client OAuth
token could not read, insert, update or delete via the Data API, while the
same synthetic owner's ordinary session could read and update. The API
rejected that OAuth token with an audience error before reaching the RLS
policies; the RLS-specific check remains a rollback-only SQL test. This
fixture used a consent-skipping test client, not the actual ChatGPT client.
Backup, migration and PROD cutover remain separate release gates.

> **Current release (2026-12-03):** MCP v0.2.0 / backend contract v4 is deployed in both environments with separate OAuth bindings. Production read, full-history analytics, management draft create/revise/discard and combined plugin UAT passed; live Production commit remains to be verified on a real approved operation. The apps display as Boozer (Production) and Boozer DEV. Both channels are built from the same protocol 0.4.1 source; package versions are managed independently. The candidate rollout sections below document the original release gates, not current activation status. See [plugin release channels](BOOZER_PLUGIN_RELEASE.md).

## Architecture and status

An isolated Supabase Edge Function uses the official MCP TypeScript SDK v2 (legacy and modern transport supported by the SDK), the existing Supabase Auth OAuth 2.1 server, and one fixed-dispatch database gateway. No generic SQL tool, no service-role key, no changes to the existing Production plugin. The original prototype was hard-pinned to project frkiqzufgtcmruycajkp (boozer-dev). Version 0.2.0 adds a separately gated Production target; Production has not been activated. DEV OAuth and live management UAT passed; see the follow-up below.

Both DB setup scripts are review candidates outside automatic migrations. Never run DEV_SETUP.sql on PROD. It denies OAuth-issued bearer tokens direct domain-table and storage-object CRUD through restrictive RLS, keeps the normal app session policies, binds one verified owner and registered OAuth client, and gives a dedicated security-definer gateway access only to existing private RPCs. The private implementation currently explicitly requires postgres; the gateway does not relax those checks. No generic SQL dispatch or caller-supplied environment. The existing approval hash/revision protocol remains procedural human approval, not cryptographic proof that a human saw the preview. For stronger enforcement consider separate in-app approval before PROD.

## Restore DEV and preflight

1. Confirm DEV is active and correct project ref, bound owner, contract version 4, existing grants, RLS (including all storage objects, views and functions), Auth session columns and active Auth hooks. Do not pause Production or incur charges without owner approval.
2. Run current regression SQL and make a backup. Review DEV_SETUP.sql, verify no existing hook would be overwritten, and generate the actual migration using the repository workflow. Verify the migration on DEV with rollback-only tests before applying. Confirm all REST/storage access using OAuth tokens is denied except the narrow gateway.
3. Build the Edge function: with Deno installed, run deno check and deno test, resolve/pin transitive packages and commit the generated deno.lock. The direct dependency versions in deno.json are pinned; lock generation and actual runtime compatibility are release gates.
4. Configure Supabase OAuth Server with a dedicated pre-registered public PKCE client and exact ChatGPT redirect URI from the connector management page. Do not enable DCR. The DEV preview now provides an explicit consent UI at /auth/mcp-consent. Configure this path and the verified DEV preview site URL in Auth settings; allow the exact preview /auth/callback URL for Google sign-in. Existing Google login is the identity mechanism, not the OAuth resource authorization itself. Confirm consent displays scopes, client identity and approved resource, and prevents untrusted redirects and CSRF.
5. The token hook pins aud to the single registered resource and adds a signed client-specific permission claim; use the supported resource-indicator binding or verify authorization/token request resource handling before UAT. Supabase default aud=authenticated is deliberately rejected. Verify normal Google/magic-link login unchanged. Validate exact client id, owner and resource in the gateway before enabling.
6. Populate the singleton binding only from a verified registered client, set enabled=true after the policy tests, with the exact registered callback URI. No custom Edge secrets are needed; the DB rechecks the owner, client, resource, and live OAuth session on every call, including before MCP discovery. No service-role key is used. Deployment must explicitly use verify_jwt=false because the function validates the token itself via Auth getClaims, checks all bound claims and the gateway verifies the Auth session. Confirm unauthenticated requests are challenged and no domain data is accessible. Do not change PROD secrets, settings, project or plugin.

## MCP connector setup after verified DEV deployment

Name: Boozer DEV. Server URL: https://frkiqzufgtcmruycajkp.supabase.co/functions/v1/boozer-mcp. Authentication: OAuth, pre-registered client with PKCE. Discovery metadata is public; no tool invocation or tool discovery is available until the OAuth token and enabled DB binding pass checks. The OAuth flow and audience must be verified before handing over UAT.

## UAT / release gates

- Validate discovery and OAuth in ordinary Chat without Work credits; check unauthenticated, wrong client, owner, audience, issuer, expired and revoked session; normal PWA sign-in; direct REST/storage deny; no generic SQL.
- Read catalog and full analytics, exercise pagination, record lookup and snapshot changes.
- Prepare synthetic DEV draft, correct it with expected revision, read it back, review full preview. Reject stale revision/hash; explicitly approve current revision/hash, commit, verify saved data in DEV UI and exact replay; test duplicate receipt, rollback, wishlist opt-in and management/enrichment. Never import real purchases or copy DEV data to PROD.
- Confirm CI, SDK integration check, SQL negative tests and Auth consent tests. Record exact deployment commit and test results. Prepare a draft PR for review; obtain explicit release approval before merge or Production activation. Production guards must remain fail-closed and activation separately approved.

## DEV UAT follow-up

Live OAuth and ChatGPT transport, analytics, persisted draft create/revise/read, commit and exact replay passed. The analytics filter schema now explicitly lists v4 fields; period filtering uses inclusive from/through. The consent UI is branded and responsive; authorization logic is unchanged. No Production activation is included. Retest updated tool schemas, UI, and purchase import/duplicate paths before release.

## Production candidate (not activated)

The shared TypeScript source resolves exactly two known project URLs; unknown URLs fail closed. Production Edge requires server-side BOOZER_MCP_PROD_ENABLED=true in the Production project only. The Production consent page separately requires BOOZER_MCP_PROD_ENABLED=true and VERCEL_ENV=production; never enable this in Preview. Issuer, resource, origin, claims and gateway environment must match. No request parameter can change the environment. DEV remains enabled only on its exact project. PROD_SETUP.sql is a separate explicit review script, not an automatic migration. It requires the existing prod owner binding and starts with an empty disabled binding. Do not copy DEV owner, client, session, draft or data IDs.

Release sequence (explicit approval required): restore PROD if needed without pausing DEV or incurring charges without approval; verify correct project and contract v4, backup and domain counts, inspect Auth hook configuration and existing grants/RLS; review and test PROD_SETUP in a rollback transaction; apply only reviewed PROD SQL; deploy Edge with Production flag initially off; deploy reviewed main build with consent route disabled until configured; configure separate registered PKCE client with exact new callback, existing site URL and consent path; enable Production flag(s) and the independently verified binding only after tests; connect separate Production app; confirm read-only analytics and normal PWA login, then migrate protocol. Do not switch old protocol until verified. Emergency stop: disable the PROD binding and flags, revoke dedicated OAuth client sessions; keep legacy workflow until cutover verified. Never overwrite another Auth hook. Preserve current PWA site URL and callbacks.

Dedicated read-only GitHub Actions Deno check pins the setup action and Deno version, checks the SDK entrypoint, and produces a dependency lock for review. Commit the reviewed generated lock before Production and enforce frozen resolution thereafter.

## Purchase deep links (Issue #24, candidate v0.2.1)

The Edge adapter adds `purchase_url` to individual rows of ungrouped `query_purchases` and owned purchase results of `get_management_record`. This is presentation metadata, not a stored field or change to backend contract v4; snapshots and merchant product_url are unchanged. No links for aggregates or other record types. The shared helper pins the existing Production domain and the existing DEV preview branch alias. Keep the DEV alias serving the reviewed DEV build before deploying the DEV Edge update; if retiring that branch, first migrate the stable DEV alias and Auth callback allowlist. Do not copy DEV links to PROD. Verify both Google and email redirects, copy action, invalid/foreign IDs and exact MCP detail results in DEV. Separate owner approval gates Production deployment and protocol publication.
