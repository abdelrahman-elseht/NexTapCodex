# Repository scripts

Purpose: Holds local build, validation, export, backup, restore, recovery, and static-serving scripts used by the rebuild workflow.

Package validation entry point: `npm run check:all` runs the canonical pre-review checks and full Vitest suite.

Boundary: Scripts orchestrate tooling and local operations; domain rules and worker routes remain in `workers`.

Important files: `check-architecture.mjs`, `build-site-assets.mjs` (minifies the customer-page site JS and CSS into a copy of the profile assets; used by the static export and `npm run build:site-assets`, which writes `dist/profile-assets`), `check-traceability.mjs`, `check-encoding.mjs` (mojibake and placeholder-run guard for tracked text), `check-bundle-budget.mjs` with `bundle-budget.json`, `check-customer-view.mjs` with `customer-view-baseline.json` (static guard for the bound prototype page under `public/profile-assets/site`; its `escaped-innerhtml` rule uses `site-escape-scan.mjs` to find owner values written into HTML without `SiteEscape.html`, and its `css-vars-defined` rule uses `css-vars-scan.mjs` to find `var(--name)` uses with no definition), `public-cache-policy.mjs`, `local-backup.mjs`, `local-restore.mjs`, `export-local-publication.mjs` (fingerprints prototype-site assets for static export), `serve-static-export.mjs`, `build-browser-media.mjs`, `build-demo-photo-previews.mjs` (sharp; writes `profile-ui/site/demo-photo-previews.ts`, the demo photos' blurred previews), `dev-local-app.mjs` with `local-worker-readiness.mjs` (shared authenticated staff/owner launcher), and `dev-owner-demo.mjs` (isolated, opt-in owner demo launcher), and `build-demo-hosted.mjs` (builds, seeds and checks the open public demo Workers; see `infra/cloudflare/PUBLIC_DEMO.md`), and `demo-pager-keys.mjs` (the deploy workflow's step that makes the public demo's pager push keys once and keeps them on both demo Workers). Both launchers call `local-pager-keys.mjs`, which adds a local pager push key pair to the gitignored `.dev.vars` when none is there, so a fresh clone or codespace can connect pager devices.

Navigation: Parent [repository folder map](../FOLDERS_INDEX.md).
