# Boozer plugin release channels

## Architecture

One versioned skill source: [SKILL.md](../plugins/boozer-protocol/skills/boozer-protocol/SKILL.md).
It contains the complete reviewed Production protocol and is the canonical shared source.
The build emits Production unchanged and derives DEV with explicit environment guards and a distinct skill name. No duplicate editable business rules.

| Channel | App | Skill | Default |
| --- | --- | --- | --- |
| Stable | Boozer Production MCP | boozer-protocol | Normal Boozer requests |
| Preview | Boozer DEV MCP | boozer-dev-protocol | Explicit DEV request or deliberate DEV app selection only |

Each channel retains its own existing App ID, plugin ID, OAuth client, MCP resource, bound owner and database. No environment parameter in the tools, no cross-channel fallback or transfer of draft IDs, approvals, IDs or data. DEV uses synthetic test operations, never real purchase imports. The server independently checks the environment and token; the skill governs intent and review, not the technical authorization boundary.

## Build and publish

- Edit the canonical skill in GitHub; bump its protocol version for behavior changes. Review the rendered DEV guard if environment language changes. Plugin package versions and backend contracts are independent.
- Read the current **target** plugin source and release ID with Plugin Creator. Assemble a private ZIP containing its exact current root manifest (if present), legacy manifest and App binding, from the verified source; or use the private current-release archive. Never commit App bindings, OAuth credentials, session tokens or private archives to this public repository.
- From the repository root run `python scripts/build-boozer-plugin.py --check`. Build an overlay ZIP: `python scripts/build-boozer-plugin.py --channel dev --base PRIVATE_DEV_BASE.zip --version 1.1.0 --output PRIVATE_DEV_UPDATE.zip` (choose a version strictly greater than that channel's current version). For Production use `--channel prod` and the Production base/version. The builder refuses a mismatched channel manifest or non-increasing version, preserves existing App binding and presentation, and adds only the generated skill and updated manifests.
- Publish to the existing target plugin with the exact current release ID via Plugin Creator; do not create a replacement App or OAuth client. Verify the saved source, App identity, rendered skill equality, and direct read-only MCP calls. No CI job publishes or deploys.
- In a new normal Chat test explicit DEV routing, unqualified Boozer defaulting to Production, and synthetic DEV draft prepare/revise/approval/commit/replay/cleanup as appropriate. Record UAT results and exact source commit. Only after DEV passes and owner approves, publish the reviewed source to Production with its own next version. Never copy a DEV package into the Production plugin or copy DEV test data.
- Real Production commit remains a separate explicit approved draft operation. Do not use synthetic purchases in Production. The previously disabled standalone protocol is retained as a rollback/reference until owner decides otherwise.

## Release check

The read-only GitHub Actions workflow runs the channel rendering checks on changes to this source/build. Local packaging must also verify current target manifest and existing App binding, compare the actual source and generated artifact, and test that the wrong base archive is rejected. Publishing is deliberately manual and guarded because the existing OAuth App identity must be preserved; no Work/Codex or provider API is required.
