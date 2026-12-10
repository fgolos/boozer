# Boozer plugin release channels

> **Current status (2026-12-10):** Boozer and Boozer DEV use separate Neon
> backends and Vercel MCP endpoints. The full protocol version `1.1.0` is
> published in both plugin channels. Production OAuth and binding are verified;
> read-only calls report 425 purchases. DEV draft, revision, commit, replay and
> discard passed. The owner reports uninstalling the old Supabase plugins.
> Keep the Supabase service until the Neon recovery path and final cleanup are
> reviewed; do not delete it as part of plugin publishing.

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

- Edit the canonical skill in GitHub; bump its protocol version for behavior changes. Review the rendered DEV guard if environment language changes. Plugin package versions and backend contracts are independent.
- Read the current **target** plugin source and release ID with Plugin Creator. Assemble a private ZIP containing its exact current root manifest (if present), legacy manifest and App binding, from the verified source; or use the private current-release archive. Never commit App bindings, OAuth credentials, session tokens or private archives to this public repository.
- From the repository root run `python scripts/build-boozer-plugin.py --check` and `python -m unittest discover -s tests -p test_boozer_plugin_channels.py`. Build an overlay ZIP: `python scripts/build-boozer-plugin.py --channel dev --base PRIVATE_DEV_BASE.zip --version NEXT_VERSION --output PRIVATE_DEV_UPDATE.zip` (choose a version strictly greater than that channel's current version). For Production use `--channel prod` and the Production base/version. The builder requires the exact verified Neon App ID for each channel, refuses a mismatched channel manifest or non-increasing version, preserves the App binding and presentation, and adds only the generated skill and updated manifests. Do not use a Supabase plugin as the base.
- Publish to the appropriate Neon plugin with the exact current release ID via Plugin Creator. Do not repoint or delete the old app before verification. Verify the saved source, App identity, rendered skill equality, and direct read-only MCP calls. No CI job publishes or deploys.
- In a new normal Chat test explicit DEV routing, unqualified Boozer defaulting to Production, and synthetic DEV draft prepare/revise/approval/commit/replay/cleanup as appropriate. Record UAT results and exact source commit. Only after DEV passes and owner approves, publish the reviewed source to Production with its own next version. Never copy a DEV package into the Production plugin or copy DEV test data.
- Real Production commit remains a separate explicit approved draft operation. Do not use synthetic purchases in Production. The previously disabled standalone protocol is retained as a rollback/reference until owner decides otherwise.
- At the owner's request, DEV remains available for development and testing:
  Vercel `Require Log In` is off and the DEV singleton MCP binding is enabled.
  The PWA and MCP use their own Google/OAuth authorization.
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
