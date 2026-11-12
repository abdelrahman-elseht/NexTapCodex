# Repository Guidelines

## Navigation

* For architecture, database, or cross-module changes, consult `docs/ARCHITECTURE.md` and only read the related file in it before implementation.
* For NexTap domain terms such as page, publication, slug alias, and card token, consult `CODEBOOK.md`.
* For landing migration work, use `docs/specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md` as the target contract; distinguish its planned architecture from the current source described in `docs/ARCHITECTURE.md`.
* For foundation changes, follow `docs/specs/NEXTAP_ENGINEERING_FOUNDATION_PRD.md`; use `docs/TESTING.md`, `docs/COMPONENTS.md`, `docs/DATA_MODEL.md`, and `docs/specs/USER_ADMIN_STORIES.md` only for their registered scopes. Run `npm run check:docs` after authoritative documentation changes and `npm run check:stories` after story/E2E coverage changes.
* When package manifests or lockfiles change, use `npm run check:dependencies` and `docs/TESTING.md`; never auto-install packages from a hook and treat failed/offline audits as unverified.
* When you resolve a new reusable error or blocker, add its symptom, verified cause, solution, and a regression guard to `docs/KNOWN_ISSUES.md`. If the cause or fix is still uncertain, record it as an open issue and label the uncertainty instead of guessing.
* Use `docs/README.md` to locate relevant specifications and handoffs only when needed.
* Inspect existing patterns before introducing new modules.

## Structure

* `@/*` maps to `src/*`.
* Keep route-specific UI in route `_components/`.
* Keep shared logic in the documented domain folders.
* Place Next.js middleware and instrumentation directly under `src/`.

## Changes & Verification

* Preserve existing functionality and avoid unrelated refactoring.
* For file moves, update imports, aliases, tests, CI paths, and documentation references.
* Run relevant tests based on the changes. For structural or configuration changes, run typecheck, lint, unit tests, and a fresh production build.
* Run browser/E2E tests when modifying user-facing workflows or routes.
* Use UTF-8-safe operations and literal paths for Next.js directories such as `[id]` and `[slug]`.
