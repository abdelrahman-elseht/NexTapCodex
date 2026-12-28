# Café setup: shared parts

Parent: [owner screens index](../INDEX.md). The setup screens live in [setup/](../setup/INDEX.md). This folder holds what
they share with the setup used before them (removed when the new one replaced it): the rules that write the page draft, the
saved progress, the photo reading and placing, the full-page preview, and Home's setup card and checklist.

- `home-cards.tsx`: on Home, opens the setup for a page neither begun nor published, shows its "Finish setting up" card for
  someone part way through it or through the earlier setup, and the hideable "get your page ready" checklist, one folded line.
- `types.ts`, `api.ts`, `copy.ts`: shared types, requests and words. `copy.ts` still holds words only the earlier screens used.
- Saving: `progress-save.ts` (the partial progress save; a 409 reads again and keeps the server's values), `local-copy.ts`
  (the browser's copy of what is not saved yet), `resume.ts` (the view state saved with the progress).
- Page draft rules: `fields.ts` (where each field lives, its status, the AI reading, clearing unsure fields), `about.ts`,
  `hours-week.ts`, `hours-text.ts` (reads the AI's hours text), `wifi.ts`, `services.ts`, `options.ts`, `cart.ts`.
- Photos: `use-photo-intake.ts`, `upload-photo.ts`, `media-placement.ts` (matching and placing), `more-photos.ts`,
  `menu-parts.ts` (joins menu readings of different photos).
- Look and previews: `steps/style.tsx` (the style screen, also the page editor's), `style-carousel.tsx`, `style-colours.ts`,
  `template-preview.tsx`, `demo-page.ts`, `demo-guard.ts`, `site-frame.tsx`, `browser-preview.ts`, `use-preview-nonce.ts`.
- `confirm-sheet.tsx`, `order-times-sheet.tsx`, `language.ts` (the setup opens in Arabic, or the language chosen last).
