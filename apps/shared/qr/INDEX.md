# Shared QR drawing

Parent: [shared runtime index](../INDEX.md). This folder owns NexTap's branded QR as drawn in the owner and staff browsers: the Wi-Fi QR (owner editor) and the profile QR (owner Share screen, staff QR card). It excludes the QR look's rules and storage (`workers/phase1-foundation/src/domain/qr-style.ts`, `business_brand_settings.qr_style_json`), the Wi-Fi payload (`apps/owner/screens/live-editor/editors/wifi-qr-svg.ts`) and the animated swarm (`apps/owner/screens/share/gold-swarm.ts`).

- `branded-qr.ts`: the QR as an SVG string at level H: gradient dots and finder eyes, a centre logo (the N mark, an image, or none) on a pad of whole modules, a white quiet zone. The default look draws exactly what the Wi-Fi QR always drew.
- `qr-damage.ts`: the scan-safety guard. For each code version 1-13 it counts the codewords a logo pad covers in every Reed-Solomon block and keeps the logo only while the worst block stays within 4/5 of what level H can repair; otherwise the logo shrinks a step. From version 7 (links over about 58 bytes, such as the long codespace demo links) the profile QR's logo covers the code's centre alignment pattern, which readers do not need while the corner eyes and other alignment patterns remain; the Wi-Fi QR keeps its logo off it (`coverCentreAlignment: false`), so Wi-Fi codes are unchanged. Links over version 13 (about 177 bytes) have no logo.
- `n-logo.ts`: the N mark artwork, generated from the swarm source; not edited by hand.
- `profile-qr-files.ts`: SVG and PNG downloads, the brand logo as a small PNG the SVG carries, the absolute `/b/` address, file names and the print-only sheet.

Tests: `tests/unit/branded-qr.test.ts` (Wi-Fi output unchanged, codeword damage across link lengths, sizes and shapes, styles) and `tests/integration/phase1-profile-qr.test.ts` (routes).
