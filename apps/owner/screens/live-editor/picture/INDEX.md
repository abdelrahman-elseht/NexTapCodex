# Live picture of the page

Parent: [live editor](../INDEX.md). This folder owns the picture of one part of the guest page on the screens that change it (name, logo and cover; photos; the four lists). It excludes those screens' rows and the guest page itself.

- `page-picture.tsx`: the frame, drawn in the browser (`../../onboarding/browser-preview.ts`), scaled to the phone, with marked and pressable parts and the top's upload bar.
- `picture-html.ts`: the drawn page cut to one part (the top, the gallery, or one list), without the intro or any script but the one for "Open now"; updating it without a reload.
- `page-parts.ts`: the one list of where each pictured part sits in the guest page (used by the pictures here and in the setup), and the script that opens a drawn page on its menu. `tests/unit/owner-page-parts.test.ts` fails when the guest page no longer has one.
- `receipt.tsx`: the guest's bill drawn by hand on the real cart's paper, for a money question, an offer's example and the setup's offers when the page cannot be drawn.
