# Publication media helpers

Purpose: Resolves private profile and business-brand media for publication, then maps source asset IDs to public derivative IDs in renderer snapshots.

Boundary: This module owns media selection and view-model transformations only. `derivatives.ts` owns public derivative copies and their `media_assets` rows, shared by page and catalog publication. Publication orchestration, artifact hashing, manifest construction, activation, and rollback remain in `publication.ts` and `catalog-publication.ts`.

Important files: `index.ts`, `derivatives.ts`.

Navigation: Parent [domain module index](../INDEX.md).
