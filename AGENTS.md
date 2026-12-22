# Boozer development rules

Boozer is a private single-user hobby project. Optimize for current UX and simple clean code. Refactor/rewrite freely; do not carry historical baggage, deprecated routes, backward compatibility shims or old interfaces solely because they existed. Preserve user data; back up the database before destructive changes and verify the backup is usable. One development session/PR should deliver one substantial coherent improvement, not artificial micro-phases. Run meaningful automated tests internally and report consolidated results; avoid repeatedly involving the owner in technical checkpoints. Ask only for genuine product decisions, required credentials/configuration, or risky production operations. No production deployment/migration without the owner's approval. Keep documentation aligned with the actual implementation.

For normal ChatGPT purchase import/enrichment, analytics and management use only the released Boozer (Production) app and its bound Production environment. Use Boozer DEV only on explicit DEV selection/request for development, regression and synthetic test operations. Never reuse drafts, approvals, IDs or data across environments, silently fall back, or bypass the fixed tools using direct SQL, raw domain mutations or unrestricted queries in conversational workflows. The shared skill source and independent plugin-channel release procedure are documented in docs/BOOZER_PLUGIN_RELEASE.md. Administrative maintenance is separately authorized.

## Mandatory DEV deployment and acceptance testing

All deployed application testing, including visual, functional, browser, mobile, integration and user acceptance testing, must use the permanent Boozer DEV environment:

https://boozer-dev-fgolos.vercel.app/

Deployment rules:

1. Use the existing `boozer` Vercel project. Each stable hostname follows its branch tip automatically: `main` serves Production at https://boozer-app.vercel.app/ and the trusted `dev` branch serves DEV at the hostname above. The former `boozer-dev` Vercel project is deleted; never use it.
2. Keep DEV credentials scoped to Git branch `dev`. Project-wide Preview scope may contain non-secret configuration but no DEV credentials; Git Fork Protection must remain enabled. Production credentials and data must never be available to a Preview.
3. Every push to `dev` deploys DEV, so push only reviewed commits and never while a DEV OAuth session, draft or synthetic test is in progress. After each push, verify the DEV deployment's branch, exact commit SHA, Ready status, DEV-only Neon/Auth/MCP configuration and protected deployment URL. Missing configuration must fail closed; never fall back to Production or another branch.
4. DEV before Production: nothing reaches `main` without first being deployed to DEV from `dev`. Promote by fast-forwarding `main` to a tested `dev` commit, so `main` is always an ancestor of `dev`. Never commit directly to `main` or force-push either branch. This includes documentation-only changes, because every `main` push redeploys Production. Production promotion requires explicit owner approval; the `DEV before Production` workflow flags violations after the push.
5. Keep Vercel Authentication on ordinary Preview URLs. Only the stable DEV hostname may be a Vercel Deployment Protection exception; Boozer Google sign-in and MCP OAuth remain required on that hostname.
6. Preserve the existing DEV OAuth client, resource, ChatGPT app binding and authentication identity. A server-only DEV deployment does not authorize a plugin release; protocol or skill changes follow the separately reviewed process in `docs/BOOZER_PLUGIN_RELEASE.md`.
7. Provide only the permanent DEV URL above for acceptance testing. Never substitute a temporary Preview URL for deployed UAT.

Follow [the DEV deployment runbook](docs/VERCEL_DEV_DEPLOYMENT.md) for variable scoping, DEV deployment, Production promotion and rollback.

If DEV deployment is unavailable, report the blocker rather than switching to another environment.

Local automated tests, linting, type checking and build validation remain permitted.

Production deployment and testing against Production data require explicit owner approval.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
