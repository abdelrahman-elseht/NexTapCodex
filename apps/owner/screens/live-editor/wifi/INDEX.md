# Wi-Fi

Parent: [live editor](../INDEX.md). This folder owns the guest Wi-Fi screens (routes `?view=wifi` and `wifi-ask`, and the app's `/wifi` screen through `wifi-route.tsx`; design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`). Excludes the guest page's window and visitor answers (`../../leads.tsx`).

- `wifi-screen.tsx`: the guest's window on top, network name and password, "It has no password", and whether guests give details first.
- `wifi-ask.tsx`: the questions before the password and how long answers are kept.
- `use-wifi.ts`: reads and writes `/wifi-network` (with the QR drawn here) and `/wifi-form`. A saved network is handed back to the draft on screen, so a later save does not put the old one back. When another phone saved first, nothing is sent until the owner picks "Keep my change" (their own changes laid on the other save, `../merge-draft.ts`) or "Use the other version". As the page is closed or hidden, a write behind an unanswered one leaves at once (`../page-closing.ts`).
- `wifi-picture.ts`: fills the page's own Wi-Fi window for the picture.
- `wifi-route.tsx`: the same screens at the app's Wi-Fi address, with the draft read for them.
