# Boozer development rules

Boozer is a private single-user hobby project. Optimize for current UX and simple clean code. Refactor/rewrite freely; do not carry historical baggage, deprecated routes, backward compatibility shims or old interfaces solely because they existed. Preserve user data; back up the database before destructive changes and verify the backup is usable. One development session/PR should deliver one substantial coherent improvement, not artificial micro-phases. Run meaningful automated tests internally and report consolidated results; avoid repeatedly involving the owner in technical checkpoints. Ask only for genuine product decisions, required credentials/configuration, or risky production operations. No production deployment/migration without the owner's approval. Keep documentation aligned with the actual implementation.

For normal ChatGPT purchase import/enrichment, analytics and management use only the released Boozer (Production) app and its bound Production environment. Use Boozer DEV only on explicit DEV selection/request for development, regression and synthetic test operations. Never reuse drafts, approvals, IDs or data across environments, silently fall back, or bypass the fixed tools using direct SQL, raw domain mutations or unrestricted queries in conversational workflows. The shared skill source and independent plugin-channel release procedure are documented in docs/BOOZER_PLUGIN_RELEASE.md. Administrative maintenance is separately authorized.

## Mandatory DEV deployment and acceptance testing

All deployed application testing, including visual, functional, browser, mobile, integration and user acceptance testing, must use the permanent Boozer DEV environment:

https://boozer-dev-fgolos.vercel.app/

Before requesting UAT:

1. Deploy the candidate branch or commit to the permanent DEV environment.
2. Verify the deployed commit SHA and DEV environment binding.
3. Preserve the existing DEV authentication, Supabase and MCP configuration.
4. Provide only the permanent DEV URL for acceptance testing.

Temporary Vercel preview URLs must not be used as substitutes for the permanent DEV environment.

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
