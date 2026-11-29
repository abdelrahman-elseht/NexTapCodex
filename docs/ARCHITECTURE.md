---
Status: current target architecture
Owner: NexTap Core engineering
Supersedes: none
Path globs: workers/**, infra/cloudflare/**, docs/ARCHITECTURE.md
Topic tags: cloudflare, architecture, publication, security
---

# Cloudflare target architecture

Status: active rebuild target

The detailed product contract and release acceptance remain in the [migration PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md). This page defines runtime ownership for the clean implementation. It contains no legacy source map.

## Runtime boundaries

### Public profiles and catalogs

- A publication service validates a page snapshot, resolves its registered design, verifies prepared media, generates canonical HTML/CSS and any required feature-scoped JavaScript, builds immutable media derivatives, and records a manifest with integrity hashes.
- Profile HTML and public media are uploaded as static objects and served through Cloudflare Pages/CDN and the approved R2 public-media path.
- Warm `/b/{slug}` reads resolve to static content without Worker, D1, KV, Supabase, or application-origin execution. KV is limited to an explicitly allowed fallback route and can never authorize visibility, slug ownership, or card state.
- Public pages are complete when delivered. Core profile content and primary actions work with JavaScript disabled. Catalog filtering/cart features may use small local JavaScript because their accepted flows require interaction.
- Public caching, invalidation, historical-slug output, deactivation, rollback, and takedown follow the PRD freshness bounds. Publication activates only after every artifact and reference is verified.

### Staff administration

- Staff UI assets are compiled to static files and served by a dedicated Cloudflare Worker with only staff bindings and configuration.
- Cloudflare Access restricts admission to the staff host. The Worker verifies the Access identity and enforces the current D1 staff identity, active status, and capability on every operation.
- The dashboard is the business-profile factory. Staff create business and branch records, set up profile templates/modules, edit drafts, assign cards, inspect preview, publish, operate schedules, manage owner-service grants, and run manufacturing workflows.
- The dashboard's preview and publication use the same profile factory/template implementation. Demo Figma data illustrates a template and never becomes the default business record.

### Owner service

- Owner UI assets and API run on a separate host and Worker, with isolated bindings, secrets, Access audience, and deployment lifecycle.
- Access verifies the invited identity. Application authorization independently verifies issuer/subject mapping, active membership, page grants, capabilities, service enablement, revisions, and module assignment.
- Owner drafts remain private until publication activation. Audit and idempotency records commit atomically with D1-owned mutations. Media stays private until publication verifies the public derivative.
- Catalog/cart prepares a message for business confirmation. It is not Core order state, payment processing, or an inventory reservation.

### Data and object storage

- D1 stores canonical mutable businesses, pages, drafts, aliases, identities/grants, cards, schedules, audit, and publication pointers/manifests as required by the [data model](DATA_MODEL.md).
- R2 private buckets store incoming originals and unpublished source media. R2 public storage contains verified immutable derivatives and publication artifacts.
- KV may accelerate bounded lookup fallback only. It is never authoritative and never changes the public static hot path.
- External object operations do not share a D1 transaction. Use stable operation IDs, integrity manifests, staged uploads, conditional D1 activation, cleanup, and reconciliation for partial failures.
- Menu & Ordering remains a separate system. Core stores the approved link switch and renders `/b/{slug}/menu` without a synchronous Menu API dependency.

## Local, staging, and production parity

- Wrangler is the target local runtime. Local requests use the same Worker entry points and asset bindings as staging, with local D1/R2/KV data and synthetic fixtures.
- Development, staging, and production use one codebase and build artifact. Environment-specific Worker bindings, resource IDs, hostnames, Access applications, and secret values are supplied by configuration.
- Resource inventories must be verified through the authenticated Cloudflare account before reuse. Existing scratch and acceptance resources are not assumed to be clean or production-safe.
- After staging acceptance, provision isolated production resources and deploy the same application release with synthetic test data using environment-specific bindings and credentials. Do not route public DNS or customer traffic. Customer-data import and traffic cutover are follow-up work.

## Source of truth

Use the [migration PRD](specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) for required behavior, the [data model](DATA_MODEL.md) for entities/invariants, the [CODEBOOK](../CODEBOOK.md) for domain terms, the [stories](specs/USER_ADMIN_STORIES.md) for customer/admin outcomes, and the [testing guide](TESTING.md) for evidence. Record material implementation choices in the relevant module and a concise decision entry only when the choice changes a target contract.
