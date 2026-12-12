# Browser media source

Purpose: Owns browser-side media compression and upload preparation modules used by the worker application.

Boundary: Authored TypeScript source only; generated encoder bundles are intentionally excluded under `public/browser-media`.

Important files: `automatic-compression-worker.ts` (one file per slot, cropped and encoded at the slot's exact size under its cap; a photo that cannot reach SSIM 0.95 within the cap may use up to the 25 KiB rescue size, `photoSlotRescueCap`), `blur-preview.ts` (the photo's ~16 px blurred WebP data URI, made from the decoded pixels in the compression worker and sent with the upload; the Worker only checks it, `domain/media-preview.ts`), `quality-search.ts` (the early-stop quality search: the same file as encoding every quality level, with fewer encodes) and `compress-for-upload.ts` (upload adapters; `preparePhoto` also makes the companion file for a product photo or a logo, and reuses idle compression workers). SSIM measurements belong to unit tests.

Navigation: Parent [source index](../INDEX.md).
