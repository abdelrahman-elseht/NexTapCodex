# Browser media source

Purpose: Owns browser-side media compression and upload preparation modules used by the worker application.

Boundary: Authored TypeScript source only; generated encoder bundles are intentionally excluded under `public/browser-media`.

Important files: `automatic-compression-worker.ts` (single and slot pair processing) and `compress-for-upload.ts` (upload adapters). SSIM measurements belong to unit tests.

Navigation: Parent [source index](../INDEX.md).
