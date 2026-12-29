# Staff screens

This folder owns route-level staff screen modules and the shared presentation controls used by them. It consumes staff API/state modules and shared application UI; it does not define backend contracts.

- `workspace-overview.tsx`, `branches.tsx`, and `profile-factory.tsx` own the workspace routes. `business-lifecycle.tsx` owns the name/archive controls on the Settings screen (the overview only shows what is live and links there); `business-settings.tsx` groups brand, profile QR (`qr-style-card.tsx`, lazy: the QR look owners print, a live preview, and plain per-page SVG/PNG downloads or a ZIP of all SVGs with a CSV), plan tier and name/archive cards for both Overview and the Settings route; `page-lifecycle.tsx` owns page row archive/restore dialogs.
- `confirm-sheet.tsx` owns the question a one-press action asks first (planned change, colour set, card assignment).
- `missing-main-page.tsx` owns what a business with no page says on its first screen, and the form that adds the main page.
- `page-availability.tsx` owns who can open a page: the three choices on the page screen and the question each asks before it acts.
- `operations.tsx` owns the operations route and its panels; `operations/slug-review.tsx` lists new-address requests by page title and current → requested address, with Approve and Reject on each waiting one and a question before either acts.
- `staff-access.tsx` owns staff access controls: search, per-person role and active changes confirmed in a dialog with the audit reason, the viewer's own row and the only active administrator locked. `staff-access-model.ts` holds its display rules (labels, row limits, change consequences, error wording); the Worker rechecks every write.
- `page-refresh.tsx` owns "Refresh pages": the first page, the look at it, the rest, Stop and Go back, and asking the Worker for the next step while open. `page-refresh-model.ts` holds its words for each state and reason.
- `shared.tsx` owns reusable screen header, field, page selector, contract notice, and operation error presentation.
- `INDEX.md` maps this screen module boundary.
