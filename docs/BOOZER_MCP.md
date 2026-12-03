# Boozer MCP — Issue #18, DEV candidate

## Architecture and status

An isolated Supabase Edge Function uses the official MCP TypeScript SDK v2 (legacy and modern transport supported by the SDK), the existing Supabase Auth OAuth 2.1 server, and one fixed-dispatch database gateway. No generic SQL tool, no service-role key, no changes to the existing Production plugin. The prototype is hard-pinned to project frkiqzufgtcmruycajkp (boozer-dev). Production is deliberately unsupported by this source. DEV has now been restored. Initial rollback-only gateway smoke test passed on live DEV before the following hardening. Full OAuth integration remains gated on dashboard setup and end-to-end testing.

The DB setup is a review candidate outside automatic migrations. Never run on PROD. It denies OAuth-issued bearer tokens direct domain-table and storage-object CRUD through restrictive RLS, keeps the normal app session policies, binds one verified owner and registered OAuth client, and gives a dedicated security-definer gateway access only to existing private RPCs. The private implementation currently explicitly requires postgres; the gateway does not relax those checks. No generic SQL dispatch or caller-supplied environment. The existing approval hash/revision protocol remains procedural human approval, not cryptographic proof that a human saw the preview. For stronger enforcement consider separate in-app approval before PROD.

## Restore DEV and preflight

1. Confirm DEV is active and correct project ref, bound owner, contract version 4, existing grants, RLS (including all storage objects, views and functions), Auth session columns and active Auth hooks. Do not pause Production or incur charges without owner approval.
2. Run current regression SQL and make a backup. Review DEV_SETUP.sql, verify no existing hook would be overwritten, and generate the actual migration using the repository workflow. Verify the migration on DEV with rollback-only tests before applying. Confirm all REST/storage access using OAuth tokens is denied except the narrow gateway.
3. Build the Edge function: with Deno installed, run deno check and deno test, resolve/pin transitive packages and commit the generated deno.lock. The direct dependency versions in deno.json are pinned; lock generation and actual runtime compatibility are release gates.
4. Configure Supabase OAuth Server with a dedicated pre-registered public PKCE client and exact ChatGPT redirect URI from the connector management page. Do not enable DCR. The DEV preview now provides an explicit consent UI at /auth/mcp-consent. Configure this path and the verified DEV preview site URL in Auth settings; allow the exact preview /auth/callback URL for Google sign-in. Existing Google login is the identity mechanism, not the OAuth resource authorization itself. Confirm consent displays scopes, client identity and approved resource, and prevents untrusted redirects and CSRF.
5. The token hook pins aud to the single registered resource and adds a signed client-specific permission claim; use the supported resource-indicator binding or verify authorization/token request resource handling before UAT. Supabase default aud=authenticated is deliberately rejected. Verify normal Google/magic-link login unchanged. Validate exact client id, owner and resource in the gateway before enabling.
6. Populate the singleton binding only from a verified registered client, set enabled=true after the policy tests, with the exact registered callback URI. No custom Edge secrets are needed; the DB rechecks the owner, client, resource, and live OAuth session on every call, including before MCP discovery. No service-role key is used. Deployment must explicitly use verify_jwt=false because the function validates the token itself via Auth getClaims, checks all bound claims and the gateway verifies the Auth session. Confirm unauthenticated requests are challenged and no domain data is accessible. Do not change PROD secrets, settings, project or plugin.

## MCP connector setup after verified DEV deployment

Name: Boozer DEV MCP. Server URL: https://frkiqzufgtcmruycajkp.supabase.co/functions/v1/boozer-mcp. Authentication: OAuth, pre-registered client with PKCE. Discovery metadata is public; no tool invocation or tool discovery is available until the OAuth token and enabled DB binding pass checks. The OAuth flow and audience must be verified before handing over UAT.

## UAT / release gates

- Validate discovery and OAuth in ordinary Chat without Work credits; check unauthenticated, wrong client, owner, audience, issuer, expired and revoked session; normal PWA sign-in; direct REST/storage deny; no generic SQL.
- Read catalog and full analytics, exercise pagination, record lookup and snapshot changes.
- Prepare synthetic DEV draft, correct it with expected revision, read it back, review full preview. Reject stale revision/hash; explicitly approve current revision/hash, commit, verify saved data in DEV UI and exact replay; test duplicate receipt, rollback, wishlist opt-in and management/enrichment. Never import real purchases or copy DEV data to PROD.
- Confirm CI, SDK integration check, SQL negative tests and Auth consent tests. Record exact deployment commit and test results. Only after owner UAT and explicit release approval prepare PR, independently review Production design and migration. Remove DEV-only guards only as part of an approved, separately configured Production implementation.

## DEV UAT follow-up

Live OAuth and ChatGPT transport, analytics, persisted draft create/revise/read, commit and exact replay passed. The analytics filter schema now explicitly lists v4 fields; period filtering uses inclusive from/through. The consent UI is branded and responsive; authorization logic is unchanged. No Production activation is included. Retest updated tool schemas, UI, and purchase import/duplicate paths before release.
