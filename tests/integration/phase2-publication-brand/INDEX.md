# Phase 2 publication brand tests

Purpose: Verifies that business-wide palette colors and page-scoped business-type presets hydrate authorized previews and immutable publication snapshots consistently across pages.

Boundary: Synthetic D1 and private R2 media only. Business brand persistence rules are covered by phase 2 schema tests; UI editor behavior belongs to UI tests.

Important files: `publication-brand.test.ts`, `site-template.test.ts` (guest page template: owner one-time pick, staff change keeping the owner's stamp, unknown ids, published template colours, classic HTML unchanged).

Navigation: Parent [integration test index](../INDEX.md).
