# Browser media source

Purpose: Owns browser-side media compression and upload preparation modules used by the worker application.

Boundary: Authored TypeScript source only; generated encoder bundles are intentionally excluded under `public/browser-media`.

Important files: `automatic-compression-worker.ts` (one file per slot, cropped and encoded at the slot's exact size under its cap) and `compress-for-upload.ts` (upload adapters; `preparePhoto` also makes the companion file for a product photo or a logo). SSIM measurements belong to unit tests.

Navigation: Parent [source index](../INDEX.md).
