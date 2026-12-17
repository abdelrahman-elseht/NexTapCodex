# Photo samples

Purpose: The fixed photo set for the owner photo compressor's quality and size measurements, so any machine (Windows PC, Linux CI, cloud agents) measures the same 14 PNGs.

Boundary: Test input and recorded measurements only. Not served to customers; not used by the app at runtime.

Important files:
- `*.png`: the 14 sample photos (copied 2026-12-17 from the design prototype's `confirm-bottom-up/assets`).
- `paths.ts`: `samplePhotoFolder` (this folder) and `evidenceRoot` (where tests write evidence: `NEXTAP_EVIDENCE_DIR`, else `E:/nextap-tmp/evidence` on Windows, else the OS temp folder).
- `measurements/`: quality sweeps recorded on the owner's PC during the `j10-photo-q` work (size and SSIM per quality level and slot; `all-before.tsv` / `all-after.tsv` compare the whole set). Reference data for the quality-search fix, not read by tests.

Used by: `tests/unit/owner-photo-slots.test.ts`, `tests/unit/owner-photo-pipeline.test.ts`, `tests/e2e/owner-photo-crop.spec.ts`. The E2E spec still expects a generated 3000x2000 JPEG at `E:/nextap-tmp/owner-photo-ui/source-3000x2000.jpg`.

Navigation: Parent [fixtures index](../INDEX.md).
