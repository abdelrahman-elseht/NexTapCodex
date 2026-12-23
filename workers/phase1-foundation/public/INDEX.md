# Worker public assets

Purpose: Holds authored static assets served by the Phase 1 foundation worker.

Boundary: Generated browser-media encoder output is intentionally excluded from this index; authored profile assets remain in the child folder.

Cache rules: [_headers](_headers) gives a year-long cache only to the files here whose name carries their content hash (the Tajawal fonts); every other file revalidates. A unit test (tests/unit/public-cache-policy.test.ts) keeps it equal to the hashed files.

Important child folder: [profile-assets](profile-assets/INDEX.md).

Navigation: Parent [Phase 1 foundation index](../INDEX.md).
