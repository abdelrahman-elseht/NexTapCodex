# Live picture of the page

Parent: [live editor](../INDEX.md). This folder owns the picture of one part of the guest page on the screens that change it (name, logo and cover; photos; the four lists). It excludes those screens' rows and the guest page itself.

- `page-picture.tsx`: the frame, drawn in the browser (`../../onboarding/browser-preview.ts`), scaled to the phone, with marked and pressable parts and the top's upload bar.
- `picture-html.ts`: the drawn page cut to one part (the top, the gallery, or one list), without the intro or any script but the one for "Open now"; updating it without a reload.
