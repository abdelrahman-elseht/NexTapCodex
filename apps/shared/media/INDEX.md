# Shared media upload preprocessing

This folder owns bounded browser-side image compression and its native WebP worker. It is shared by owner and staff upload surfaces and excludes API transport and UI rendering.

- `upload-compression.ts` exports `prepareMediaUpload`, `MediaUploadError`, and `MEDIA_UPLOAD_MAX_BYTES`.
- `webp-encoder.worker.ts` performs the bounded native WebP fallback off the UI thread.

Owner photos (slot files) are compressed by `workers/phase1-foundation/src/browser-media/` instead: AVIF first, plus a WebP twin of the same pixels for guests whose phones cannot show AVIF (owner decision 2026-12-18; both made in the owner's browser, never on the server; the twin after the AVIF upload has been sent, so the owner never waits for it).