# Staff contract unit tests

Purpose: Verify staff-only capability and domain contract rules added for Phase 2.

Boundary: Tests use synthetic data and do not own worker implementation, schema migrations, or shared UI tests.

Important files: `staff-directory.test.ts` and `export-archived-pages.test.ts`, which verifies static publication excludes archived records.
