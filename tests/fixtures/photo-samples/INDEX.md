# Photo samples

Purpose: The fixed photo set for the owner photo compressor's quality and size measurements, so any machine (Windows PC, Linux CI, cloud agents) measures the same 14 PNGs.

Boundary: Test input and recorded measurements only. Not served to customers; not used by the app at runtime.

Important files:
- `*.png`: the 14 sample photos (copied 2026-12-17 from the design prototype's `confirm-bottom-up/assets`).
- `paths.ts`: `samplePhotoFolder` (this folder) and `evidenceRoot` (where tests write evidence: `NEXTAP_EVIDENCE_DIR`, else `E:/nextap-tmp/evidence` on Windows, else the OS temp folder).
- `measurements/`: quality sweeps recorded on the owner's PC during the `j10-photo-q` work (size and SSIM per quality level and slot; `all-before.tsv` / `all-after.tsv` compare the whole set; `all-before-slice4.tsv` is the b296bbc compressor and `all-after-slice4.tsv` the slice-4 one from GitHub check run 154497864774, both from `owner-photo-pipeline.test.ts`). Reference data for the quality-search fix, not read by tests. `twin-cost.tsv` (2026-12-18) is the WebP twin's extra owner-side time and size per slot and photo, from the opt-in `NEXTAP_TWIN_COST=1` run of the same test (Node stand-in: the same AVIF WebAssembly, WebP through sharp; that design encoded the twin with the AVIF and the sweep was removed with it). `twin-after-upload.tsv` (2026-12-18) is the owner's time from pick to "uploaded" with the twin encoded after the AVIF upload has been sent versus the AVIF-only code (87357ff), in headless Chromium with a 4x CPU throttle and a simulated 50 KB/s upload (ad hoc run, not a test in the repo).

Used by: `tests/unit/owner-photo-slots.test.ts`, `tests/unit/owner-photo-pipeline.test.ts`, `tests/e2e/owner-photo-crop.spec.ts`. The E2E spec makes its 3000x2000 source JPEG at runtime from `cover.png` (canvas in the test page).

Navigation: Parent [fixtures index](../INDEX.md).
