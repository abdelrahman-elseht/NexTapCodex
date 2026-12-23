# Phase 2 D1 Recovery Rehearsal

**Date:** 2026-11-15<br>
**Environment:** staging only<br>
**Status:** current-schema D1 transport and row-count checks passed; RTO/RPO remain unproven

## Run

Exported `nextap-staging-core` (`98f7be19-5ab8-47c3-9e36-f7df99d83089`) without writes, then restored it to a newly created, isolated EEUR scratch D1, `nextap-p2-recovery-20261115-153831` (`0deea609-53e7-41ce-9bd1-2b9b9864cbbf`). The scratch target was supplied through the existing `runD1Workflow` matrix-injection API; the checked-in resource matrix and `nextap-staging-core` were unchanged.

The export used the current migrations `0001` through `0007` and the exact 15-table application allowlist. The data-only SQL artifact was 13,968 bytes with SHA-256 `38e1ef8a3d3b65329dc8dbe6ee3d006242538c3d41caf0a5e082f78dc6d0f613`. Backup command wall time was about 25 seconds; restore command wall time was 56.6 seconds, including migration application and the workflow's schema and row-count checks.

| Table | Source rows | Restored rows |
| --- | ---: | ---: |
| `businesses` | 1 | 1 |
| `business_pages` | 2 | 2 |
| `page_sections` | 3 | 3 |
| `slug_registry` | 3 | 3 |
| `page_publications` | 0 | 0 |
| `media_assets` | 0 | 0 |
| `publication_media` | 0 | 0 |
| `card_batches` | 0 | 0 |
| `cards` | 0 | 0 |
| `card_assignment_history` | 0 | 0 |
| `audit_events` | 6 | 6 |
| `operation_receipts` | 6 | 6 |
| `staff_identities` | 1 | 1 |
| `staff_capabilities` | 7 | 7 |
| `publication_candidates` | 3 | 3 |

Independent readback confirmed all seven migration ledger entries and exact 15-table schema. `PRAGMA foreign_key_check` returned no violations. Source reads reported zero D1 rows written. No source data, R2 bucket, or production resource was changed.

## Limits

This proves a current-schema D1 export/restore and matching row counts for the current synthetic staging dataset. Card, publication, and media tables are empty in that source, so this run is not evidence of those records' parity or media-object recovery. The restore included no R2 inventory or objects.

The measured restore command duration is not an RTO measurement: there was no incident-declaration start time or verified usable-service end condition. A one-off export also does not prove protected backup cadence or RPO. The approved four-hour RTO and 24-hour RPO remain unproven.

The SQL export was held temporarily on F: and removed after verification. The scratch D1 was deleted after evidence capture; its deletion was independently confirmed. The sanitized evidence in this report contains no row payloads or credentials.
