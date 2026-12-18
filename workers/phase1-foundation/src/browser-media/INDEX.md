# Browser media source

Purpose: Owns browser-side media compression and upload preparation modules used by the worker application.

Boundary: Authored TypeScript source only; generated encoder bundles are intentionally excluded under `public/browser-media`.

Important files: `automatic-compression-worker.ts` (one file per slot, cropped and encoded at the slot's exact size under its cap; a photo that cannot reach SSIM 0.95 within the cap may use up to the 25 KiB rescue size, `photoSlotRescueCap`; an AVIF file also gets a WebP twin of the same pixels within the slot's cap, `searchWebpTwin`, owner decision 2026-12-18, for guests whose phones cannot show AVIF), `blur-preview.ts` (the photo's ~16 px blurred WebP data URI, made from the decoded pixels in the compression worker and sent with the upload; the Worker only checks it, `domain/media-preview.ts`), `share-image.ts` (the JPEG share copy of a cover, 1200x630, or a logo, 600x600, at most 150 KiB, made with the canvas from the owner's crop for link previews; the Worker checks and stores it in `media_asset_share_images`, and a browser that cannot make one uploads the photo without it), `quality-search.ts` (the early-stop quality search: the same file as encoding every quality level, with fewer encodes; and the rescue-size search, which reuses the speed-6 files already made) and `compress-for-upload.ts` (upload adapters; `preparePhoto` also makes the companion file for a product photo or a logo, and reuses idle compression workers; `photoUploadForm` builds the multipart upload with the WebP twins as `photoWebp` and `companionWebp`). SSIM measurements belong to unit tests.

Navigation: Parent [source index](../INDEX.md).
