---
Status: approved-scope Phase 3 Step 2 under owner-directed Phase 2 criteria waivers; later steps remain gated
Owner: abdelrahman-elseht
Supersedes: none
Path globs: ["workers/**", "infra/cloudflare/**", "docs/specs/**"]
Topic tags: migration, phase-3, static-publication, r2, performance, analytics
---

# NexTap Phase 3 Execution Specification

> This specification uses the migration program's historical phase numbering. The current three-phase rebuild plan governs sequencing. The later approved PRD and Phase 4.5 owner-service contract supersede historical analytics alternatives here: branch-scoped selections/reports use direct GA4 session summaries, while Cloudflare Web Analytics remains the profile-view source and customer clicks do not invoke a NexTap Worker.

> The [rebuild plan](../REBUILD_EXECUTION_PLAN.md) governs the current work. Use this specification for target behavior and acceptance. Earlier phase sequencing, repository paths, and dated evidence describe the prior implementation.

**Status:** Phase 3 administratively closed by owner direction on 2026-11-22; technical acceptance gaps remain open for final migration recheck. Step 2 authorization was under owner-directed Phase 2 criteria waivers, which are not passes.
**Date:** 2026-11-16
**Parent contract:** [Landing Delivery and Supabase Exit PRD](NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md)

## Purpose

The owner-directed administrative closeout is recorded in the [2026-11-22 Phase 3/4 closeout](../research/PHASE_3_4_OWNER_DIRECTED_CLOSEOUT_20261122.md). It does not change this specification's acceptance criteria. In particular, Phase 3 is technically complete only when every exit row below passes in isolated staging and its evidence is recorded.

Phase 3 replaces request-time profile delivery with complete public output generated from a validated Phase 2 publication candidate. Warm `/b/{slug}` requests must use the static Pages route proven in Phase 0, with no Worker, database query, required JavaScript, or NexTap application-origin request.

The current Next.js/Supabase/Vercel application remains the compatibility and rollback baseline during migration. Use it to verify behavior that must be preserved; it is not the Phase 3 target runtime.

Phase 3 planning may proceed while earlier phases are open. The owner has authorized Phase 3 Step 2 after directing that remaining Phase 2 acceptance gates without full evidence be waived for this entry. This is a criteria change, not a claim that those gaps passed. Step 2 must still meet its own implementation and staging requirements; publication activation, production deployment, and later phase work remain subject to their stated gates.

## Current Entry Status

As of 2026-11-17, Phase 0 and Phase 1 are closed. Phase 2 is closed for Phase 3 Step 2 entry under the owner's directed criteria waivers in the [Phase 2 execution specification](NEXTAP_PHASE_2_EXECUTION_SPEC.md#gate-order); waived items are not passes. Phase 0 was formally closed by the [P0.4 decision review](../research/PHASE_0_P0_4_DECISION_REVIEW.md), with target performance measurements assigned to Phase 3 staging acceptance. The Phase 1 status supersedes the [older Phase 1 closeout report](../research/PHASE_1_CLOSEOUT_STATUS_20261114.md). Phase 3 Step 2 may proceed, subject to its own contract, verification, and staging requirements. This entry authorization does not authorize publication activation, production deployment, or later Phase 3 work that has separate gates.

- **Phase 0:** Closed by the formal P0.4 review. Exit items 1-5 are satisfied under the approved criteria waivers: physical-device and dedicated synthetic active-card evidence were not run and are not passes; profile/media baseline and isolated fixture media, purge, slug-update, static route, and Menu evidence passed within their stated scope. Target TTFB/media-weight measurements remain Phase 3 Step 4 acceptance and are not a Phase 0 blocker. See [Phase 0 decision review](../research/PHASE_0_P0_4_DECISION_REVIEW.md) and [Phase 0 plan](NEXTAP_PHASE_0_EXECUTION_PLAN.md).
- **Phase 1:** Owner-confirmed closed. Do not use the superseded 2026-11-14 closeout status to reopen it. Sentry and RTO/RPO work remains deferred per the owner's direction and is not Phase 3 work.
- **Phase 2:** R2 privacy/metadata integrity passed within the documented scope. Corrected synthetic import/card parity and pinned staging D1 restore passed only for their documented fixtures. The owner waived broader import parity, the full authorization/audit/capability/cross-tenant/stale-revision/idempotency matrix, representative restore coverage beyond the pinned fixture, broader card parity, the public URL boundary where not fully evidenced, the staging-admin journey, and measured RTO 4h/RPO 24h attainment for Phase 3 Step 2 entry. Each waiver is not a passed test or verified result. Phase 2 is closed for this entry by the criteria change; all Phase 3 staging requirements remain. See the [Phase 2 execution specification](NEXTAP_PHASE_2_EXECUTION_SPEC.md#acceptance-evidence) and [dated Phase 2 staging evidence](../research/PHASE_2_STAGING_ADMIN_CARD_VERIFICATION_20261115.md). RTO/RPO work is excluded from this Phase 3 plan.

## Scope

- Generate immutable public HTML and a manifest from one complete, validated Phase 2 candidate.
- Deliver canonical and indefinitely retained historical `/b/{slug}` URLs through static Pages with no redirect response or Function/Worker; a static 200 rewrite may map the route to a nonconflicting extensionless asset when the contact-file sibling path prevents an index-file mapping.
- Deliver verified, content-hashed public media derivatives directly from R2. Prepare derivatives before publication; keep originals, drafts, pending candidate snapshots, and unpublished metadata private, with no request-time media transformation. Phase 3 staging uses the bucket's `r2.dev` hostname; the production `media.nextap.services` hostname is verified in Phase 5 before traffic.
- Render enabled sections in saved order, including FAQ, service or featured-item cards, gallery, and manually authored testimonials.
- Preserve identity/category/tagline, phone and WhatsApp, location and hours, reviews, social links, externally provided payment details and interactive payment behavior, services, gallery, branches, contact files, language direction, and the `/b/{slug}/menu` link contract.
- Validate aggregate profile views and repeat action counts, with monthly owner reports showing daily totals and comparison to the previous month, without changing static view delivery or delaying navigation.
- Prove the parent PRD's functional, accessibility, recovery, and performance acceptance in isolated staging.

## Fixed Contracts

- A profile is generated from a complete publication candidate, never from mutable draft data. A Phase 2 candidate is not public until Phase 3 verifies its HTML and media artifacts.
- A warm `/b/{slug}` request executes no Worker or Pages Function and makes no D1, KV, Supabase, or NexTap application-origin request. Do not require `CF-Cache-Status`, `Age`, or another per-response cache-tier signal. Do not infer a cache hit from `CF-Ray`, matching bodies, or missing logs.
- Historical direct-profile slugs remain static pages for the same business indefinitely and are never reassigned. Every published version updates all canonical and historical paths together, avoiding an extra mobile network round trip. When `has_menu` is true, show a normal `/b/{slug}/menu` link; Menu stays separate and is not called to render the profile.
- Preserve `/b/{slug}/contact.vcf` and `/c/{token}/contact.vcf`. Phase 3 does not take ownership of Phase 4 card lifecycle behavior.
- **Owner decision (2026-12-07): card-token artifacts move into Phase 3.** The publisher writes a static `/c/{token}` copy (and its `contact.vcf`) of the current page for every assigned card as part of the same verified publication, writes the branded unavailable page for unassigned/disabled/unknown tokens, rewrites and purges a single token file on a state change, revalidates token HTML on every online visit, and runs periodic reconciliation of token files against D1. Phase 3 proves this on the selected static store (see Delivery Alternatives). Card management screens, state transitions, batches, history, manufacturing exports, and the 10,000-card workload stay in Phase 4 and call this artifact interface.
- Routine publication and slug changes become visible within five minutes. Takedown becomes visible within one minute. Unpublish/deactivation has an owner-approved maximum stale period of three minutes; verify that limit in staging and do not treat it as the takedown limit.
- Retain the five most recent immutable profile versions per business for immediate content rollback. This does not retain replaced image bytes; those follow the approved cleanup rule below.
- Render all supported sections in saved order with no new product content caps. Core text, links, contact files, and primary actions work without JavaScript. Optional JavaScript must not delay first content and requires its own verified immutable artifact, cache, and rollback contract.
- Profile views use the optional Cloudflare Web Analytics beacon and do not invoke a NexTap Worker or write D1. The approved action/item model is branch-scoped and sends at most one best-effort direct GA4 summary per active profile session. Do not retain NexTap visitor identifiers or per-visitor click records.
- Replacement images remain available until the new publication is verified and active. Then delete replaced bytes, derivatives, and obsolete metadata if no active publication references them. Do not retain replaced bytes in backup generations. A rollback to a snapshot whose image was deleted omits that image and shows the staff member who requested rollback an instruction to request a re-upload.

## Delivery Alternatives

| Decision | Candidate | Trade-off and status |
| --- | --- | --- |
| Historical alias output | Selected: resolve each canonical and historical path to the same static publication with no redirect response. | Old QR/NFC links load the page directly without a redirect request. Update every retained path to the same verified publication and never reassign an old slug. Pages may use a static 200 rewrite to a nonconflicting extensionless asset where filesystem file/directory paths would otherwise collide with the contact-file route. |
| Media delivery | Selected: fetch pre-prepared public derivatives directly from R2, without a media Function or request-time transformation. | Use the staging bucket's `r2.dev` hostname for Phase 3; no separate custom testing domain or production nameserver change is needed. Verify the exact `media.nextap.services` hostname, TLS, cache, and purge behavior in Phase 5 before traffic. |
| Card-token artifact hosting (input to Phase 4) | Proposed: static `/c/{token}` copies per assigned card (see the parent PRD Decision Status). | Staging must show whether the chosen static store can update and purge one file without a full deploy, at 10,000+ files, on the shared hostname with no Worker on the request path. Record measured update-to-visible time. |

The profile HTML route itself is fixed to static Pages delivery. Per-request Worker/database rendering is rejected because it violates the warm-path contract. Publishing only JSON for browser-side assembly is rejected because the PRD requires canonical HTML and core content cannot depend on JavaScript. Cloudflare Web Analytics' optional asynchronous beacon is permitted for profile views; synchronous writes and click-triggered NexTap Worker collection are excluded from the approved analytics target.

**Owner decision (2026-11-18):** preserve direct public R2 delivery. A verified derivative becomes anonymously readable when activation copies it from private staging to the public bucket, before the D1 active-publication pointer changes. D1 and R2 do not share a transaction, so this visibility transition is not atomic; candidate and attempt IDs are not authorization. Originals, drafts, pending candidate snapshots, and unpublished metadata remain private. If an activation process stops after copying derivatives, those objects remain public until a retry reconciles the candidate's stale objects or they are otherwise removed. Do not describe derivatives as active-only readable. The public profile remains inactive until manifest readback and the conditional D1 activation succeed.

## Implementation Sequence

### Step 1: Confirm Gates and Freeze the Delivery Contract

1. Recheck the formal Phase 0, Phase 1, and Phase 2 exit records. Keep implementation blocked while any required gate is open.
2. The planning proposal is direct static Pages delivery: map `/b/{slug}` to the same static publication for the canonical slug and every retained historical slug. Each historical path remains an alias for the same business, is updated together with its canonical path, and returns the page directly without a redirect response. The Pages filesystem cannot represent both a file `b/{slug}` and its sibling `b/{slug}/contact.vcf`; when needed, use a static Pages 200 rewrite from `/b/{slug}` to a nonconflicting extensionless artifact such as `/pages/{slug}`. Verify status, final URL, body identity, and absence of `Location` in a local Pages preview; do not route `/b/*` through Functions/Workers. The warm profile route has no runtime database, Worker, or profile Function dependency. Phase 0's P0.3 route proof supports static Pages delivery and Function bypass for its observed fixture, but does not establish this route mapping or canonical-plus-historical alias behavior. Defer staging evidence until the Phase 0 and Phase 2 entry gates close. **Staging evidence:** store each prepared public derivative under an immutable key bound by the manifest to its exact uploaded byte length, content type, and SHA-256. The owner-approved direct-R2 contract makes a verified derivative anonymously readable as soon as it is copied from private staging to the public bucket, before the active pointer changes; a crash can leave that object public until reconciliation. Keep originals, drafts, pending candidate snapshots, and unpublished metadata private. Clients fetch prepared derivatives directly from the staging bucket's `r2.dev` hostname, with no media Function/Worker or request-time transformation. For mutable Pages URLs, publish new bytes at every canonical and retained historical route path together, then purge/invalidate those stable paths; use short explicit freshness and verify update, rename, unpublish, takedown, stale delivery, and invalidation failure against the five-minute routine/rename, three-minute unpublish/deactivation, and one-minute takedown limits. Do not assume a purge is successful from its API response alone: measure when each route stops serving old bytes and preserve the prior publication if verification fails. Confirm the hash-key shape and invalidation procedure in isolated staging. Do not create a separate testing domain or change production DNS/nameservers for this proof. Verify the production `media.nextap.services` custom hostname, DNS, TLS, cache, and purge behavior in Phase 5 before traffic.
3. Preserve the PRD's distinct freshness deadlines: routine publication and slug updates become visible within five minutes; unpublish/deactivation within three minutes; and takedown within one minute. In staging, record the mutation timestamp and directly observe the affected canonical and historical alias URLs, recording each observation timestamp, status, final URL, and body/version marker. For slug changes, include the new canonical path and every retained alias; for unpublish/deactivation and takedown, observe every affected path until the applicable deadline and confirm the expected inactive/takedown result. These Phase 3 measurements are deferred until the Phase 0 and Phase 2 entry gates pass. Phase 0's fresh-path slug fixture passed within 42 seconds, but is partial route evidence only and does not establish the Phase 3 staging result or a cache-tier HIT. Do not claim a cache hit from response headers, matching bodies, request IDs, or missing Function events.
4. Keep public profile content and primary actions usable without JavaScript. Use JavaScript for product interactions within the profile performance budget. Apply the [script delivery contract](../research/PHASE_1_PHASE_3_JS_DELIVERY_HANDOFF.md) to artifact integrity, caching, and rollback. Do not add a profile-view tracking script.
5. Freeze and verify the public route behavior below against the [Landing Delivery PRD](NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) and [Codebook](../../CODEBOOK.md). Public profile output is generated only from a verified active publication; never expose draft, candidate, or other internal data.

   | Route/state | Required behavior |
   | --- | --- |
   | Canonical `/b/{slug}` | Serve the complete published profile directly as static Pages output. |
   | Historical `/b/{slug}` alias | Serve the same page/publication directly at the retained path, without redirect; aliases remain reserved and are never reassigned. |
   | `/b/{slug}/contact.vcf` | Preserve the established downloadable contact-file contract, generated only from published contact fields. |
   | `/c/{token}/contact.vcf` | Preserve the established token contact-file URL and privacy contract. Card token resolution, lifecycle, and eligibility remain Phase 4 responsibilities. |
   | `/b/{slug}/menu`, `has_menu=true` | Show the normal link to the separate Menu product; profile rendering has no Menu runtime dependency. |
   | `/b/{slug}/menu`, `has_menu=false` | Show no Menu action. |
   | Unknown or invalid slug | Show a branded recovery page with no draft, candidate, or internal data. |
   | Unpublished or inactive page slug | Do not serve a profile; show a branded recovery page with no draft, candidate, or internal data. |

**Phase output:** recorded route, artifact, freshness, and rollback contracts that can be tested before activation.

### Step 2: Generate and Verify the Publication

1. Read one complete, eligible Phase 2 candidate using the existing Phase 2 snapshot shape and serializer; do not create a second content model. Validate its business/page revisions and all media references. Before artifact generation, capture the current active-publication pointer as an activation precondition. Resolve Hero `coverMediaId` and `logoMediaId` against same-business private metadata and bytes. A missing, foreign, or hash-mismatched required Hero asset fails publication and leaves the active version unchanged.
2. Render canonical HTML from the snapshot, with enabled sections in saved order. Prepare responsive public derivatives from private originals before upload, using content-hashed keys. The initial workflow may use manually prepared files; an admin-side browser tool is optional future tooling. Public requests only fetch stored bytes and never compress or transform images. Photos are AVIF first with a browser-made WebP fallback of the same crop and size (owner decision 2026-12-18; see the landing PRD media requirement); a phone downloads exactly one of the two.
3. Create a manifest binding the immutable HTML and each required media derivative to its object key, byte length, content type, and SHA-256. Verify object existence, length, type, hash, and every HTML media reference before activation. Generate contact-file content only from the published contact projection and preserve both established URL forms.
4. Keep the previous publication active if validation, rendering, upload, or verification fails. Because D1 and R2 do not share a transaction, make each step retryable and reconcile incomplete or orphaned artifacts before changing the active publication.
5. At activation, conditionally recheck that the business/page revisions recorded in the candidate and the active-publication pointer captured before artifact generation are still current. Reject a stale or concurrent candidate without changing the live pointer. A retry for the same already-activated candidate is idempotent.
6. Retain the five most recent immutable profile versions per business. After a successful activation, run idempotent replacement cleanup. Never delete an object referenced by an active publication. If a later rollback targets a retained version whose replaced image bytes were deleted, omit that image from output and show the staff member who requested rollback the re-upload instruction in the rollback result. Do not show this message on the public profile.

**Phase boundary:** no candidate becomes public before the HTML and all referenced derivatives pass manifest verification. No failed candidate replaces the current active publication.

**Test order:** Add deterministic renderer, manifest, stale-candidate, competing-publisher, activation-failure, rollback, restore, and cleanup tests first; then test D1/R2 boundaries; then run isolated Cloudflare staging journeys. Use synthetic fixtures and count target coverage only after runnable tests pass against the target implementation, as required by [TESTING](../TESTING.md).

### Step 3: Deliver Complete Static Profiles

1. Publish canonical profile artifacts and every historical alias using the verified static Pages route mapping. Requests must remain outside Function/Worker routes and database bindings, with no redirect response; when required, a static 200 rewrite maps `/b/{slug}` to a nonconflicting extensionless asset while preserving the route URL.
2. Render the existing identity, contact, location, hours, reviews, social, payment, service, gallery, and branch content; preserve interactive payment behavior. Also render saved section order, Hero, contact files, and Menu link state. Service and featured-item CTAs use the Phase 2 validated link contract. Include FAQ and manually authored testimonials without adding content caps.
3. FAQ uses semantic keyboard-operable disclosure markup and works without JavaScript. Horizontal service/item rails use native scrolling and CSS scroll snapping, without automatic rotation or a carousel dependency. Gallery images support touch, keyboard, visible focus, Arabic RTL, and reserved dimensions; non-priority images load lazily.
4. Keep core text and actions usable with JavaScript disabled. A service/item image beside the same visible title and description is decorative and uses empty alternative text. Do not derive alternative text from filenames or object keys. If an image conveys additional meaning, extend and approve the Phase 2 content contract before implementation.
5. Keep testimonials as manually authored content without an implied rating, verification, or review-platform endorsement. A flip-card presentation is optional and is not required for this phase.

**Phase boundary:** profile HTML is complete and usable on its own. Any optional script is separately versioned and cannot become a prerequisite for content or primary actions.

### Step 4: Verify Staging, Performance, and Analytics

1. Test current, historical, unknown, unpublished, inactive, and invalid slugs. Unknown or unavailable profiles show the branded recovery state and reveal no draft or internal data. Test contact VCF paths for valid UTF-8/VCF syntax, published fields only, and suitable attachment/cache headers. Also test Menu link states, payment interactions, and supported media formats. Verify warm `/b/{slug}` delivery with deployed artifact/hash, route configuration/source, and the known Pages Function control route described in the [Phase 0 plan](NEXTAP_PHASE_0_EXECUTION_PLAN.md) in the same tail window. Confirm that the control produces a Function event while the profile request does not; also verify `/b/*` is outside Function routes in the deployed configuration/source. Do not claim a per-response cache hit.
2. Verify routine publication and slug changes become visible within five minutes, unpublish/deactivation within three minutes, and takedown within one minute. Test update, rename, unpublish, takedown, stale delivery, and invalidation failure. A stale lookup value must not keep an inactive or deleted profile live beyond its applicable limit.
3. Test a representative profile and a fully populated optional-section profile with JavaScript enabled and disabled, Arabic RTL and English LTR, and supported viewports. Check keyboard, touch, visible focus, reduced motion where relevant, alt behavior, image dimensions, and saved section order. Verify public derivative requests go directly to the staging R2 `r2.dev` hostname and anonymous requests cannot read private originals, drafts, pending candidates, or unpublished metadata.
4. Measure cold and warm browser runs at 390x844 with Slow 3G and 4x CPU. For each pair, use a fresh browser context with browser cache enabled, request the same URL once cold and immediately again warm; repeat each profile/cache mode ten times in isolated contexts. Report raw samples, run count, medians, and p75 for LCP, FCP, TTFB, and CLS. Record compressed HTML, JavaScript, CSS, fonts, requests through LCP, image bytes before LCP, and image count/bytes after scrolling through the gallery. Include per-resource rows. Record browser-cache state separately from response headers; do not label browser-cache results as CDN hits.
5. Pass the parent PRD budgets: cold LCP p75 <= 5 seconds; warm LCP p75 <= 3 seconds; static HTML TTFB p75 <= 500 ms; compressed HTML <= 15 KB; no more than 15 requests through LCP; and a reviewed mobile cover derivative <= 35 KB. Do not add a separate CSS-byte or section-count cap. Record and optimize CSS as sections grow while preserving all supported content. If a complete valid profile cannot meet the overall budgets, stop for an explicit product decision; do not truncate content or add a new cap.
6. Validate the selected analytics stack in isolated staging. Verify daily profile views from Cloudflare Web Analytics and branch/page action and catalog-item reports from GA4 against controlled sessions. Confirm the combined T1/T2/T3/T4 selection caps (3/10/25/80), item-array reporting, branch cardinality, report delay, quotas, automatic-event-inclusive volume, retention, applicable consent/privacy behavior, and account-specific cost. Inspect that the profile-view path stays static, customer clicks invoke no NexTap Worker, and each active session sends at most one best-effort GA4 summary. If the selected services cannot meet the reporting contract, record the failed evidence and return for an explicit product decision without weakening the static path.
7. Verify that the five most recent immutable profile versions per business remain available for content rollback. Run rollback against retained versions both with available media and with media deleted under the replacement rule.
8. Restore a retained publication in isolated staging and verify its HTML and manifest hashes and each available media hash. Missing media is valid only when its bytes were deleted under the approved replacement policy; restored output must omit that image without a broken reference.

**Phase boundary:** no production routing, DNS, or cutover work. Phase 5 owns those changes.

Before Phase 5 sends production traffic, repeat target-profile performance checks on a representative low-end physical Android device over local mobile data, as required by the parent PRD. This later rollout check does not replace the Phase 3 staging lab report.

## Entry and Exit Gates

| Gate | Pass condition | Observable evidence |
| --- | --- | --- |
| Entry | Phase 0, 1, and 2 are formally closed under their current exit criteria; the route and staging resources are isolated. | Current phase closeout records and verified staging resource identities. |
| Static delivery | Warm `/b/{slug}` serves the verified static Pages artifact without a profile Function/Worker, database, or NexTap application-origin request. | Artifact/hash, route config/source, same-window positive control, no profile Function event, and request results. No cache-tier header required. |
| Freshness | Routine publication and slug changes appear within five minutes; takedown appears within one minute; unpublish/deactivation meets its separately approved stale limit. | Timestamped update, rename, unpublish, takedown, stale-response, and invalidation-failure cases. |
| Publication integrity and retention | Only a fully verified, current candidate activates. Stale or competing candidates cannot replace a newer active version. The five most recent immutable versions remain rollback-capable; deleted media follows the approved omission rule. | Manifest checks, conditional activation and retry/concurrency tests, five-version retention checks, injected failures, and media-aware rollback evidence. |
| Recovery | A retained publication restores from verified HTML and manifest; available media hashes match, and intentionally deleted historical media is omitted without broken references. | Isolated restore artifact with version inventory, HTML/manifest hashes, available-media checks, and a deleted-media fixture. |
| URLs and content | Current, historical, unknown, unpublished, inactive, and invalid slugs have the required behavior. Both contact-file routes, Menu state, payment interactions, profile actions, and every supported section render correctly. | Route matrix; branded recovery-state assertions; contact-file UTF-8, VCF syntax, published-field, and attachment/cache-header checks; content/hash assertions. |
| Private media | Originals, drafts, pending candidates, and unpublished metadata are inaccessible anonymously; verified public derivatives are reachable. | Isolated staging allow/deny requests for each object class, with no private bytes or metadata returned. |
| Accessibility and resilience | Required content/actions work without JavaScript and support keyboard, touch, visible focus, RTL, and LTR. | Browser runs with JavaScript disabled and enabled at supported viewports. |
| Performance | All parent PRD lab budgets pass under the specified profile; resource categories and gallery bytes are reported. | Repeatable cold/warm staging report with per-resource rows, run count, medians, and p75. Phase 5 must also record the required target-profile physical-device result before production traffic. |
| Analytics | Profile views reconcile through Cloudflare Web Analytics; branch/page action and item totals reconcile through GA4; customer clicks do not invoke a NexTap Worker; the direct summary does not block navigation. | Staging event/report reconciliation, per-branch cap and authorization checks, provider quota/retention/cost review, payload/privacy inspection, and request evidence for the static view path. |
| Media replacement | New media is active before old bytes are deleted; active references are protected; cleanup is idempotent and removes replaced bytes from source and retained backups. | Replacement, repeated cleanup, active-reference, and deleted-image rollback evidence. |

Phase 3 is complete only when every exit row passes in isolated staging and its evidence is recorded. A local test, plan, or partial staging result is not a phase pass.

## Risks and Limits

- D1 and R2 do not share a transaction. Verify every artifact before conditionally changing the active pointer; preserve the prior publication and reconcile orphaned objects after partial failure.
- Candidate revisions can become stale or race another publisher. Compare expected revisions and active pointer at activation; reject stale or competing work without replacing newer output.
- A route or invalidation failure can exceed freshness limits. Test those limits with timestamped staging requests; do not infer freshness from cache headers that the Pages route does not expose.
- Public/private media mistakes can expose drafts or original images. Require anonymous denial tests for private objects and metadata before accepting the public derivative path.
- Replaced image bytes are intentionally unavailable to historical rollback. Retain five HTML/manifest versions, omit approved missing images, and show the re-upload instruction only in the staff rollback result.
- Valid content may exceed performance budgets, and the selected analytics services may fail account-specific reporting or privacy acceptance. Stop for owner decisions rather than truncating content or weakening static delivery.

## Open Decisions

- Artifact keys and cache invalidation must be selected and verified in staging. Direct static alias files, direct R2 media delivery using the staging `r2.dev` hostname, and the three-minute unpublish/deactivation stale limit are owner-selected. The production `media.nextap.services` hostname, TLS, cache, and purge check is deferred to the Phase 5 pre-traffic gate.
- Optional JavaScript hosting and its cache/purge/rollback contract remain open unless a necessary interaction cannot be delivered with HTML/CSS. Core profile content and actions must remain script-free.
- GA4 Direct is the approved action/item collection direction and Cloudflare Web Analytics remains the approved view source. Staging must still prove account-specific report usability, delivery, quotas, retention, privacy/consent behavior, and cost; do not claim those platform outcomes before evidence exists.
- There is no separate CSS-byte or section-count cap. Continue reporting CSS bytes and judge styling against the parent PRD's overall performance budgets as sections are added.

## Explicit Non-Goals

- D1-backed editing, authorization, imports, or publication-candidate creation owned by Phase 2.
- Card lifecycle management (assignment, activation/deactivation, batches, history) and manufacturing exports owned by Phase 4. Static card-token artifacts are Phase 3 scope.
- Building the separate Menu product or calling it while rendering profiles.
- Production routes, DNS, canary, or cutover owned by Phase 5.
- Sentry and RTO/RPO work deferred by the owner, new dependencies, broad observability, product content caps, or unrelated polish.

## References

- [Phase 0 execution plan](NEXTAP_PHASE_0_EXECUTION_PLAN.md) and [Phase 0 route decision review](../research/PHASE_0_P0_4_DECISION_REVIEW.md)
- [Phase 1 JavaScript delivery handoff](../research/PHASE_1_PHASE_3_JS_DELIVERY_HANDOFF.md)
- [Phase 2 execution specification](NEXTAP_PHASE_2_EXECUTION_SPEC.md) and [latest Phase 2 staging evidence](../research/PHASE_2_STAGING_ADMIN_CARD_VERIFICATION_20261115.md)
- [CODEBOOK](../../CODEBOOK.md), [DATA_MODEL](../DATA_MODEL.md), and [TESTING](../TESTING.md)
