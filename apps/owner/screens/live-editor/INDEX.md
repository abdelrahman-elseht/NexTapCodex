# Live page editor

Parent: [owner screens index](../INDEX.md). This folder owns the owner Pages route: the customer preview of the draft page, the bridge events it sends, the card and section dialogs, and saving the profile-view draft. It excludes public page rendering (the Worker owns it) and the Wi-Fi, media, and catalog screens.

Route entry: `live-editor-screen.tsx` (default export, lazy-loaded from `apps/owner/workspace.tsx`). Contract: scratchpad `editor-contract.md` (preview URL, bridge messages, section ids).

- `live-editor-screen.tsx`: composes the top bar, the two preview frames, morph dialog, and handles bridge events (select, section toolbar). Both frames start loading with the route, alongside the draft, behind one loading overlay (no blank page): Edit at once, Customer view as soon as Edit has loaded (or at once if the owner switches first). They stay mounted, so the Edit / Customer view switch only shows the other frame. After a save the frame on screen reloads at once and the hidden one 0.8 s later.
- `use-profile-draft.ts`: loads the draft (normalized by `profile-normalize.ts`), queues PUT `/sections/profile-view` saves with revision fencing, handles 409 reloads, and exposes publish issues. With `autosaveMs` (the setup wizard only) edits are saved after that wait, only when changed, and at once on `flush` (keepalive on a page leave), and a 409 reloads the draft instead of asking which version to keep. On `image_count_limit_exceeded` it reloads, shows the plan-limit message and deletes this session's unused uploads.
- `fresh-uploads.ts`: remembers photos uploaded in this editor session, deletes the ones a refused save left unused, and counts uploads in flight so Done waits for them.
- `profile-normalize.ts`: fills a sparse saved profile with the Worker preview defaults so editors never read missing arrays or objects.
- `editor-error-boundary.tsx`: shows one plain sentence if an open editor throws, instead of blanking the app.
- `morph-dialog.css` + `morph-dialog.tsx`: port of the owner prototype morph (surface flies from the tapped rect; content fades separately; reduced motion fades only).
- `preview-frame.tsx`: one same-origin iframe (always tappable; the bridge decides what a tap does in Edit), origin-checked message intake, scroll-preserving reload, a load signal, and restores the active panel (home, catalog, cart) after a reload. A hidden frame keeps its full-size layout (visibility hidden, no input). The Edit frame's test id is `live-editor-preview`; Customer view's is `live-editor-customer-preview`.
- `sample-note.tsx`: the one line above the preview about example content, from the Edit frame's ready message. Edit: parts marked Example are placeholders customers won't see. Customer view: names what customers won't see yet (first three, then a count) with an Add in Edit button that opens the first one.
- `top-bar.tsx`: title, saved state, the Edit / Customer view switch, publish whole page. Customer view loads `/preview?view=customer`: the draft rendered exactly as a published page (intro, customer scripts, catalog without hidden products, no pills or examples, no pager target), and it can be tapped through. While publishing the button shows a spinner and "Publishing…", and `live-editor-screen.tsx` adds the still-publishing line after 8 seconds (`../../publish-feedback.tsx`).
- `profile-model.ts`: local mirror of the profile-view content and movable section ids. Mirror of `workers/phase1-foundation/src/profile-ui/profile-view-model.ts`; keep field names in sync.
- `model-updates.ts`: pure list, order, and visibility edits, and blank item factories.
- `bridge-messages.ts`: parsing of bridge postMessage events (select item is a profile index or catalog id; optional context).
- `text-limits.ts`: page-card character limits (services, top picks, locations, review note) with EN/AR limit sentences; mirrors the prototype card sizes at 390px.
- `validation.ts`: per-section rules that gate Done. Saving checks only the section being edited; full completeness is checked at publish (`publish.ts`).
- `order-times-notice.tsx`: the one notice before the Publish that starts ordering times, for this screen and the setup wizard; a failed check publishes nothing.
- `publish.ts`: whole-page publish request; maps `profile_view_invalid` and its `missing` fields to sections the owner can open. A publish request that got no answer is reported as unconfirmed, not as "Nothing was published".
- `copy.ts`: English and Arabic helper.
- `editors/`: one editor body per section group; see [editors index](editors/INDEX.md).
- `translations/`: the page's second language: the Arabic text / English text button at the top of each section editor (with the Arabic and English button on), its morph panel with per-section keywords and suggestions; see [translations index](translations/INDEX.md).
- Self-saving editors (catalog, offers, Wi-Fi form) do not use the profile draft; they are routed by `editors/external-editor.tsx`.
