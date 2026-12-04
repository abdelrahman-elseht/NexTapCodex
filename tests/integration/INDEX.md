# Integration tests

Purpose: Verifies cross-module worker flows, D1 persistence, publication, media, owner routes, security, and recovery behavior.

Boundary: These tests exercise integrated local contracts; isolated domain assertions belong in `tests/unit`.

Important files: `phase1-worker-runtime.test.ts`, `phase1-owner-feature-routes.test.ts`, `phase1-publication-races.test.ts`, and the other `phase1-*.test.ts` suites.

Navigation: Parent [tests index](../INDEX.md).
