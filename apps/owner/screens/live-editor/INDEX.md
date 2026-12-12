# Live page editor

Parent: [owner screens index](../INDEX.md). This folder owns the owner Pages route: the customer preview of the draft page, the bridge events it sends, the card and section dialogs, and saving the profile-view draft. It excludes public page rendering (the Worker owns it) and the Wi-Fi, media, and catalog screens.

Route entry: `live-editor-screen.tsx` (default export, lazy-loaded from `apps/owner/workspace.tsx`). Contract: scratchpad `editor-contract.md` (preview URL, bridge messages, section ids).

- `live-editor-screen.tsx`: composes the top bar, preview frame, morph dialog, and handles bridge events (select, section toolbar).
- `use-profile-draft.ts`: loads the draft (normalized by `profile-normalize.ts`), queues PUT `/sections/profile-view` saves with revision fencing, handles 409 reloads, and exposes publish issues.
- `profile-normalize.ts`: fills a sparse saved profile with the Worker preview defaults so editors never read missing arrays or objects.
- `editor-error-boundary.tsx`: shows one plain sentence if an open editor throws, instead of blanking the app.
- `morph-dialog.css` + `morph-dialog.tsx`: port of the owner prototype morph (surface flies from the tapped rect; content fades separately; reduced motion fades only).
- `preview-frame.tsx`: same-origin iframe (always tappable; the bridge decides what a tap does in Edit), origin-checked message intake, scroll-preserving reload, and restores the active panel (home, catalog, cart) after a reload.
- `top-bar.tsx`: title, saved state, the Edit / Customer view switch, publish whole page. Customer view loads `/preview?view=customer`: the draft rendered exactly as a published page (intro, customer scripts, catalog without hidden products, no pills or examples, no pager target), and it can be tapped through.
- `profile-model.ts`: local mirror of the profile-view content and movable section ids. Mirror of `workers/phase1-foundation/src/profile-ui/profile-view-model.ts`; keep field names in sync.
- `model-updates.ts`: pure list, order, and visibility edits, and blank item factories.
- `bridge-messages.ts`: parsing of bridge postMessage events (select item is a profile index or catalog id; optional context).
- `text-limits.ts`: page-card character limits (services, top picks, locations, review note) with EN/AR limit sentences; mirrors the prototype card sizes at 390px.
- `validation.ts`: per-section rules that gate Done. Saving checks only the section being edited; full completeness is checked at publish (`publish.ts`).
- `publish.ts`: whole-page publish request; maps `profile_view_invalid` and its `missing` fields to sections the owner can open.
- `copy.ts`: English and Arabic helper.
- `editors/`: one editor body per section group; see [editors index](editors/INDEX.md).
- Self-saving editors (catalog, offers, Wi-Fi form) do not use the profile draft; they are routed by `editors/external-editor.tsx`.
