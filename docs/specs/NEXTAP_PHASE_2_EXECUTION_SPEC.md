---
Status: execution-ready; subordinate to the current rebuild plan and approved product contracts
Owner: NexTap rebuild
Supersedes: Historical migration-phase sequencing in this file; no product contract
Path globs: ["apps/**", "workers/**", "docs/**"]
Topic tags: rebuild, phase-2, staff-ui, owner-ui, profile-factory
---

# NexTap Phase 2 Execution Specification

> **Phase authority:** The current rebuild has exactly three execution phases, as defined by the [rebuild plan](../REBUILD_EXECUTION_PLAN.md): Phase 1 local domain/API/runtime and the early Figma-backed profile; Phase 2 complete local interfaces and end-to-end acceptance; Phase 3 hosted staging acceptance and deployment to isolated production resources with synthetic data. Historical migration specifications numbered work differently. Their “Phase 2”, “Phase 3”, “Phase 4.5”, “Phase 4”, and “Phase 5” labels are historical references, not current rebuild sequencing. This specification describes current rebuild Phase 2.
>
> Phase 1 backend contracts are inputs to this phase. The PRD owns product behavior; stories define user outcomes; the owner/staff screen contract defines accepted screen behavior. This document makes the Phase 2 execution scope and local exit evidence actionable. It does not authorize customer-data migration, customer traffic, production DNS changes, or remote deployment before local exit.

## Purpose and user problem

Business owners need a mobile-friendly way to maintain assigned pages and see the customer-facing result while they work. NexTap staff need a broader business/profile factory for creating and operating business pages. Customers need the profile, catalog, and cart to behave as one coherent public session. Phase 2 turns the verified Phase 1 services into complete, accessible local journeys; it does not re-open Phase 1 domain design unless a concrete contract defect blocks a journey.

## Phase 2 session kickoff

A new Phase 2 session should start with this sequence:

1. Read the current [rebuild plan](../REBUILD_EXECUTION_PLAN.md), the [PRD](NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md), [user/admin stories](USER_ADMIN_STORIES.md), [data model](../DATA_MODEL.md), [CODEBOOK](../../CODEBOOK.md), [owner/staff screen contract](../business-owner-staff-screens-design.md), and [TRACEABILITY.md](../implementation/TRACEABILITY.md). Read [Phase 4.5 owner-service spec](NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md) only as a historical-numbered behavioral source; do not inherit its sequencing.
2. Inspect Git status and current implementation before editing. Read `known-issues/INDEX.md` if present. Confirm Phase 1 local checks and binding/API workflows from traceability; use their contracts rather than redoing Figma discovery or rebuilding backend capabilities already present.
3. Inventory each Phase 2 story and required screen below against existing UI, routes, and tests. Update traceability with screen, story, API/domain operation, test, and evidence status as work proceeds.
4. Build and run the app locally using the project’s documented commands and synthetic fixtures. Show the integrated staff, owner, and public journeys with screenshots; incorporate owner feedback while continuing independent work.
5. Meet every local exit gate in this spec. Treat hosted/provider/platform evidence listed under Phase 3 as explicitly unverified until that phase.

## Scope map

| Journey | Phase 2 user-visible scope | Existing Phase 1 contract to consume |
| --- | --- | --- |
| Staff dashboard and profile factory | Business/branch/page discovery; create and configure business pages; staff-assigned plan tier; brand controls with curated palettes and business-type presets (one design with palette tokens, no template library; decided 2026-12-06); profile modules/content; grants; media; preview, publish, schedules; cards/manufacturing; audit and support/recovery surfaces supported by stories. | Staff identity/capabilities, businesses/pages/branches, revisions, media, publication, schedules, cards, audit, recovery APIs. |
| Owner access and workspace | Invitation redemption and login state; role-aware Pages, Quick Actions, Analytics, Management; collaborators where granted; branch/page context; private autosave, conflict handling, preview, whole-page publish. | Exact verified-email invitation, OTP identity mapping, membership, page/capability grants, revision fencing, service entitlement and publication authorization. |
| Owner page and catalog editor | Edit supported content in assigned existing pages/sections; visibility/reorder; catalog categories/products/options/custom fields, copy blank items, link/unlink branch catalogs, price visibility, validation, draft state and publish status. | Page/module assignment, catalog schema, custom-field/options validation, selective catalog publisher and immutable catalog snapshots. |
| Public profile/catalog/cart | One loaded page session for profile, catalog and cart; accessible product/service interactions; reuse catalog payload in-session. The cart is an order form (decided 2026-12-11): order type (delivery, pickup with a pickup time, on-site at a table), customer details, up to 99 of an item per line, add-on and combo choices that point at other catalog items, and a receipt. Reconcile with the latest catalog before sending; delivery and pickup go by WhatsApp, on-site goes to the pager. No stored orders and no payment. | Registered template, publication snapshots, content-addressed catalog, cart/session and branch contracts. |
| Restaurant pager and efficiency | Guest enters a dine-in table number and their name and sends the cart's items as an on-site order; the pager runs on each branch page, or on the main page when the business has no branches; owner/manager connects a device and sends a test ring; optimize Wi-Fi lookup/batch path and change cron cadence. See the [pager and Wi-Fi efficiency spec](NEXTAP_PAGER_WIFI_EFFICIENCY_SPEC.md). | Pager subscription, Web Push, Wi-Fi lead, and scheduled-work contracts in the pager spec. |
| Wi-Fi and Leads | Owner configures an entitled form; customer can submit or explicitly skip; owner/staff see branch-scoped Leads with authorized search, delete, and CSV export. | Independent Wi-Fi entitlement, form and idempotent lead submit, skip semantics, branch-scoped authorization, audit, expiry/retention. |
| Analytics | Branch/page tracking selection, tier limits, report settings, clear unavailable/loading/empty states, export where authorized. | Cloudflare Web Analytics profile views; branch/page GA4 selection and session summary; role-scoped GA4 reporting boundary. |
| URL management | Owner requests a URL change and sees request status; staff review queue can approve/reject and perform authorized canonical rename. | Owner request workflow and staff-only canonical rename with permanent alias preserving existing path identity. |

## Behavioral contracts and invariants

### Identity, scope, and authority

Owner and NexTap staff identities, login audiences, and workspaces remain separate. Owner admission requires an exact invited email identity verified by the identity provider; invitations expire after seven days and redeem atomically once. Canonical email matching lowercases only the domain and does not rewrite provider aliases. Each owner operation checks the verified issuer/subject mapping, active membership, current D1 grants, page/module assignment, business service flag, and expected revisions as applicable; publication rechecks authority immediately before activation. Delegated grants cannot exceed the granting owner’s authority. Staff operations use the staff identity and server-side capability checks; UI visibility is never authorization.

Owners edit supported fields in existing assigned pages and NexTap-created sections. They cannot create/delete pages or sections, change schemas, change canonical slugs, or enable unassigned modules. A URL change is a request for staff review. Only the explicit staff capability can rename a canonical slug; rename reserves the new canonical URL and preserves the former URL as a permanent alias. Failed saves or publication leave the prior saved/active state intact and present an actionable conflict or recovery state.

### Wi-Fi and Leads

The Wi-Fi capture entitlement is independent of business plan, page assignment, and analytics entitlement. New businesses start with owner service and Wi-Fi capture enabled; staff may revoke the independent business entitlement. The Phase 2 UI includes owner setup, visitor form, explicit skip, submit confirmation/error, and permission-scoped Leads. Skip stores no lead and makes no Worker request. Viewing a profile, displaying/copying Wi-Fi details, and displaying/copying a QR make no Worker request. A real submission makes exactly one authorized, idempotent submission request; retry behavior must not create duplicate leads. Keep leads branch/page/form scoped and separate from Analytics. Default and maximum retention is seven days; shorter owner-selected retention is allowed. Search, inspect, delete, and CSV export are permission checked and audited; expired leads are neither shown nor exportable. Never log form values, passwords, or raw submissions.

### Analytics

Tracking choices belong to each branch/page and share a combined cap across supported profile actions and catalog products: T1=3, T2=10, T3=25, T4=80. Stable action IDs are `phone`, `whatsapp`, `vcard`, `directions`, `branch:<index-or-id>`, `social:<platform>`, `pay:<method>`, `reviews`, `catalog`, and `wifi`; available IDs are derived from the current draft page content and visible catalog products. Profile views remain sourced from Cloudflare Web Analytics. Until staging proves usable daily host/path reporting for the account, show views as unavailable; do not invent values. During an active profile session, accumulate selected actions/items locally and send at most one best-effort `profile_session_summary` directly to GA4. Clicks must not call the NexTap Worker or synchronously write D1. Do not send unselected actions/items, visitor identifiers, contact data, raw URLs, or referrers. GA4 account mapping, metric/item schema, quota/cardinality, report delay, consent/privacy, cost, and delivery are Phase 3 staging gates, not claims that delivery is configured.

### Publication, catalog, observability

Dashboard preview and publication use the same registered template and renderer. Saved business content, not demo fixtures, determines the profile. Profile drafts remain partial; publishing requires a business name and a phone or WhatsApp method, and invalid responses identify missing profile sections. Catalog product titles, category names, and descriptions require only the page's primary language; missing translations fall back to that value at render time. Catalog edits use the Phase 1 selective publisher: update only the scoped catalog artifact and required activation reference; preserve hashes for unchanged profile HTML, media, shared assets, and unrelated pages. Owner page publication remains whole-page; catalog-specific changes follow their documented confirmation boundary.

Local failures expose stable request IDs and recoverable states for validation, denied access, stale revisions, upload, save, publish, scheduling, and partial artifact operations. Structured logs and diagnostics are bounded and redacted: no secrets, personal data, visitor identifiers, draft/cart content, Wi-Fi values, passwords, or raw submissions. Mutation audit writes are atomic and retained for 90 days; diagnostic logs are retained no more than seven days. Exercise local health/diagnostic and request-ID behavior. Hosted Sentry setup, alert delivery, and operational dashboards are Phase 3 evidence; they are not configured by this spec.

## Work sequence

1. **Map contracts to UI.** Confirm the Phase 1 API/binding surface and traceability rows. Identify missing screen journeys and any genuine blocking contract gaps; do not silently rewrite established domain behavior for convenience.
2. **Complete staff factory.** Implement the role/capability-gated dashboard and staff flows in the scope map, including business/page/branch context, profile content, grants, preview/publication status, and support states.
3. **Complete owner workspace.** Implement verified-invitation access state, role-aware navigation, page editing with private autosave, branch context, revision conflict handling, analytics, Wi-Fi/Leads, catalog, and URL request journeys.
4. **Complete public interactions.** Keep profile/catalog/cart in one loaded page session, use the shared renderer, and implement customer actions and reconciliation without introducing a click Worker call.
5. **Integrate and review.** Present working local dashboard, owner, and public journeys with screenshots. Apply feedback; review changed files for scope, duplication, errors, type safety, security, and import boundaries.
6. **Run complete local acceptance.** Fix failures and rerun affected checks plus the full project checks and production build. Do not advance to remote deployment with an open local gate.

## Local Phase 2 evidence and exit gates

Record evidence in TRACEABILITY.md. Each story must link to its actual screen, API/domain operation, deterministic test or named manual check, and result.

- **Journeys:** staff can create/configure, preview, and publish a business profile; owner invitation/login, assigned-page editing, autosave/conflict, publish, catalog, analytics, Wi-Fi setup/visitor skip/submit/Leads, and URL request are exercised end to end with synthetic data. Public profile/catalog/cart works in one page session.
- **Viewport and input:** browser evidence at 390×844 and desktop; Arabic RTL and English LTR; keyboard-only primary flows, touch interaction, visible focus, accessible names/states, validation announcements, and screen-reader-relevant semantics. Verify core profile content and primary actions with JavaScript disabled where applicable.
- **Visual evidence:** compare the supplied Figma profile frames and 390×844 output; inspect actual rendered screenshots, responsive behavior, typography/assets/content, and empty, populated, loading, unavailable, denied, error, stale-revision, and recovery states. Keep current screenshots linked in traceability. This is local evidence; it does not claim owner review until shown.
- **Contract boundaries:** deterministic Worker/API tests through local bindings cover authorized and denied roles, cross-business/page scope, invitation exact-email/expiry/single-redemption, grants/revocation, stale revisions, URL alias preservation, Wi-Fi skip=zero calls and submit=one idempotent operation, lead separation/expiry/export bounds, analytics caps and no click Worker request, and catalog-only artifact/hash preservation.
- **Quality:** local full tests, typecheck, lint, architecture/import checks, dependency checks, documentation/story checks, browser/E2E and accessibility checks in project scope, performance/build-budget checks, and fresh production build pass. No unresolved local regression or unexplained skipped check remains. Review all source files above 300 lines; decompose files above 500 lines unless generated/atomic and documented.
- **Operational behavior:** bounded error responses, stable request IDs, redacted logs, atomic audit behavior, 90-day audit and maximum seven-day diagnostics retention, retries/idempotency, and local restore/recovery paths are exercised where applicable.
- **Owner feedback:** show the integrated local dashboard/owner/profile journey and screenshots to the owner. Apply feedback received during the work; record any exact remaining decision and affected screen rather than claiming feedback acceptance without evidence.

Phase 2 exits when all local gates pass. A later hosted-only check must be named as Phase 3; it is not a reason to claim a local failure or to imply the provider is already configured.

## Phase 3-only acceptance (not Phase 2 exit evidence)

The following require hosted environments or account-specific proof and remain Phase 3 gates: Cloudflare resource ownership/isolation and staging/production deployment; R2 custom domain, cache, and purge setup; VAPID secrets; rate-limit binding billing check; pager CPU measurement and real iOS/Android push tests; real protected Resend secret and message delivery; GA4 account/property/event schema, Data API mapping, quotas/cardinality, privacy/consent, delivery, and cost; Cloudflare Web Analytics host/path daily metric proof; hosted Sentry configuration, alerts, and dashboards; CDN freshness within five minutes; target-device and repeated mobile-network performance; and hosted backup/restore/recovery rehearsal. No customer traffic, production DNS change, customer-data migration, or Supabase reconciliation is part of the current three-phase rebuild.

## Historical material

The earlier migration-era version of this file covered D1 migration inventories, interim inactive imports, card reconciliation, private media migration, immutable publication candidates, and candidate analytics architectures. Those details may help interpret dated migration evidence only. Their old phase numbers, sequencing, “provider not selected” language, click-beacon/Worker collector proposals, and migration exit waivers are superseded for current execution. Current analytics and migration boundaries are stated by the PRD and three-phase rebuild plan above; do not treat historical candidate text as an open product choice or a Phase 2 gate.

## References

- [Three-phase rebuild plan](../REBUILD_EXECUTION_PLAN.md)
- [Migration PRD and approved product contracts](NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md)
- [User and admin stories](USER_ADMIN_STORIES.md)
- [Data model](../DATA_MODEL.md)
- [Codebook](../../CODEBOOK.md)
- [Owner/staff screen contract](../business-owner-staff-screens-design.md)
- [Implementation traceability](../implementation/TRACEABILITY.md)
- [Historical-numbered owner-service contract](NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md)
