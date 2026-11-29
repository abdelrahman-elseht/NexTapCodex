# Phase 4.5 Local Support Recovery Rehearsal

**Run window:** 2026-11-20 16:55:00–16:55:34 UTC<br>
**Scope:** Local synthetic tests and a redacted tabletop recovery record. No Worker deployment, live Cloudflare mutation, external notification, production data, or real owner data was used.<br>
**Acceptance:** This is local evidence only. It does not pass Phase 4.5 hosted operations or rollback gates.

## Scenario Record

Synthetic case `case_syn_20261120_01` represents an owner edit available only in Cloudflare D1, followed by a migration-boundary rollback to the compatibility origin. The legacy profile does not receive that D1-only edit automatically. The support operator preserves the D1 reference export, records the missing publication as an incident, and directs authorized staff to re-enter the text and re-upload replaced media when service is restored.

| Record | Synthetic value |
| --- | --- |
| Business/page | `biz_syn_01` / `page_syn_01` |
| Owner identity | `owner_subject_redacted` |
| Operation | `op_syn_recovery_01` |
| Incident | `incident_syn_20261120_01` |
| D1 reference artifact label | `d1-reference-syn-20261120-01.sql` (scenario identifier only; no owner-data artifact was created) |
| Publication before simulated loss | `pub_syn_02` |
| Retained publication used by rollback fixture | `pub_syn_01` |
| Missing media identifier | `media_syn_01` |
| Escalation | `support-level-2`, internal queue only; no message sent |

The sample support record contains only opaque synthetic identifiers and the recovery action. It intentionally excludes owner email, invitation material, access tokens, content payloads, visitor identifiers, and secrets. Escalation is represented as a routing decision, not a delivered notification.

## Commands and Results

Command run from the repository root at `2026-11-20T16:55:00Z`:

```sh
npm test -- --run tests/unit/phase1-d1-restore.test.ts tests/unit/phase3-publication/recovery/recovery.test.ts tests/unit/phase3-publication/recovery/rollback-route.test.ts
```

Vitest completed at `2026-11-20T16:55:06Z` with **3 files passed, 32 tests passed, 1 skipped**. The skipped test requires `RUN_PHASE1_D1_RESTORE=1`; it was not enabled. The backup test uses a mocked Wrangler export and verifies the development target identity, table allowlist, migrations, export timestamp, byte count, and checksum. The recovery tests verify rollback publication behavior, deleted-media omission, re-upload instructions restricted to staff output, and one rollback audit event. They do not perform a real D1 export or connect the independent tests into a deployed support workflow.

The deterministic SQL bytes used by the backup-manifest fixture are `PRAGMA defer_foreign_keys=TRUE;` followed by a newline. Their SHA-256 is `309d1516f5d4f4f792b17106f7b761312f848c634e3028d70e6eb8ed39df7398`. This digest identifies the test fixture bytes, not a retained Cloudflare backup.

## Rehearsal Outcome

| Step | Outcome | Evidence boundary |
| --- | --- | --- |
| Lost owner publication state | Represented in the tabletop case | The local rollback tests cover retained publication recovery and do not simulate the cross-origin traffic switch. |
| Preserve D1 reference data | Backup manifest and checksum behavior passed against mocked Wrangler | No real or local owner-data export was created. The isolated acceptance D1 was reported empty and its Worker is not deployed. |
| Manual text re-entry | Procedure recorded for authorized support/staff after service restoration | No editor workflow was executed. |
| Re-upload replaced image | Rollback tests passed with deleted media omitted and staff re-upload guidance returned | No image was uploaded. |
| Redacted audit/incident record | Synthetic opaque identifiers recorded above | Unit test confirms one `publication.rolled_back` audit event; no hosted log query was run. |
| Support escalation | Routed conceptually to `support-level-2` | No alert destination exists in the observed account evidence and no notification was sent or delivered. |
| Billing | Unverified | The usage endpoint returned HTTP 400 for invalid parameters. The closed zero-balance history record and absent spend policies do not establish workload cost. |

Read-only operations observations supplied with this rehearsal recorded zero observability destinations, zero issue automations, zero webhook destinations, and zero sampled log usage in the 24-hour window against a stated free allowance of 200,000 events/day. These observations do not establish alert delivery or workload cost. They were not re-queried as part of the local test run.

## Remaining Acceptance Evidence

The manual recovery exercise still needs a retained reference artifact containing isolated synthetic owner state, an operator completing the documented re-entry and media upload steps, redacted hosted audit/log inspection, and an acknowledged support runbook. The isolated acceptance Worker is not deployed. Actual alert destination configuration/delivery and account-specific billing or usage remain blocked or unverified. This record does not authorize a production deployment, real owner writes, or a Phase 4.5 acceptance decision.
