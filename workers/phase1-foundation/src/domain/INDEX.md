# Domain modules

Purpose: Contains the worker's business rules for catalogs, cards, publication, media, analytics, schedules, operations, entitlements, and related entities.

Boundary: Domain rules remain independent of HTTP route wiring and security adapters; route composition is in `src/routes`.

Important files: `catalog.ts`, `publication.ts`, `catalog-publication.ts`, `branch-catalogs.ts`, `media.ts`, `schedules.ts`, `analytics.ts`, `invitation-delivery.ts`, and `errors.ts`.

Navigation: Parent [source index](../INDEX.md).
