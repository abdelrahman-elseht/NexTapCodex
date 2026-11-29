# Phase 4.5 Owner Service Recovery and Takedown

**Status:** Local operator guidance. Hosted recovery, alert delivery, restore, visibility, timing, cost, and alerts are not accepted or proven.
**Scope:** Synthetic/local support actions and the current Cloudflare Worker admin route contracts. This document does not authorize production deployment or real owner writes. An operator UI is deferred; these contracts are Worker routes only.

## Before Acting

Use this procedure only in an explicitly authorized environment and for the exact business and page under incident. Confirm the operator has an active staff identity and the required business-scoped capability. The admin routes below rely on the Worker staff boundary and D1 staff authorization. Access authentication alone does not establish staff authorization.

Record an incident reference, business ID, page ID where applicable, operator subject, UTC timestamps, current publication ID/version, and mutation operation/request identifiers. Keep owner email, one-time codes, invitation material, Access tokens, draft content, and visitor data out of incident notes and logs. D1 mutation receipts and redacted audit events are the system record for supported mutations. Reuse an idempotency key only for an exact retry of the same request. A changed request requires a new key. On a revision conflict, reread current state before deciding whether to retry.

The approved contract retains D1 audit for 90 days and limits diagnostic log retention to seven days. Do not treat provider logs as the durable incident record.

## Restrict Owner Editing

The local Worker route to disable owner editing is:

```http
PUT /admin/businesses/{businessId}/owner-service
Idempotency-Key: {stable opaque key}
Content-Type: application/json
```

```json
{"enabled":false,"expectedRevision":0}
```

The PUT requires an active staff identity with the global `staff:owner_service:manage` capability. Business-scoped `edit`, global `edit`, and global `delete` grants do not authorize it. The deployment operator provisions or revokes this grant out of band with `node scripts/cloudflare/phase45-owner-service-admin.mjs`, requiring explicit `--subject`, `--operator-subject`, `--reason`, `--remote`, and `--confirm-target 20261127b`. The tool is restricted to `infra/cloudflare/phase4-5-owner-stage-20261127b.wrangler.toml`; it was not run against staging as part of this implementation. Its D1 command trigger records fixed actor `deployment-operator-cli`, target, capability, global scope, reason, and timestamp in `audit_events` atomically with the grant or revocation. The supplied operator subject is explicitly self-asserted in audit details. Wrangler's authenticated D1 credential holder remains the trust root, and the script does not verify that assertion against an Access identity.

`GET /admin/businesses/{businessId}/owner-service` remains readable to active staff with business-scoped `edit` and returns `{enabled,revision}`. Read status through this endpoint before choosing `expectedRevision`, or reread after a conflict. `expectedRevision` is the current `owner_service_settings.grant_revision`, or `0` when no settings row exists. A successful PUT response includes `ok`, `businessId`, `enabled`, and the incremented `revision`. An exact replay returns the recorded result. Reuse of the key with a different request returns `409 idempotency_conflict`; a stale revision returns `409 revision_conflict`. Other observed contract errors include `400 invalid_owner_service_request`, `400 invalid_idempotency_key`, `403 forbidden`, `404 not_found`, and `500 write_failed`.

Disabling the switch denies new owner/editor operations and preserves page data and public delivery. It does not cancel an already accepted publication freshness or takedown deadline. This switch is not a public takedown mechanism.

Revoking `staff:owner_service:manage` blocks future enable/disable requests by that actor. It does not cancel a schedule transition already accepted, consistent with the schedule contract. Use the authenticated GET and the fenced PUT for service status and changes. Do not make an ad hoc D1 edit.

## Urgent Page Takedown

The local Worker route for a page takedown is:

```http
POST /admin/businesses/{businessId}/pages/{pageId}/takedown
Idempotency-Key: {stable opaque key}
Content-Type: application/json
```

```json
{"expectedPublicationId":"current-publication-id","expectedVersion":3}
```

The request requires staff `publish` capability for the business. The current staff business read does not expose `published_publication_id` or publication version, and the approved read path for these values is unresolved. Do not guess values or make an ad hoc D1 edit. For a page with no active publication, the implementation accepts `expectedPublicationId: null` and `expectedVersion: 0`. The Worker verifies the expected state, builds a Pages project with the page omitted, verifies/promotes that project, then marks the D1 page inactive and records a receipt and redacted `publication.taken_down` audit event. Success returns `200` with `{ok:true,businessId,pageId,active:false,status:"delivered"}`. A mismatch returns `409 publication_conflict`; unavailable or failed promotion returns `503 takedown_unavailable` and leaves the D1 page active. Invalid input returns `400 invalid_takedown_request`; missing page returns `404 page_not_found`; authorization failure returns `403 forbidden`.

If Pages promotion succeeds but the following D1 receipt/state write fails, the route can return `500 write_failed` after the public artifact has changed while D1 still describes the page as active. Treat this as an ambiguous partial failure. Verify the actual public route and D1 state through the approved operational process, preserve the same idempotency key for an exact retry, and do not start a second takedown with a new key until the first outcome is reconciled.

Do not report the PRD's one-minute emergency takedown target as an achieved response time. Local route behavior and tests do not establish hosted Pages promotion latency, alerting, or end-to-end visibility timing. Verify the deployed public route through the approved staging check after a takedown. If promotion fails, preserve the incident and escalate through the established internal support channel. No notification delivery guarantee is established.

## Owner Access Loss or Suspected Compromise

The local Worker exposes staff routes for owner invitation administration and recovery. These routes have no operator UI. Each mutation requires an active staff identity with the business-scoped `edit` capability, an `Idempotency-Key`, and the revision fields below. GET invitation listing requires `read` capability.

List up to 100 owner invitations for the business:

```http
GET /admin/businesses/{businessId}/owner-invitations
```

It returns invitation IDs, email addresses, expiry and creation timestamps, and redeemed/revoked flags. It does not expose the service grant revision.

The business read and invitation-list responses do not expose `owner_service_settings.grant_revision` for invitation/membership mutations. Use the approved operational process for those revisions and do not make ad hoc D1 edits. The separate authenticated owner-service GET exposes only the service-switch revision to business-scoped editors.

Issue a seven-day owner invitation. The email must be in the JSON body and the current grant revision is supplied in a header:

```http
POST /admin/businesses/{businessId}/owner-invitations
Idempotency-Key: {stable opaque key}
X-Expected-Grant-Revision: {current integer revision}
Content-Type: application/json
```

```json
{"email":"owner@example.com"}
```

An exact retry with the same actor, key, and request replays its stored result. Reusing the key for a different request returns `409 idempotency_conflict`. A stale revision returns `409 revision_conflict`. The operation advances the grant revision, revokes any outstanding owner invitation to the same canonical email, and sends a new invitation. Delivery failure returns `503 delivery_unavailable` after the mutation has been recorded; reconcile the receipt and invitation state before attempting another operation.

Resend an outstanding, unexpired, unredeemed owner invitation. This revokes the old invitation, creates a replacement with a fresh seven-day expiry, advances the grant revision, and sends it:

```http
POST /admin/businesses/{businessId}/owner-invitations/{invitationId}/resend
Idempotency-Key: {stable opaque key}
X-Expected-Grant-Revision: {current integer revision}
```

The request has no body. Invalid/expired/redeemed/revoked invitation IDs return `404 invitation_invalid`. Revision and idempotency behavior matches invitation issue.

Revoke one active membership:

```http
DELETE /admin/businesses/{businessId}/owner-memberships/{membershipId}
Idempotency-Key: {stable opaque key}
X-Expected-Grant-Revision: {current integer revision}
```

The request has no body. It deactivates the membership, removes its page grants, revokes outstanding invitations for that identity's email in this business, advances the business grant revision, and deactivates the identity if it has no remaining active memberships. A missing/inactive membership returns `404 membership_invalid`.

Reissue access after owner identity loss using:

```http
POST /admin/businesses/{businessId}/owner-recovery
Idempotency-Key: {stable opaque key}
Content-Type: application/json
```

```json
{"identityId":"owner-identity-id","email":"replacement@example.com","replacementEmailVerified":true,"expectedGrantRevisions":{"business-id":4}}
```

`expectedGrantRevisions` must contain exactly every business with an active membership for that identity, including the route's business, with each current integer grant revision. The route checks the identity and active owner memberships, deactivates the old identity and all its memberships, deletes its page grants, revokes its outstanding invitations across those businesses, advances each affected business revision, and creates a seven-day owner invitation to the replacement email for the route's business. The response includes the new invitation ID, expiry, and incremented revisions. A revision mismatch returns `409 revision_conflict`; invalid or inconsistent identity/membership data returns `404 recovery_invalid`. The Worker does not provide a read route for this complete revision map, so use only an approved operational read process.

`replacementEmailVerified: true` is an operator attestation recorded by the route. It is not independent proof that the operator verified mailbox control. NexTap staff must verify the replacement mailbox through the approved human process before calling the route. Re-entry requires a fresh one-time-code admission. For suspected compromise, staff must also manually invalidate prior Access sessions and require a fresh OTP before rebinding. No provider integration in this flow invalidates Access sessions or performs independent mailbox verification. Keep this process from exposing whether an arbitrary email or identity exists.

These mutation routes use stored idempotency receipts, but an email-delivery failure can happen after state changes. Preserve the same key only for an exact retry, inspect the resulting invitation/receipt through the authorized process, and do not assume a `503` means no mutation occurred. Do not use owner-facing `/owner/invitations` routes for operator recovery. Do not perform ad hoc D1 edits as a substitute.

## Publication Rollback and Manual Re-entry

In-target publication rollback and migration-boundary rollback are different operations. The existing staff publication rollback route selects a retained publication for one page and creates a new active publication after verifying available immutable artifacts. Its route is:

```http
POST /admin/businesses/{businessId}/pages/{pageId}/publications/{publicationId}
Idempotency-Key: {stable opaque key}
Content-Type: application/json
```

The body requires the currently expected `expectedPublicationId` (string or `null`) and `expectedVersion` (nonnegative integer). It requires business-scoped staff `publish` capability. A stale current pointer returns `409 publication_conflict`. The handler may return `202` while a Pages operation is pending, `503 rollback_unavailable` if recovery cannot complete, or a delivered result. Polling/resume behavior is tied to the same idempotency key and request fingerprint.

If a retained publication references media bytes deleted under the approved replacement-media policy, rollback omits those missing assets and provides staff-facing re-upload guidance. An authorized editor must upload the needed image again and publish a verified replacement. Do not claim that rollback restores deleted source bytes.

Rollback to the legacy Vercel/Supabase compatibility origin does not reverse-sync owner edits stored only in Cloudflare D1. After the owner service is restored, authorized staff or the owner must manually re-enter missing text/link changes and re-upload replaced images, then publish them through the normal verified flow. The 2026-11-20 tabletop recorded this procedure with synthetic identifiers only. No editor re-entry or image upload was performed during that rehearsal.

## Export, Restore, Media, Alerts, and Cost

`node scripts/cloudflare/phase45-local-recovery-export.mjs` is a pinned isolated-acceptance D1 projector. It reads `CLOUDFLARE_API_TOKEN` from `.env.migration.local`, validates one specific acceptance D1/account/schema/migration set, and writes a private temporary `recovery.json` and `manifest.json`. Its projection includes selected page-section content and operational records, while excluding invitation emails/token hashes, receipts, and media bytes. It is not a complete owner-data backup, hosted restore procedure, or operator export for production. Do not use it to claim backup readiness.

The local recovery helper can verify a synthetic package and restore projected rows into an in-memory test database. There is no supported operator restore command or verified hosted D1 restore procedure for Phase 4.5 in the current evidence. No operator R2/media restore path is verified. Phase 1 backup scripts and controls have separate scope and do not establish Phase 4.5 owner-state restoration.

The 2026-11-20 local rehearsal passed synthetic backup-manifest and publication recovery tests. It created no real owner-data artifact and did not exercise a hosted restore. Dated 2026-11-22 evidence records no delivered alert, a disabled Sentry Cron monitor without an available seat, and billing readback blocked with HTTP 403. Hosted export/restore, alert destination and delivery, and account-specific workload cost remain unverified.

## Evidence and Decision Gaps

- The approved one-minute takedown and three-minute unpublish limits are target requirements. Hosted visibility measurements and alert delivery are outstanding.
- The service-switch route is implemented locally, but the business read response does not expose its current revision. The operational read path needs a stable admin contract.
- The takedown route requires an expected publication pointer and version that the staff business read does not expose. The operational read path needs a stable admin contract.
- The owner invitation, resend, recovery, and membership-revoke Worker routes are local implementation contracts only. Their operational use has no UI and has not been validated in hosted recovery.
- Hosted Phase 4.5 D1 export/restore, R2/media recovery, operator re-entry rehearsal, alert delivery, hosted visibility/timing, and account-specific billing/cost evidence are not complete.
- The local support rehearsal did not exercise the editor or upload workflow, and no owner acknowledgement of a completed manual recovery rehearsal is recorded.

## References

- [Approved Phase 4.5 execution specification](../specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md)
- [Active migration PRD, Phase 4.5 and Phase 5](../specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md)
- [Local support recovery rehearsal, 2026-11-20](../research/PHASE_4_5_LOCAL_SUPPORT_RECOVERY_REHEARSAL_20261120.md)
- [Scheduler, recovery, and alert evidence, 2026-11-22](../research/PHASE_4_5_SCHEDULER_RECOVERY_ALERT_EVIDENCE_20261122.md)
- [Cloudflare setup known issues](../known-issues/cloudflare-setup.md)
- Local fixture exporter (`scripts/cloudflare/phase45-local-recovery-export.mjs`)
