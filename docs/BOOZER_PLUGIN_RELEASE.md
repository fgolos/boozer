# Boozer plugin release channels

## My Bar protocol 0.6.1 (#90, DEV release 1.1.11, 2027-01-02)

**Boozer DEV only, 00:11 UTC.** With owner approval, uploaded once to the
existing plugin, release `splugrel_6b3840a879f08191a5957ed0caeb260f`.
DEV served `fe4aa3fa981b348c9b20c2788ad2e99ce684dc2e` (#97, same tree as
reviewed `0859dbb`) on `dpl_6rkHAFigtn57NcDn7nsPi9tkq8TN` (Ready, `fra1`).
Two builds from the verified post-refresh `1.1.10` base below were identical.
Only the two manifest versions and rendered skill changed.

| DEV ZIP | Bytes | SHA-256 |
| --- | ---: | --- |
| Upload `1.1.11` | 56,858 | `c04bb39cc67660ff92e5470d61f23612f59085a328ade869aa573ad0e0a27cbe` |
| Fresh export `1.1.11` | 21,672 | `d50728d042bb97f95b7889cd6e8b81aa4e89084e6306d8c1d44f5f164a1cac2c` |

All five installed files matched the candidate: `.app.json`, `plugin.json`,
`agents/openai.yaml` and the 54,961-byte `boozer-dev-protocol` skill exactly;
the legacy manifest [semantically](#build-and-publish). Verified the same
private DEV App, connection and MCP URL, enabled skill and **Allow low-risk
tools (Default)**. No schema changes or tool refresh: all 12 enabled,
9 read-only and only `prepare_import`, `discard_import` and `commit_import`
consequential. Fresh chats loaded `Boozer Protocol (DEV, v0.6.1)` and
returned `dev` results.

[Focused UAT](AI_REGRESSION_SUITE.md#my-bar-cases-90) verified refusals,
verbatim reasons, inline allocations and revised totals. A43 date handling
and A51's explicit Removed offer varied between chats. No commits through
ChatGPT. Production and its plugin remain unchanged pending owner acceptance.

## My Bar protocol 0.6.0 (#90, DEV release 1.1.10, 2027-01-01)

**Published to Boozer DEV only.** The owner accepted iPhone PWA UAT on
`3a24c0b` (#96). Conversational [A42–A51](AI_REGRESSION_SUITE.md#my-bar-cases-90):
six passed, four missed required draft or presentation behavior. The only
commit was owner-approved A45; cleanup was verified. Production remains on plugin `1.1.9`,
protocol `0.5.3`. The skill used for this release (built 2026-12-31) was
"Boozer Protocol (Production, v0.6.0)" (46,586 → 53,363 bytes) and needs MCP
`0.5.0` with migration `20261231_my_bar.sql` (see
[BOOZER_MCP.md](BOOZER_MCP.md) and
[CHATGPT_IMPORT.md](CHATGPT_IMPORT.md#my-bar)). It adds
the My Bar section, import preview v6 (`bar_quantity`), management preview v5
(`add_bottles`, `update_bottle`) and the `bottle` record kind.
`python scripts/build-boozer-plugin.py --check` passes for both channels.

DEV served `3a24c0b` on `dpl_9xfscpb9287bQtLmgh6wzeMQu6dE` (Ready,
`fra1`). Two `--channel dev` builds from that commit (skill last changed
in `31ef0f6`) were identical. Only the two manifest versions and the
rendered DEV skill changed from the installed base.

| DEV artifact | Release ID | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Installed base `1.1.9` | `splugrel_6b2e77cb28b48191ba033c3497f19119` | 18,905 | `9c36b50c34d882dee4b8158283ff99b4a2f1086e01b4226258f950074cc15441` |
| Upload candidate `1.1.10` | — | 55,683 | `97731c6c5a2341dbb10273276b2c239a3dc518730629bf5c27d5eefbbb955906` |
| After Upload new version | `splugrel_6b381328ea5c81919507a072d21fd275` | 21,156 | Files compared in editor; ZIP hash not captured |
| After Refresh tools | `splugrel_6b3814114cdc8191bea59eee5336db41` | 21,151 | `2a7cba955978f06cc5d6e19e25250160daf09dc98ad54a2065490f0d9e3a2385` |

With owner approval, uploaded once to the existing private, enabled DEV
plugin and ran **Refresh tools** once. Both fresh editor exports matched all
five candidate files: `.app.json`, `plugin.json`, `agents/openai.yaml` and
the 53,786-byte `boozer-dev-protocol` skill byte-for-byte,
`.codex-plugin/plugin.json` after key sorting and ignoring empty `keywords`.
The sole App `asdk_app_6b193ba603c08191a8c7bc03f431ef81` remains `ONLY_ME`
at `https://boozer-dev-fgolos.vercel.app/api/mcp`, with the skill enabled.

- **11 → 12 enabled tools.** `get_bar_inventory` is read-only, idempotent
  and non-destructive. Verified its strict `query`, `item_ids`, `status`,
  `limit` and `offset` schema against the deployed handler.
- `get_management_record` adds `bottle` to `kind` and describes it.
  `prepare_import` describes previews v6/v5 and their bounds, with unchanged
  inputs. Removing just the new tool and enum value for comparison reproduced
  all 11 previous input schemas and non-description fields, and the other
  nine definitions in full.
- **Allow low-risk tools (Default)** is unchanged: nine reads and only
  `prepare_import`, `discard_import` and `commit_import` consequential.
  No approval was exercised by the read-only smoke check.
- Channel rendering, 10 packaging tests and 37 focused Vitest tests passed.
  In a fresh normal Chat with Boozer DEV selected, Sources showed
  `boozer-dev-protocol`. The answer gave the exact DEV v0.6.0 heading,
  explained the unknown-date rule for Low → Open and matched the PWA inventory.
  Chat reported `environment: dev`, zero open drafts and zero matching
  purchases (€0, analytics v4). The visible activity summary was not a full
  tool trace. This is a smoke check, not scenario acceptance.

**Production remains gated:** after DEV acceptance and separate owner
approvals, verify a backup, apply the migration and promote the tested server
before building `--channel prod` from its own fresh export. Follow
[Build and publish](#build-and-publish), refresh once and verify the same
tool changes and Production read-only checks. Never reuse the DEV ZIP.

## Scout Production release 1.1.9 (#45, 2026-12-26)

Executed with owner approval after PR #77. The owner approved DEV technical
acceptance, accepted #65 as a non-blocking conversational follow-up, and
configured the Production Scout proxy credentials. The promotion followed the
checklist below.

Prerequisites:

- `dev` tip `e602ae4` (#77) was deployed to DEV
  (`dpl_FoWkCWJShUBm3SEwNhHDBsDTg1QA`), Ready, `fra1`, MCP `0.4.0`; the `dev`
  regression run was green.
- `main..dev` contains no migration or schema change, so the optional Neon
  backup was not taken.
- `SCOUT_SOCKS_USER` and `SCOUT_SOCKS_PASS` exist as Sensitive Production-only
  variables, and the DEV pair stays scoped to branch `dev`. Checked by name
  and target only.

Hosting:

- `main` was fast-forwarded from `7b70887` to `e602ae4`. Production deployment
  `dpl_6nTjqa7bHoh1vyrPTHQfDh1Bec2n` is Ready, target production, ref `main`,
  `regions` `fra1`, aliased to `boozer-app.vercel.app`. `x-vercel-id` confirms
  `fra1`.
- The `Boozer regression`, `DEV before Production` and `Boozer plugin
  channels` workflows on `main` `e602ae4` succeeded.
- Unauthenticated `/api/mcp` returns 401 on both hosts. Production advertises
  resource `https://boozer-app.vercel.app/api/mcp` and its own Neon Auth
  issuer (`ep-icy-dream-…`); DEV still advertises its own (`ep-plain-credit-…`).
  Unauthenticated `/api/scout/search` redirects to `/login`, so no retailer
  call is made.
- Rollback target: `dpl_6TEMoGeQ3x5wm9ddsCDLzoRnFyhe` (`7b70887`, `iad1`,
  MCP `0.2.7`).

Production plugin `plugin_asdk_app_6b1a67233ecc8191a60f84298ce74281`
(display `Boozer`, App `asdk_app_6b1a67233ecc8191a60f84298ce74281`):

| Step | Release | Version | Fresh export SHA-256 | Size |
| --- | --- | --- | --- | --- |
| Before (installed base) | `splugrel_6b2a6640253c81918aa3958ce83e155d` | 1.1.5 | `a7e51dbd0d4947c3ab601e3601d03c2e36a612a049cea999d8692456a9fefc88` | 13,255 B |
| Candidate (`--channel prod`, two identical builds) | — | 1.1.9 | `c866788786c8869c09521ad9343a97526a2360f756837632166c44c6864b008d` | 48,246 B |
| Publication | `splugrel_6b2f84b74c3c81918ff361c65bbda873` | 1.1.9 | `ca9bf3a9c50dd2fcaebf804c91dca13506a7dc6820a8fdd574149f38143845b2` | 18,532 B |
| After Refresh tools | `splugrel_6b2f84e989e48191987ddaaf4adf07b1` | 1.1.9 | `9f6764b933924dae1fa5253827442e7bcada61debd5cf9a8f9d25fce1ecca683` | 18,527 B |

- **Candidate:** against the base, only the two manifest versions and
  SKILL.md changed. The skill is "Boozer Protocol (Production, v0.5.3)" and
  contains no DEV host.
- **Publication:** the plugin stayed PRIVATE and ENABLED, with the same
  required App and the Production MCP URL; the skill is enabled. All four
  export entries are byte-identical to the candidate.
- **After refresh:** the export's only difference is the known
  re-serialization of `.codex-plugin/plugin.json` (empty `keywords` removed).
- **Refresh tools:** run once. 9 tools became 11.
  - Added: `search_offers` and `calculate_order_cost`, both read-only.
  - Changed: only `get_import_context`. It gained the targeted-context
    description and the optional `sections` array (enum `items`, `stores`,
    `categories`, `wishlist`, `aliases`, `history`; 1–6 items); `query` is
    unchanged.
  - The other eight definitions are unchanged.
  - `prepare_import`, `commit_import` and `discard_import` remain
    non-read-only and `is_consequential`.

Plugin permission setting: ChatGPT's per-user setting, not part of the
release. During publication the Production plugin was found on **Allow
all**, while DEV used **Allow low-risk**. Under "Allow all", ChatGPT may skip
its own prompt before consequential tools. The owner was advised to use
"Allow low-risk", and on 2026-12-26 Production read **Allow low-risk**. The
protocol's explicit draft-approval gate applies either way.

### Signed-in Production acceptance (2026-12-26)

The owner ran P01–P05 on GPT-6.2 Sol Instant against this baseline. Results
are in [AI_REGRESSION_SUITE.md](AI_REGRESSION_SUITE.md#production-acceptance-2026-12-26-production-plugin-119-protocol-053).
All five passed: ten read-only MCP calls, environment `prod` throughout, and
no drafts or writes reported.

Hosting and runtime evidence was checked separately from the conversational
reports for the P02 window (10:25:01.586–10:25:10.192 UTC):

- **Verified (CDN request records):** 13 `POST /api/mcp` requests reached
  deployment `dpl_6nTjqa7bHoh1vyrPTHQfDh1Bec2n` between 10:23:29 and
  10:27:07 UTC. All returned 200 in `fra1` with user agent `openai-mcp/1.0.0`;
  one arrived at 10:25:01.314. The records do not show tool names or
  arguments.
- **Proxy fallback:** none reported or logged. A failed proxy makes every
  proxied adapter (Pricelio, Bottlery, SmartAkcija, Prike) return a
  "Residential proxy failed" warning and log `[proxy] … used a direct fetch
  instead`. P02 reported no such warning. Production runtime logs for
  09:35–10:30 UTC, which covers the window, contain no records at all. This
  is consistent with no fallback, but it cannot tell an empty log from an
  uncaptured one. Hobby retains runtime logs for about an hour.
- **Proxy use itself is not directly verified.** Without credentials,
  proxied fetches go direct and produce no warning. Boozer records per-source
  routing (`via: proxy|direct`) only in local diagnostic runs, not on Vercel.
  The indirect evidence is that Bottlery and SmartAkcija, which are expected
  to fail with `access` errors from Vercel without the proxy, returned offers.
  The Production variables exist (checked by name and target).
- **Pricelio Lithuanian catalogue:**
  - The adapter always requests `country=LT`.
  - `assertLithuanianMarket` rejects foreign or unverifiable catalogues as
    an `access` failure before anything is cached.
  - P02's Maxima/Barbora offer from a successful Pricelio result therefore
    passed that check.
  - The upstream request URL itself was not observed.
- **Prike:** counted among the 12 sources reported OK. No per-source
  execution record exists in Production, so this rests on the conversational
  report.

`sections` acceptance: the handler comparison used DEV data (2026-12-25).
Signed-in end-to-end MCP confirmation came from DEV A29 (round 4) and
Production P01. Standalone Scout stays running as the fallback until the
owner confirms retirement after two or three real shopping cycles (#45).

## Scout Production promotion checklist (#45, proposed 2026-12-26)

Executed on 2026-12-26; see the record above. Every step that touches
Production needs the owner's explicit approval. Evidence:
[AI_REGRESSION_SUITE.md](AI_REGRESSION_SUITE.md) (round 4); hosting procedure:
[the DEV deployment runbook](VERCEL_DEV_DEPLOYMENT.md).

| | Production now | After promotion |
| --- | --- | --- |
| Hosting | `main` at `7b70887`, MCP `0.2.7`, region `iad1` | tested `dev` SHA, MCP `0.4.0`, region `fra1` |
| Plugin | `1.1.5`, protocol `0.4.9` | `1.1.9`, protocol `0.5.3` (`--channel prod`) |
| App tools | 9 | 11: adds `search_offers` and `calculate_order_cost`; `get_import_context` gains optional `sections`; the same three confirmation-gated write tools |

Release gates:

1. **Production proxy credentials (blocker).** `SCOUT_SOCKS_USER` and
   `SCOUT_SOCKS_PASS` exist only as DEV values scoped to branch `dev`. The
   owner adds Production values as Sensitive variables scoped to Production
   only (`SCOUT_SOCKS_HOST` optional; see [SCOUT.md](SCOUT.md)). Without them,
   Pricelio, Bottlery and SmartAkcija fail with `access` errors on Vercel.
   Verify names and targets only, never values:
   `vercel api "/v10/projects/boozer/env?decrypt=false" --scope fgolos`.
2. **Acceptance decision.** Server changes are accepted on DEV. The owner
   decides whether the remaining conversational findings (#65) are
   non-blocking (recommended: they are model-dependent, the protocol already
   states the rules, the Scout tools are read-only, and no safety case failed).
   GPT-6.2 Instant is the tested working configuration; Medium did not meet the
   three-fresh-chats criterion.
3. **Optional:** one live parity spot check on DEV comparing the Scout screen
   with `search_offers` for the same query (A25/A26 intent). The automated
   parity tests already pass.
4. **No schema change.** `main..dev` contains no database migration. A Neon
   Production backup is optional but cheap; take it if any doubt remains.

Promotion sequence:

1. Merge the round 4 docs PR. Confirm the `dev` tip is deployed to DEV,
   Ready, in `fra1`, and running MCP `0.4.0`.
2. Fast-forward `main` to that tested SHA. Never merge or force-push:

   ```powershell
   git fetch origin
   git merge-base --is-ancestor origin/main TESTED_SHA   # must succeed
   git push origin TESTED_SHA:main
   ```

3. Verify the Production deployment: Ready, exact SHA, `regions` `fra1`
   (this is the planned move from `iad1`, decided in #50; Neon is in
   `eu-central-1`), the `DEV before Production` and regression workflows
   green, and unauthenticated `/api/mcp` returning 401 with the Production
   resource and issuer while DEV still advertises its own. The installed
   1.1.5 plugin keeps working: MCP `0.4.0` changes no existing tool's required
   input, and the App sees the new tools only after Refresh tools.
4. Obtain a fresh export of the installed Production plugin. Verify that it
   is `1.1.5` with the expected App binding, and compare it with the 1.1.5
   record (`a7e51dbd…`). Build `1.1.9` with `--channel prod` from that export
   twice; the two builds must be identical. Review the candidate as in
   [Build and publish](#build-and-publish).
5. With the owner's approval, upload it as a new version of the same
   Production plugin. Compare a fresh export, then run **Refresh tools**
   once. Verify that there are 11 tools, that only the expected definitions
   changed, and that the three write tools still require confirmation.
6. In a new chat, run owner-approved read-only checks:
   - `get_import_context` with `sections:["wishlist"]` reports `prod`;
   - fresh `search_offers` searches cover Pricelio (Lithuanian catalogue),
     Bottlery, SmartAkcija and Prike without proxy or access warnings, and the
     redirect case returns a warning rather than a cached empty result (#62);
   - one `calculate_order_cost` check;
   - no drafts or writes.
7. Record the IDs, hashes and results here. Keep standalone Scout running as
   the fallback for two or three shopping cycles. Retire it only after the
   owner confirms (#45).

Rollback:

- **Hosting:** use Vercel Instant Rollback to the previous Production
  deployment (`iad1`, MCP `0.2.7`). On Hobby, only one step back is possible.
  Fix forward through `dev`. If the 1.1.9 plugin is already published, roll
  the plugin back too: its skill and refreshed tools refer to the Scout
  tools.
- **Plugin:** versions must increase, so a rollback is a new higher version.
  Rebuild with `--channel prod` from the source and builder at `7b70887`
  (protocol `0.4.9`) on the retained fresh 1.1.9 export, then run Refresh
  tools against the server that is actually deployed.

Final acceptance (#45): the promotion steps above pass, the Production plugin
read-only checks pass, and the owner confirms Scout works through
the shopping cycles before retiring standalone Scout.

## Targeted import context protocol 0.5.3 (#70, DEV release 1.1.9, 2026-12-25)

Superseded on DEV by 1.1.10 (above); kept as the 1.1.9 release record.

**Boozer DEV is on plugin 1.1.9, protocol 0.5.3, MCP server 0.4.0 (deployed
from `24671be`, PR #75) with refreshed App tools. Production stays on plugin
1.1.5, protocol 0.4.9. The `sections` projection is technically accepted on
DEV (UAT round 4 A29, 2026-12-26: one Wishlist-only call, 48 s vs 337 s).
Round 4 is complete (13 runs, see
[AI_REGRESSION_SUITE.md](AI_REGRESSION_SUITE.md)); Production promotion
follows the checklist above.**

UAT round 3 A29 took 337 seconds partly because Wishlist review read the full
`get_import_context` (about 144 KB on DEV: history 90 KB, items 43 KB) and
repeated it after truncation. MCP `0.4.0` adds an optional `sections` argument
(see [BOOZER_MCP.md](BOOZER_MCP.md)); it reduces the payload delivered to
ChatGPT, not database work. Protocol `0.5.3` changes only three lines: the
`get_import_context` contract lists `sections`, Whole-Wishlist review reads
`get_import_context({sections:["wishlist"]})`, and outside imports the
assistant requests only the sections it needs. Imports still read the full
context. No other conversational rules changed. The skill grew from 46,297 to
46,586 bytes.

DEV `1.1.9` was built with `--channel dev` from the 1.1.8 fresh export after
Refresh tools (`d94db58c…`, table below); two builds were identical. Against the base
only both manifests' `version` (`1.1.8` → `1.1.9`) and the skill (DEV rendering
of `v0.5.3`, four changed lines) differ; `.app.json` and `agents/openai.yaml`
are byte-identical.

| ZIP | Bytes | SHA-256 |
| --- | --- | --- |
| Base export (`1.1.8`, after Refresh tools) | 18,813 | `d94db58c6cf4a2c80d6b20bb9954c4ee2a66a047c3e2fedbee5e3d580cb3097e` |
| Upload candidate (`1.1.9`) | 48,839 | `f001e13b220c8eaed27c5c5cdb3047f6492b9aee51f5762aa7d0740a07e6842e` |
| Fresh export after upload (`1.1.9`) | 18,909 | `ce90bab2a3414a397b2d7f067aa06a3cbb742d0feadd00354015d77ccce3684f` |
| Fresh export after Refresh tools (`1.1.9`) | 18,905 | `9c36b50c34d882dee4b8158283ff99b4a2f1086e01b4226258f950074cc15441` |

Publication on 2026-12-25, after owner approval and the squash merges of
PRs #73, #74 and #75 (`dev` at `24671be`):

1. DEV deployment `dpl_APRwsHSdMri841a6xEKzjsHPjguw` serves branch `dev` at
   `24671be` (Ready, `fra1`). Unauthenticated `/api/mcp` returns 401 with the
   DEV protected-resource metadata (resource
   `https://boozer-dev-fgolos.vercel.app/api/mcp`, DEV Neon Auth issuer;
   Production still advertises its own resource and issuer); MCP `0.4.0` is
   the server version in the deployed source.
2. A rebuild from merged `dev` with the same base was byte-identical to the
   candidate. The installed release was still the 1.1.8 post-refresh release
   `splugrel_6b2e6142f1b481919d18d5453d5e802a`, export byte-identical to the
   base above.
3. The ZIP was uploaded through **More actions → Upload new version** on the
   same plugin, creating release `splugrel_6b2e7792ca188191bcdfec75b4e3dea6`
   (`1.1.9`, private, enabled, App
   `asdk_app_6b193ba603c08191a8c7bc03f431ef81` required, skill
   `boozer-dev-protocol`).
4. Its fresh export has the upload's entries: `.app.json`, `plugin.json`,
   `agents/openai.yaml` and the skill (`v0.5.3`, with `sections`)
   byte-identical; `.codex-plugin/plugin.json` is semantically identical
   (re-serialized with an empty `keywords` array). Plugin settings show
   version `1.1.9`, the DEV MCP URL and the skill enabled.
5. **Refresh tools** was run once, creating release
   `splugrel_6b2e77cb28b48191ba033c3497f19119` (still `1.1.9`, private, same
   App; every export entry byte- or semantically identical to the upload).
   The same eleven tools remain, with unchanged permission flags and the same
   three write tools requiring confirmation (`prepare_import`,
   `commit_import`, `discard_import`). The only definition changes are the
   `get_import_context` description and its new optional `sections` property
   (array of `items`, `stores`, `categories`, `wishlist`, `aliases`,
   `history`; 1–6 entries, duplicates rejected); its other input properties and all other tools
   are unchanged.
6. Direct authenticated DEV MCP calls were not made: they need an owner OAuth
   session. Instead the DEV context was read with
   `boozer_import.get_import_context('dev', NULL | 'gin')` in a read-only
   session and fed, as the gateway result, to both the pre-change handler
   (`0e82715`, MCP `0.3.2`) and the merged handler (`24671be`, MCP `0.4.0`)
   through the MCP `tools/call` endpoint; only sizes, hashes and key names
   were kept. Backward compatibility: without `sections` (no arguments,
   `query: null`, `query: "gin"`) the tool result text was byte-identical
   between the two handlers (135,607 bytes and 68,636 bytes, same SHA-256),
   with identical gateway arguments. `sections:["wishlist"]` returned 1,437
   bytes (`environment`, `contract_version`, `wishlist`, identical to the
   default's Wishlist) and forwarded no `sections` to the gateway. Other
   single sections: `history` 85,202, `items` 40,756, `stores` 7,475,
   `categories` 1,016, `aliases` 86. (The earlier 144 KB figure measured
   PostgreSQL's spaced `jsonb` text.) End-to-end confirmation through ChatGPT
   is left to A29 (passed 2026-12-26, see
   [AI_REGRESSION_SUITE.md](AI_REGRESSION_SUITE.md)).
7. The owner ran targeted UAT round 4 on 2026-12-25 and 2026-12-26: 13 runs,
   2 PASS, 6 PASS with observations, 5 FAIL (all Medium non-activation).

## Consolidated protocol 0.5.2 (#65, DEV release 1.1.8, 2026-12-25)

**Superseded by 1.1.9 above. Boozer DEV was on plugin 1.1.8, protocol 0.5.2,
MCP server 0.3.2 (deployed from `0e82715`, PR #72) with refreshed App tools;
targeted UAT round 3 ran on it.**

Protocol `0.5.2` folds the conversational findings of
[UAT round 2](AI_REGRESSION_SUITE.md#uat-round-2-2026-12-24-dev-plugin-117-protocol-051)
into the Retailer offers section, keeping the 0.5.1 search strategy. It
replaces the Adaptive refinement bullet with Efficiency (adaptive `limit`, no
routine 3 × 25 batches, no identical repeats, a bottle-price budget boundary)
and Pages and coverage (no mixing pages across a `snapshot_changed`, restart at
offset 0 or limit the conclusion; coverage, partial extraction, pagination and
discovery kept apart). It also adds:

- identity evidence: no invented ABV, age, size, pack or stock, and visible vs
  inferred photo attributes (A28);
- citations: only returned or verified URLs and sources read, with no decorative
  product photos (A27, A34);
- urgent purchases: verified local time, sales restrictions and hours (A34);
- personalization and value: replacements related to actual purchases,
  product-filtered `query_purchases`, matching identity and volume, no invented
  thresholds, and one reused `get_import_context` (A27, A30, UAT-21);
- order costing: one call per plan, canonical IDs and exact aliases, the
  `minimum_met` and `feasible: null` meanings, and no artificial product search
  for a direct calculation (A41, UAT-28/29).

The skill grew from 43,482 to 46,297 bytes (+6.5%). MCP `0.3.2`, tool schemas, Scout and
the database are unchanged.

Skill discovery (UAT-15): the DEV skill description, `agents/openai.yaml` and
the App binding are correct and specific, so they are unchanged. The MCP server
`instructions` do not mention the protocol skill; any pointer there would be a
server change, so it is tracked with host truncation under #70. Skill loading
by the host is not guaranteed.

DEV `1.1.8` was built with `--channel dev` from a fresh export of the installed
release `splugrel_6b2c0b95f11c8191b6fe08ec2bb18347` (`1.1.7`, byte-identical to
the post-refresh export below); two builds were identical. Against the base
only both manifests' `version` changed (`1.1.7` → `1.1.8`); `.app.json` (App
`asdk_app_6b193ba603c08191a8c7bc03f431ef81`) and `agents/openai.yaml` are
byte-identical, and the skill equals the DEV rendering of the source (`v0.5.2`,
UTF-8 without BOM).

| ZIP | Bytes | SHA-256 |
| --- | --- | --- |
| Base export (`1.1.7`, 2026-12-25) | 17,775 | `655cc17bd8b0579c550fe88f2ccb7f71b6f91f8ff4bf7e20636acb166d4dc0ad` |
| Upload candidate (`1.1.8`) | 48,550 | `b849364df12529a4e33ff7157169bf4f5622439ac157ea0a30650aa428e94a79` |
| Fresh export after upload (`1.1.8`) | 18,817 | `a40aa5c9ee6a8327fbe6c8e9a4e63a32e8a044a445fbcbd1aa2b041bb9b666d6` |
| Fresh export after Refresh tools (`1.1.8`) | 18,813 | `d94db58c6cf4a2c80d6b20bb9954c4ee2a66a047c3e2fedbee5e3d580cb3097e` |

Publication on 2026-12-25, after owner approval and the squash merge of PR #72
as `0e82715`:

1. DEV deployment `dpl_CH76xQfGLxrXEALE3oLTGkde34UC` serves branch `dev` at
   `0e82715` (Ready, `fra1`). Unauthenticated `/api/mcp` returns 401 with the
   DEV protected-resource metadata (resource
   `https://boozer-dev-fgolos.vercel.app/api/mcp`, DEV Neon Auth issuer); MCP
   `0.3.2` is the server version in the deployed source.
2. The installed release was still the base:
   `splugrel_6b2c0b95f11c8191b6fe08ec2bb18347`, `1.1.7`, private, export
   byte-identical to the base above.
3. The ZIP was uploaded through **More actions → Upload new version** on the
   same plugin, creating release `splugrel_6b2e61145f408191ae082fcdc0f5c849`
   (`1.1.8`, private, enabled, App
   `asdk_app_6b193ba603c08191a8c7bc03f431ef81` required, skill
   `boozer-dev-protocol`).
4. Its fresh export has the upload's entries: `.app.json`,
   `agents/openai.yaml` and the skill (`v0.5.2`) byte-identical, both
   manifests `1.1.8`; the export re-serializes `.codex-plugin/plugin.json`
   (an empty `keywords` array). Plugin settings show version `1.1.8`, the
   DEV MCP URL and the skill enabled.
5. **Refresh tools** was run once, creating release
   `splugrel_6b2e6142f1b481919d18d5453d5e802a` (still `1.1.8`, private, same
   App; export semantically identical to the upload). The same eleven tools
   remain, with unchanged permission flags and the same three write tools
   requiring confirmation (`prepare_import`, `commit_import`,
   `discard_import`). Input schemas are unchanged apart from descriptions. The
   only definition changes are the two from MCP `0.3.2`: the
   `calculate_order_cost` description (`minimum_met` means no known minimum
   is violated) and its `retailer_id` parameter description (exact aliases
   resolve to the canonical ID).
6. The owner runs the next targeted UAT.

## Search strategy protocol 0.5.1 (#65, DEV release 1.1.7, 2026-12-23)

Superseded on DEV by 1.1.8 (above); kept as the 1.1.7 release record.

The first conversational UAT of DEV `1.1.6` (GPT-6.2 Sol Instant) failed A26
and A27 and passed A37 with observations
([UAT round 1](AI_REGRESSION_SUITE.md#uat-round-1-2026-12-23-dev-plugin-116-protocol-050)).
The tools behaved correctly; the assistant searched badly. It shortlisted
familiar brands before searching the category, appended descriptors that
retailers omit (Scout keeps only titles containing every query word), accepted
a single-retailer result as the market price and bypassed the cache for an
ordinary "now" question. Protocol `0.5.1` rewrites the Retailer offers search
guidance (Search strategy, Discovery, Adaptive refinement, Cache, Presentation,
Value) without product-specific rules. MCP server `0.3.0`, tool schemas,
Scout and the database are unchanged.

DEV `1.1.7` was built with `--channel dev` from the installed `1.1.6` fresh
export; two builds were identical. Against the base only both manifests'
`version` changed (`1.1.6` → `1.1.7`); `.app.json` (App
`asdk_app_6b193ba603c08191a8c7bc03f431ef81`) and `agents/openai.yaml` are
byte-identical, and the skill equals the DEV rendering of the source
(`v0.5.1`, UTF-8 without BOM).

PRs #64 and #66 were merged into `dev` as `0a23f24`; DEV served that commit
(READY, `fra1`, branch `dev`) with MCP `0.3.0`, an unauthenticated MCP request
returned 401 pointing to the DEV protected-resource metadata and DEV Neon Auth
issuer, and the plugin source, builder and MCP code were unchanged from the
reviewed commit. Before upload the installed plugin was still `1.1.6`
(release `splugrel_6b2bfd9a87c88191a6b19191d576519a`; its skill, App binding and
supporting files matched the base). With owner approval the reviewed ZIP was
uploaded through **More actions → Upload new version**, which published release
`splugrel_6b2c0b52a85c8191bb5a31587cbf183a` (version `1.1.7`, private, same
plugin, App and DEV MCP URL). Its fresh export passed ZIP integrity and all five
entries were byte-identical to the upload. Settings showed version `1.1.7` and
the `boozer-dev-protocol` skill enabled. **Refresh tools** then created release
`splugrel_6b2c0b95f11c8191b6fe08ec2bb18347` (still `1.1.7`); its export differs
from the upload only by omitting the empty `keywords` array in
`.codex-plugin/plugin.json`. The App still lists the same eleven tools (write
`commit_import`, `discard_import`, `prepare_import`; the other eight read-only),
and every tool definition and the App connection, apart from `updated_at`, are
identical to before publication.

| ZIP | Bytes | SHA-256 |
| --- | --- | --- |
| Base export (`1.1.6`) | 17,007 | `693f13dbef28ec19a5872d14383dac721c0e42ca79b157a9a7e6d38f67852f4c` |
| Upload (`1.1.7`) | 45,753 | `aba18712590aa35519736ebf4d4d331d88210139eadeff5d584480351f1a7f8f` |
| Fresh export after upload | 17,779 | `c98fe80d30d1ab8df3bdaca952a0e081a251845a49b02c900eedc0df3b84abcc` |
| Fresh export after Refresh tools | 17,775 | `655cc17bd8b0579c550fe88f2ccb7f71b6f91f8ff4bf7e20636acb166d4dc0ad` |

Next: the owner repeats A26, A27 and A37 in fresh chats with the same model,
then the remaining cases. #45, #48, #62 and #65 stay open until acceptance.

## Scout retailer tools DEV release (#48, 2026-12-23)

Superseded on DEV by 1.1.7 (above); kept as the 1.1.6 release record.

**Boozer DEV was on plugin 1.1.6, protocol 0.5.0, MCP server 0.3.0. Production
stays on plugin 1.1.5, protocol 0.4.9, until DEV acceptance passes and the
owner separately approves a Production release (then `1.1.6` per step 1 below).**
MCP `0.3.0` adds the read-only `search_offers` and `calculate_order_cost` tools
(see [Scout MCP tools](SCOUT.md#mcp-tools)); protocol `0.5.0` adds the
"Retailer offers" section with the owner's shopping guidance. Backend
contracts (context, analytics and management v4, import preview v5) and the
database are unchanged.

The package was built from source `a36969d` (PR #60) with `--channel dev` on
the owner's fresh `1.1.5` export; two builds were identical. PR #63 changed
only Scout source, tests and `docs/SCOUT.md`, not the plugin source, builder,
manifests, MCP schemas or protocol, so the reviewed ZIP was uploaded unchanged
while DEV served `7410ff5` (READY, `fra1`). The owner approved publication of
that exact artifact. Uploading through **More actions → Upload new version**
in the existing plugin's editor published it directly as release
`splugrel_6b2bfd3b719081919b69582fea91e114` (version `1.1.6`, discoverability
private, same App `asdk_app_6b193ba603c08191a8c7bc03f431ef81`).

| ZIP | Bytes | SHA-256 |
| --- | --- | --- |
| Base export (`1.1.5`) | 13,627 | `d2111aa360efe66a644cd26b7dcdf507761b906fe30a8ac44f75703e8d6defff` |
| Upload (`1.1.6`) | 43,600 | `0accee8215ef54c2e7a16482c57287695dea1195cffcc21b23e3c6e0a8ed56d6` |
| Fresh export (`1.1.6`) | 17,007 | `693f13dbef28ec19a5872d14383dac721c0e42ca79b157a9a7e6d38f67852f4c` |

The fresh export passed a ZIP integrity check and has the same five entries as
the upload. `.app.json`, the legacy `plugin.json`, the skill and
`agents/openai.yaml` are byte-identical; `.codex-plugin/plugin.json` differs
only in key order and an added empty `keywords` array. Settings show version
`1.1.6`, the enabled `boozer-dev-protocol` skill with the new home-bar buyer
description and the DEV MCP endpoint. After **Refresh tools** the DEV App lists
eleven tools: write `commit_import`, `discard_import`, `prepare_import`; read
`calculate_order_cost`, `get_import_context`, `get_import_draft`,
`get_management_record`, `list_import_drafts`, `query_purchases`,
`search_offers`, `show_purchase_card`. The nine existing tool definitions are
unchanged since `1.1.5`.

The #62 Amber Drinks fix was accepted on DEV at `7410ff5`: `Jameson` returned
62 offers from other retailers while Amber Drinks reported 0 offers,
`incomplete` and the off-site redirect warning (no HTTP 404); a repeat search
refetched Amber (not cached) while other sources were cached; the Stoli, Torres
and Cross Keys controls still returned their products.

Next: the owner runs A25–A41 in
[the AI regression suite](AI_REGRESSION_SUITE.md#scout-retailer-tools-48-65).
Production uses its own export, build, approval and tool refresh, and needs
the Production Scout proxy variables (`SCOUT_SOCKS_USER`, `SCOUT_SOCKS_PASS`,
optionally `SCOUT_SOCKS_HOST`) checked before promotion.

## Wishlist release (2026-12-22)

**Boozer DEV and Boozer (Production) are both on plugin 1.1.5, protocol 0.4.9.**
New or explicitly revised wishlist notes start with a short shopping summary.
Existing notes, App connections and backend contracts did not change.
The owner published DEV first, then Production after the
[A24 draft and discard check](AI_REGRESSION_SUITE.md#wishlist-notes-2026-12-22).

Both packages used the reviewed source at `c02306dae90508e0bcdb86224f1dcbd07f88e088`
and the unchanged builder. Channel checks and all 10 packaging tests passed.
Two builds per channel produced identical bytes. SHA-256 values below refer to
the private ZIPs, not individual files.

Plugin Creator reported the base releases as DEV `1.1.4`
(`splugrel_6b254d00e9fc8191a4ec177f1b65a08c`) and Production `1.1.2`
(`splugrel_6b255a7bfd0c8191b1b6f5c1f68cb97c`).

| Channel | ZIP | SHA-256 |
| --- | --- | --- |
| DEV | Base export | `cef89dbdf66dea7a09b25114e7bb5cef7758699b6524eb878044959ce5eaf808` |
| DEV | Upload | `e34b681eee010b44b24627fffe043f42821c8cbf69d14e78f030bf6f6054c7e1` |
| DEV | Fresh export | `d2111aa360efe66a644cd26b7dcdf507761b906fe30a8ac44f75703e8d6defff` |
| Production | Base export | `387dda0a99fc7ce4ccae9e08c87263414f6135d065b89c661998cba196269e9c` |
| Production | Upload | `aa193391f5604f706f846d83f0545d7895321721a8838555db6ae2a503a356c2` |
| Production | Fresh export | `a7e51dbd0d4947c3ab601e3601d03c2e36a612a049cea999d8692456a9fefc88` |

Both fresh exports passed ZIP integrity checks. Each contained two manifests,
one App binding and the exact channel skill; DEV also retained its
`agents/openai.yaml`. App and skill bytes matched their respective uploads.
The only manifest value difference was an empty `keywords` array added to the
Production legacy manifest. Settings showed both skills enabled and the
correct separate MCP endpoints. The owner's fresh chat with Boozer selected
reported protocol `0.4.9`, `prod`, analytics contract v4 and zero matches for
a read-only search. Automatic routing without plugin selection was not retested.

## Import completeness release (2026-12-18)

> **Status at release (2026-12-18):** Production backend import preview v5
> and MCP 0.2.7 are deployed. Production plugin `1.1.2` is installed, its
> tools are refreshed, and the owner reports independent read-only acceptance
> passed with protocol `0.4.8`. The release is complete. DEV plugin `1.1.4` is
> installed. Reading the DEV skill
> was reported to fail with `1.1.3`; a fresh chat using `1.1.4` later reported
> reading protocol `0.4.8` successfully. The cause of the earlier failure is
> not established. Previous DEV draft, revision, commit, replay and discard
> tests passed before that reader regression. Production
> OAuth and binding were verified; read-only calls reported 425 purchases.
> The owner reports uninstalling the old Supabase plugins.
> Keep the Supabase service until the Neon recovery path and final cleanup are
> reviewed; do not delete it as part of plugin publishing.

The import-completeness release is protocol 0.4.8, import preview contract
v5 and MCP server 0.2.7; context, analytics and management remain v4. On
2026-12-18 the DEV database migration was applied after a verified DEV backup,
and commit `291a43b137c1f22b2cf4e2e08bf083733a8f13d6` was deployed as
`dpl_GE5a92EkmDrECVngFKZ4BybHtWaw` to the permanent DEV URL. The DEV database
binding and import preview v5 were verified. The 1.1.4 DEV candidate
was built from the current 1.1.3 export (SHA-256
`1f196003fe35a4e0ac8df2032299eeb00e5d832dd49b4fec0effea74683e1549`)
using protocol 0.4.8 at commit `dcc525725a1f4371c51b5f6452a60b7bd9a6b23d`.
Its reproducible SHA-256 is
`b245c94cf19cb1c2b5acd53a426e721d98e7eb63b4e52849b5d77ee285c77bcd`;
the export's App binding and support files were preserved. After the owner
uploaded it, the DEV plugin page displayed version `1.1.4`, one App and one
skill. A fresh chat listed the DEV skill as a source, reported a successful
skill read and used the DEV App for a read-only query that returned environment
`dev`, analytics contract v4 and zero matches for a synthetic purchase ID.
Installed App settings confirmed the permanent DEV MCP endpoint. Its registered
tool descriptions still said v4 until the DEV App's tools were refreshed; the
listing then showed import v5 and the completeness commit gate. A fresh `1.1.4`
export (SHA-256 `cef89dbdf66dea7a09b25114e7bb5cef7758699b6524eb878044959ce5eaf808`)
passed ZIP integrity and had identical skill, App binding and support files to
the candidate. The manifests differed in serialization and an optional empty
`keywords` field.

The owner reported independent conversational DEV acceptance: preview v5
returned eight unresolved findings, rejected revision 1 at commit, and accepted
the explicitly approved revision 3 after unavailable reasons and enrichment.
Read-back confirmed two synthetic purchases and the supplied URLs; all 17
wishlist entries remained. After a verified DEV backup, the two purchases, new
item and store were removed through the DEV app and the existing item's URLs
restored to their pre-test empty values. A post-cleanup backup comparison
confirmed all other public and import records unchanged, with the expected
data-revision increment. The committed draft and receipt remain intact.
This acceptance did not report a replay.

On 2026-12-18, after owner approval, the Production migration was applied to
the verified Neon Production branch after a pre-release backup. The archive was
fully read and its checksum verified, but a full operational restore was not
tested; it excludes OAuth secrets, database roles and external configuration.
PR #43 was merged as `6a7aedba5e6cd5fc6bb8fccf2d2c076ac57b1005`, and
deployment `dpl_8uaLYXaQspWKodtj6RUvs5YE56xd` served the Production alias.
A read-only preview returned contract v5; Production domain fingerprints
matched before and after the migration, and no test purchases or catalog
changes were made. The Production App retained its endpoint; refreshing its
tools exposed the v5 descriptions. Read-only fresh-chat checks returned `prod`
for ordinary Boozer and `dev` for explicit Boozer DEV.

The Production `1.1.2` package was built from the current `1.1.1` export,
preserving its App binding and identities; its reproducible SHA-256 is
`20e6c7a2aabc28b98b89af720d72d825bd9196a5f4393533b6278b70d50c8932`.
ZIP integrity, manifests and protocol `0.4.8` were checked. The installed
plugin settings show version `1.1.2`, the Production endpoint and protocol
`0.4.8`. The owner confirmed tools were refreshed and independent read-only
acceptance passed with protocol `0.4.8`. The installed plugin's fresh export
was not independently compared. MCP 0.2.7 was verified from the deployed source;
an authenticated raw MCP initialize version handshake was not independently
inspected.

## Architecture

One versioned skill source: [SKILL.md](../plugins/boozer-protocol/skills/boozer-protocol/SKILL.md).
It contains the complete reviewed Production protocol and is the canonical shared source.
The build emits Production unchanged and derives DEV with explicit environment guards and a distinct skill name. No duplicate editable business rules.

| Channel | App | Skill | Default |
| --- | --- | --- | --- |
| Stable | Boozer | boozer-protocol | Normal Boozer requests |
| Candidate preview | Boozer DEV | boozer-dev-protocol | Explicit DEV request or deliberate DEV app selection only |

Each channel uses its own App ID, plugin ID, OAuth client, MCP resource, bound owner and database. The previous Supabase-backed plugins are separate, were reported uninstalled and have not been retargeted. After the renames, a Plugin Creator read by exact plugin ID reported version `1.0.0` for both Neon channels and manifest display names `Boozer` and `Boozer DEV`; installation status could not be confirmed. Later checks reported `1.1.0` and the expected App binding for each channel. Recheck current release IDs and App bindings before building or publishing. No environment parameter in the tools, no cross-channel fallback or transfer of draft IDs, approvals, IDs or data. DEV uses synthetic test operations, never real purchase imports. The server independently checks the environment and token; the skill governs intent and review, not the technical authorization boundary.

## Build and publish

1. Review the canonical skill and its source commit; bump the protocol version
   for behavior changes. Check the rendered DEV guard when environment language
   changes. Plugin versions and backend contracts are independent.
   When promoting an accepted DEV release, use its plugin version for
   Production if available and newer than the installed Production version.
   Otherwise, use the next version above both channels for their next
   coordinated release. DEV may run ahead during testing; matching versions
   identify the same protocol, not interchangeable packages or App bindings.
2. Obtain the **complete current release export** for the target channel and
   verify its release ID, version, inventory, manifest and App identity against
   the installed plugin. Preserve supporting files and App-owned configuration;
   never construct a partial base from manifests alone. Keep exports and
   archives private. Do not use a Supabase plugin as the base. When guiding a
   browser download, explicitly ask the owner to click **Save** in the native
   dialog. Use distinct filenames for the base and post-publication exports.
3. From the repository root, with the reviewed source and builder checked out,
   run the following PowerShell commands. Replace the three placeholders with
   the private current export, a strictly greater version, and private output
   paths. Use `--channel prod` and the Production export only for Production.

   ```powershell
   python scripts\build-boozer-plugin.py --check
   python -m unittest discover -s tests -p test_boozer_plugin_channels.py
   python scripts\build-boozer-plugin.py --channel dev --base PRIVATE_DEV_BASE.zip --version NEXT_VERSION --output PRIVATE_DEV_UPDATE.zip
   python scripts\build-boozer-plugin.py --channel dev --base PRIVATE_DEV_BASE.zip --version NEXT_VERSION --output PRIVATE_DEV_UPDATE_REBUILD.zip
   Get-FileHash PRIVATE_DEV_UPDATE.zip, PRIVATE_DEV_UPDATE_REBUILD.zip -Algorithm SHA256
   ```

   Both hashes must match. The builder retains every base entry except the two
   updated manifests and rendered channel skill; it preserves file contents and
   permission attributes, rejects unsafe paths, duplicates and symlinks, and
   writes sorted, uncompressed entries with fixed timestamps. For the same base
   bytes, source and builder, output is reproducible without zlib-version
   dependence. ZIP timestamps, compression and other archive metadata are
   normalized, not preserved. An existing `skills` binding must be `./skills`;
   if absent, it is added. Only when a legacy-only base has no root manifest does
   the existing builder synthesize one, after rejecting unsupported legacy
   fields. Review this migration before publication; an existing root manifest
   is not migrated.
4. Inspect the complete candidate and compare it with the export: verify both
   manifest versions and identity, App bytes and binding, supporting files,
   skill frontmatter, UTF-8, referenced files, ZIP integrity and rendered skill
   equality. Record base release, source commit, any uncommitted builder changes,
   inventory and SHA-256. A changed plugin namespace, App ID, skill name or
   connection is not an implicit migration.
5. Publication requires explicit owner approval, separately for DEV and
   Production. Reconfirm the current target release/version has not changed,
   then upload the reviewed ZIP to that same plugin through its supported
   editor or Plugin Creator, without repointing the existing App. Verify the
   saved version, complete inventory, App binding and rendered skill; compare
   a fresh export where available. No CI job publishes or deploys.
   **Upload new version** in the ChatGPT plugin editor publishes immediately.
   **Refresh tools** creates a new release ID without changing the version, and
   fresh exports re-serialize `.codex-plugin/plugin.json` (key order, an empty
   `keywords` array may appear or disappear), so compare that manifest
   semantically and identify a release by version and content, not ID alone.
6. In a new normal Chat, verify discovery **and reading** of the exact skill,
   then verify the correct connection with a read-only MCP call. Test explicit
   DEV routing, unqualified Boozer defaulting to Production, and synthetic DEV
   draft prepare/revise/approval/commit/replay/cleanup as separately authorized.
   Record UAT and any failures; successful discovery alone is not a pass.
   Only after DEV passes and the owner separately approves, publish the reviewed
   source to Production with its own next version. Never copy a DEV package or
   DEV test data into Production.

- Real Production commit remains a separate explicit approved draft operation. Do not use synthetic purchases in Production. The previously disabled standalone protocol is retained as a rollback/reference until owner decides otherwise.
- At the owner's request, DEV remains available for development and testing:
  the stable DEV hostname is a Vercel Deployment Protection exception, while
  ordinary Preview URLs require Vercel Authentication. The DEV singleton MCP
  binding is enabled, and the PWA and MCP use Google/OAuth authorization.
  See the [DEV deployment runbook](VERCEL_DEV_DEPLOYMENT.md).
- On 2026-12-10, the owner supplied an export of the new DEV plugin. A private
  local `1.1.0` candidate was built from its manifests and the current
  uncommitted source. Its original App binding, version, archive integrity and
  byte-for-byte rendered skill were verified. Three packaging tests and 34
  focused MCP tests passed. At that point the archive had not been published.
  A subsequent read-only Plugin Creator query reported DEV release
  `pluginrel_6b1a98416fa88191b770ee871e9f3a52` at version `1.1.0`;
  its App binding is the expected DEV App. Plugin Creator reported SHA-256
  `00e1aa6c9af3c8f350186c5477d9c9cb80cdadcd263624b694dfaf83fef93630`
  for the returned skill content, matching the local archive's skill. The
  released archive itself was not downloaded for independent byte comparison.
  Separately, limited
  live UAT with the connected `Boozer DEV` app verified
  `get_import_context` (`dev`, contract v4) and one synthetic
  `prepare_import` preview totaling €13.37. Its draft remains open at revision
  1; no commit or other write tool was called. This does not verify the
  full protocol's revise/commit/replay/cleanup paths. After DEV access was
  enabled for ongoing use, a new ChatGPT conversation running protocol 0.4.5
  created a separate synthetic €13.37 server draft and showed its revision 1
  preview. After owner approval, ChatGPT reported successful DEV commit, exact
  replay and one persisted purchase for €13.37. The owner-approved cleanup
  removed the synthetic purchase, item and store through the DEV PWA; counts
  returned to 425, 272 and 65, and the derived test category had no matches.
  ChatGPT subsequently reported a separate create/revise/discard test: the
  preview changed from €13.37 to €13.38 at revision 2, and a final read showed
  `discarded` with empty payload and preview. No purchase was committed.
- A subsequent read-only Plugin Creator check found the Production plugin
  still at version `1.0.0`, current release
  `PluginRelease_91bbfc29002c81919d64e8d67e4d1c44`, bound to the expected
  Neon Production App and containing no skill. A separate local `1.1.0`
  candidate was assembled from the returned manifests and verified against
  the canonical Production skill. The owner subsequently approved and
  published that package via Plugin Creator. The current Production release
  is `pluginrel_6b1ab9c90b488191b78554903f5af1fc`, version `1.1.0`.
  A subsequent Plugin Creator read confirmed the expected Production App
  binding and SHA-256
  `f09d5bf07499b8d67b1e6418171a96cd82c8bbedf3b1c373f60b0005342c986b`
  for the returned UTF-8 skill content, matching the package and local source.
  The published archive was not downloaded for independent byte comparison.
  The returned root manifest matched the package; the legacy manifest retained
  its values but reordered fields and added an empty `keywords` array. The
  component responsible for this transformation was not identified.
  In a new chat started from that plugin, read-only `get_import_context`
  reported `prod` and contract v4; `query_purchases` reported 425 purchases.
  No Production drafts or purchases were created. The published source was
  uncommitted at release time, so no exact source commit is available.

## Release check

The read-only GitHub Actions workflow runs the channel rendering checks on changes to this source/build. Local packaging must also verify current target manifest and existing App binding, compare the actual source and generated artifact, and test that the wrong base archive is rejected. Publishing is deliberately manual and guarded because the existing OAuth App identity must be preserved; no Work/Codex or provider API is required.
