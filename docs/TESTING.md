---
Status: current target testing contract
Owner: NexTap Core engineering
Supersedes: none
Path globs: tests/**, docs/TESTING.md, docs/PHASE_4_5_STAGING_E2E_CHECKLIST.md
Topic tags: testing, cloudflare, staging, performance
---

# Cloudflare rebuild testing and acceptance

The active migration PRD owns acceptance targets. The scenario sources are indexed in [docs/README.md](README.md), including the phase contracts, user/admin stories, and Phase 4.5 staging checklist. This guide defines how the clean implementation gathers evidence. It does not carry over old Next.js/Supabase commands or test-runner configuration.

## Test layers

### Domain and contract tests

- Test business rules, authorization, revisions, URL handling, publication serialization, media manifests, card transitions, catalog/cart reconciliation, schedules, idempotency, and export encoding deterministically.
- Cover success and failure paths, especially revoked/stale identity, cross-business access, revision conflict, duplicate retries, stale aliases, partial R2/D1 failure, and cleanup/recovery.
- Keep test fixtures synthetic and use stable known IDs.

### Worker and binding tests

- Exercise Worker handlers with local D1/R2/KV bindings and real migration files. Verify schema initialization, transactions/batches, conditional activation, storage metadata, cache boundaries, and authorization denies.
- Use the same Wrangler configuration and Worker entry points for local application runs and staging deployments. Never substitute a Next.js API route or a mock-only application runtime for the target boundary test.
- Confirm Pages/Worker route precedence and static asset delivery with a positive control proving a Worker request is observable and a profile request proving zero Worker execution.

### Browser acceptance

- Run browser journeys at mobile 390×844 and desktop widths for staff, owner, public profile, catalog/cart, media/upload, publication, scheduling, cards, and manufacturing flows.
- Test Arabic RTL and English LTR, disabled JavaScript, keyboard and touch access, no-media and populated content, reduced motion, errors, and recovery states.
- Compare the demo profile/catalog browser capture against the supplied Figma file. Test real database-backed preview data through the same factory used for publication. The demo content is illustrative.
- Use Cloudflare-local resources for repeatable application behavior and isolated staging where Access, Pages routing/CDN, account-level bindings, or platform behavior is the acceptance subject.

### Performance and static delivery

Use the PRD budgets and run the 390×844 Slow 3G / 4× CPU profile, plus low-end Android validation. Record exact commit, route, viewport, device/network emulation, bytes, requests, LCP/TTFB, cache context, and test count. Run at least ten paired profile/catalog samples where required by the PRD/checklist.

Verify compressed HTML, first viewport image/font/script bytes, request count through LCP, responsive derivative sizes, cache headers/purge behavior, and catalog first-use/re-entry. Prove that the stable warm profile response is static and does not execute a Worker or query data services. CDN cache indicators alone do not prove that contract.

## Staging and production readiness

- Staging acceptance uses isolated synthetic business, identity, card, and media fixtures. Include documented cleanup/recovery and retain evidence after cleanup.
- Validate backup and restore, publication rollback, slug alias preservation, revocation, card deactivation, takedown, scheduled transitions, retries, and partial-failure reconciliation.
- After staging acceptance, validate the production resource manifest and provision isolated Workers, D1, R2, KV, Pages, Access, and secrets. Deploy the same release and migrations with synthetic data behind Access or unrouted preview endpoints.
- Prove that promotion changes environment bindings, resource IDs, hostnames, Access settings, and secret values through configuration without source or build changes. Do not attach production public DNS or route customer traffic. Source-data migration and cutover are follow-up work.

## Completion evidence

Record exact commands, exit status, tests passed/failed/skipped, deployment identifiers, resource IDs, browser screenshots, performance results, route/Worker invocation evidence, restore and rollback outcome, and unresolved gates. A skipped, unavailable, mocked, or simulated check is not a pass for an external platform gate.
