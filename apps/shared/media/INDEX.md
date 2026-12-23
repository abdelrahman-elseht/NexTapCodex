# Shared media upload preprocessing

This folder owns bounded browser-side image compression and its native WebP worker. It is shared by owner and staff upload surfaces and excludes API transport and UI rendering.

- `upload-compression.ts` exports `prepareMediaUpload`, `MediaUploadError`, and `MEDIA_UPLOAD_MAX_BYTES`.
- `webp-encoder.worker.ts` performs the bounded native WebP fallback off the UI thread.