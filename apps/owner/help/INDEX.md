# Help: How to use, lessons and page tours

Parent: [owner app](../INDEX.md). Spec: [HELP_AND_LESSONS_SPEC.md](../../../docs/specs/HELP_AND_LESSONS_SPEC.md). A lesson shows where to tap on the real screens; it never taps, types, saves or publishes.

- `launcher.tsx`: the only part in the app's first download. `startLesson(topicId)`, `startTour(screenId)` (no id: the screen on view), the `#lesson=<id>`, `#tour=<screen>` and `#tour` addresses and a lesson left midway load the host; once the app is up it loads the tour offer (`tour/offer.tsx`), except on the cashier phone, whose "?" in the header opens its page's tour. The new café setup, outside the workspace shell, mounts it with `toursOnly`: its "?" opens tours and nothing else of Help runs.
- `key.ts`: the storage key, shared by the launcher and the host.
- `anchors.ts`: the typed list of `data-help` markers lessons may use.
- `types.ts`: the shape of a lesson and its steps (step kinds `tap`, `fill`, `see`, `done`, `read`), and of a topic as a document (`HelpDoc`).
- [`topics/`](topics/INDEX.md): the lessons and documents, English and Arabic side by side. The pages that show them: [`screens/help/`](../screens/help/INDEX.md).
- [`tour/`](tour/INDEX.md): the engine and the on-screen host.
- `access.ts`: what a helper may follow or read: the menu's rule (`mayUse`) for every screen a lesson walks, plus the grants its action needs on the server. A new lesson that saves or publishes something needs its grant here. The host and `visible.ts` both use it, so links, addresses and a half-done lesson cannot start what Help does not list.
- `visible.ts`: who sees which topic (the helper's access, plan features from `plan-features.tsx`, orders in the store, owner or team member, stamps and delivery settings). Unknown (a failed read) stays reachable but is not put forward on Help home.
- `counter.ts`: what Help on the cashier phone lists: documents marked `counter`, cut to what the signed-in person can do there (stamps on, manager, a camera that scans).
- `search.ts`: search on the phone in both languages, Arabic spelling folded, small typos allowed. When only a topic this business does not have is called what was typed, the answer is nothing found (the contact line stays), not a topic that merely mentions it.
- A topic's `missing` (one, or a list: `types.ts` `Lack`) says what a lesson shows instead of its steps when something is in the way, with an `offer` (another lesson) or a `doc` to open.
- `content.ts`: the order of screens and jobs on Help home, the screen names and where each screen's picture is taken.
- [`pictures/`](pictures/INDEX.md): the screenshots, made by script. After a redesign: move the `data-help` markers, run `node scripts/help-shots.mjs`, look at the pictures.

Markers on screens: `data-help="<anchor>"`, plus `data-help-item` on the rows of `ITEM_ANCHORS` and `data-help-state` on real results:

- idle, saving, saved, failed: `catalog.product.save`, `catalog.categories.save`, `catalog.add-product.save`, `loyalty.save`, `loyalty.add-cashier`, `loyalty.counter-mode`, `loyalty.staff` (turn a cashier off or on), `pager.tables-save`, `schedules.form` (Save draft), `schedules.confirm` (cancel a planned change), `leads.confirm`, `editor.done` (also Wi-Fi).
- idle, publishing, published, sent, failed: `catalog.publish`; `schedules.publish` (weekly hours and a start now on a live page are `published`; a later start `sent`; a page never published `offline`); `pages.publish` has no `sent`.
- `collaborators.invite`: saving, sent, saved (made, email not confirmed), failed; `collaborators.invites` the same, without saved text. `requests.send`: saving, sent, failed.
- `catalog.product.sold-out`: saving, published (live), saved (kept, the page could not be updated), offline (the page was never published), failed.
- A control that closes, disappears or says nothing itself is answered by another element with `data-help-report="<anchor>"`: `editor.done`, `page.toolbar` and `offers.end.confirm` (`DoneReport`), `template.use` (`plan-template.tsx`), `catalog.product.duplicate`, `.actions` and `.delete.confirm` (Products), `loyalty.pin-save`, `loyalty.tables-save`, `loyalty.phone-off-confirm`, `loyalty.fix-confirm`, `loyalty.remove-confirm`, `collaborators.access-save`, `schedules.confirm`, `leads.confirm`.

The Pages preview's parts are `page.*` anchors, not markers ([tour](tour/INDEX.md)). Page tour parts use any marker, and `tour.*` where none fitted. A page's one help control is its tour: `ShowPage` ("Show me this page") or the small "?" `TourButton` in `apps/owner/ui.tsx`. `PageHeader` has the first; Home, Help, Pages and Plan & usage place it themselves. The written steps are second, from the tour's first and last bubble; `showPage` opens them at once when fewer than two parts are on screen.

The side menu's markers come from `apps/shared/app-shell.tsx` (`nav.menu`, `nav.<screen>`). `tests/unit/help-topics.test.ts` fails when a lesson or a picture names a missing marker.
