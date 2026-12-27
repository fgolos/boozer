# Boozer DEV purchase card — MCP Apps PoC (#28)

Stacked on PR #25. The existing authenticated gateway remains the only database path. The DEV-only show_purchase_card tool accepts one verified purchase UUID, calls the existing query_purchases RPC with purchase_ids and limit 1, validates environment/contract/row identity and returns minimal structuredContent plus JSON text fallback. Production exposes no new tool or resource. The versioned static UI resource is associated via _meta.ui.resourceUri and runs in an MCP Apps iframe. It uses no external domains, no credentials, no tools/call, and no mutations. Private fields are inserted with textContent, not HTML. The only action is the host-mediated user click to the exact pinned DEV purchase URL. The layout mirrors PurchaseCard.tsx; item/store navigation, merchant links and linkified notes are deliberately omitted in the first read-only experiment.

References: https://developers.openai.com/plugins/build/app-quickstart and https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx. The existing Deno v2 SDK is retained; no dependency or lockfile change.

## Test gates

- Vitest covers normalized data, exact environment/identity, missing/invalid data, unknown volume, safe text insertion, bridge handshake, ignored non-parent messages, and click-only canonical navigation. Deno check validates actual SDK registration.
- Live UAT remains required: restore DEV without changing PROD or pausing unrelated projects without approval, deploy the reviewed #25 preview under the existing DEV alias, deploy the reviewed DEV Edge function only, refresh the existing DEV plugin connection (do not create a replacement OAuth app), verify tool + UI resource discovery. Use ordinary Chat on Plus and explicit Boozer DEV selection. Verify no Work/Codex credits are needed.
- Read one existing DEV purchase via query_purchases then explicitly call show_purchase_card for its verified UUID. Inspect actual card, text fallback, mobile/desktop and exact link, including after sign-in. No write operation or real purchase import. Unknown UUID must not render a record. If private UI support is unavailable, record BLOCKED and retain text-only read tools.
- Do not publish a new normal DEV protocol version enabling this experimental tool until live host support is verified. Do not deploy to Production without separate decision/review/authorization. Rebase or retarget this stacked PR after #25 is accepted; do not merge it into the #25 release branch prematurely.

## Owner UAT — 2026-12-04

Owner confirmed the native MCP purchase card rendered in ordinary Chat using show_purchase_card, with the expected data and Open in Boozer button; the #24 UAT checklist was completed. The screenshot showed an unwanted vertical scrollbar around the compact card. Candidate UI v0.1.1 removes empty status spacing, measures intrinsic body height rather than viewport-dependent scrollHeight, rounds upward with 2px clearance, reports height only on changes, and preserves overflow for legitimately large content. The UI resource URI is versioned to avoid stale cached markup. Bridge regression covers first render, growth, duplicate resize suppression and click navigation. Visual retest in the real host is required; no Production rollout authorized yet.

## Compact UI v0.1.2 — 2026-12-04

After refresh of the DEV connection, owner confirmed the previous scrollbar fix. Compact layout removes the footer/button and visible DEV label, reduces vertical spacing, and matches PWA navigation: item name → item details; store name → store details; date → exact purchase edit link. Prior colored labels were not links. All three are real accessible anchors, opened on user click through the existing host bridge, using only validated UUIDs and the pinned DEV origin. Notes and dynamic intrinsic sizing remain intact. Resource URI v3 requires a connection refresh. Environment remains in the structured and text result. No new DB calls, schema changes or package release. Visual and link UAT pending for v0.1.2.

## Shared React view v0.2.0

The PWA and MCP use the same PurchaseCardView, stylesheet and formatting helpers. PWA adapter supplies Next Link and current context/range color; MCP adapter renders the same React view with renderToStaticMarkup on the Edge, using existing pinned React versions. The static resource now contains only shared CSS and the bridge; no separate markup or client React bundle. The authenticated result includes rendered markup in structuredContent (text fallback remains data). The iframe reconstructs a restricted DOM tree from inert template content, allowing only known classes and exact internal or stored HTTP(S) links. Item history is fetched through the existing owner-bound query RPC with snapshot-based paging, applying the shared price color formula; incomplete history falls back to neutral. Merchant link restored. Copy link removed from PWA card; date remains a normal link preserving return context. No schema change or Production release. Refresh DEV for resource v4. Visual and navigation UAT required.

## Production release approval — 2026-12-04

Owner accepted DEV shared-card UAT and explicitly authorized release of #24/#28. Generalized the tested server-side view, price history and iframe resource to the authenticated target environment. Distinct resource URIs prevent cached cross-channel UI. PROD tests cover link and color isolation; no domain writes, schema changes or OAuth changes. Version MCP 0.2.4 and canonical skill 0.4.3; package releases preserve current app bindings. Production host UAT after connection refresh remains a separate read-only check.

## Multi-card candidate (#31)

MCP 0.2.5 / resource v6 / canonical protocol 0.4.4. `show_purchase_card` accepts exactly one of `id` or `ids` (1–10 unique verified UUIDs). One owner-bound query for all selected purchases; all requested rows must match exactly, with no truncation, and are restored to requested order. The existing shared view renders each row; iframe sanitizes each card independently and provides count and total from integer cents. Single-card result shape remains unchanged. Missing/foreign/duplicate IDs, inconsistent totals, excessive markup or cross-channel results fail closed. Existing bounded item-history reads remain read-only; no DB migration or new dependency. DEV host UAT required for 1/2/5/10 cards, mobile, links and overflow; no Production rollout authorized yet.

## Shared visual polish (resource v7)

Both environment-specific resources use the 16/14 px shared card with a stretched purchase title link, separate Item details, store and merchant links, and an accessible four-position €/L marker. The iframe allowlist preserves only the new classes and the label on the marker and allowed links. Tool payloads, tier calculation and `ppl_color`, host bridge, MCP server version and protocol version do not change.

After the reviewed commit reaches the permanent DEV host, verify resource v7 in the existing ChatGPT DEV app with 1, 2, 5 and 10 cards. Check markers, totals, narrow layouts, host resizing and separate purchase/Item/Store/merchant links. The local fixture tests the resource but does not substitute for real host UAT or authorize a plugin release.
