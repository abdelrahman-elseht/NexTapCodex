# Publication media helpers

Purpose: Resolves private profile and business-brand media for publication (with each photo's companion file, a cover's or logo's JPEG share copy, `media_asset_share_images`, and each AVIF file's WebP twin, `withWebpTwins`: the private row whose `source_asset_id` is that file, published as `/media/<the AVIF's public id>.webp`), then maps source asset IDs to public derivative IDs in renderer snapshots. A live bundle offer's own photo and sticker are held only in its offer schedule, so `addOfferPublicationMedia` adds them to the page's media and `transformOfferMedia` maps the offer's IDs (guard: `tests/unit/offer-photos-publication.test.ts`).

Boundary: This module owns media selection and view-model transformations only. `derivatives.ts` owns public derivative copies and their `media_assets` rows, shared by page and catalog publication. Copies run at most `DERIVATIVE_COPY_CONCURRENCY` (4) at a time, under the Worker's 6 open connections (`forEachLimited`, also used by `publication-site-assets.ts`). A photo whose two public files R2 already holds (same SHA-256 and size, checked with `head`) is not read or written again; a missing or wrong file is written from the verified private source (guard: `tests/integration/phase1-photo-publish-skip.test.ts`). Publication orchestration, artifact hashing, manifest construction, activation, and rollback remain in `publication.ts` and `catalog-publication.ts`.

Important files: `index.ts`, `derivatives.ts`, `webp-twins.ts` (each AVIF file's WebP twin and the name both are served under).

Navigation: Parent [domain module index](../INDEX.md).
