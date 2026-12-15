# Phase 2 schema integration tests

Purpose: Verifies append-only Phase 2 migration behavior and persistence invariants against local D1.

Boundary: Tests cover schema and domain persistence only; authenticated HTTP route behavior belongs to the route integration suite.

Important files: `business-brand-and-timezone.test.ts` checks migration backfill/defaults, idempotent row initialization, asset/business boundaries, revision fencing, and atomic audit writes. `brand-image-limit.test.ts` checks that the logo and cover stay outside the tier page image limit and that a logo the page also shows counts once.

Navigation: Parent [integration tests index](../INDEX.md).
