# Help topics

Parent: [Help](../INDEX.md). One topic's steps are the single source for its document, live lesson and pictures.

- `index.ts`: every lesson by id (a page tour's id is `tour-<screen>`); the lesson host loads only this.
- `menu.ts`: Products lessons (`change-price`).
- Guest page lessons: `page-steps.ts` (the shared steps), `page-details.ts` (name, photos, hours, contact, payments, words), `page-lists.ts` (add a gallery photo, service, question, branch), `page-look.ts` (move or hide, style, guest view, publish, delete a photo); `docs-page-lessons.ts` holds their documents.
- `docs.ts`: every topic as a document, loaded with Help only; `docs-menu.ts`, `docs-page.ts`, `docs-orders.ts`, `docs-business.ts`, `docs-questions.ts` hold them by area. `needs.ts`: shared needs.

A publish step carries `later` (how to publish afterwards), so the owner can answer "Not yet". A line that names a feature a lower plan lacks has its own `need` (a test walks tiers 1 to 4).

A new feature adds or updates its topic here in the same change: facts and button names as the app shows them today, a `need` for anything a plan, page, role or setting can lack, and an id listed in `../content.ts` if Help home should put it forward.

Pictures: lesson steps have one each (`shot.ring` rings another marker, `shot.value` is typed first); a document step asks with `shot: { screen, ring, open? }`. See [pictures](../pictures/INDEX.md).

Words: about 12 per step at most; button names exactly as the app shows them in that language; Arabic in simple Egyptian.
