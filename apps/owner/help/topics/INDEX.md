# Help topics

Parent: [Help](../INDEX.md). One topic's steps are the single source for its document, live lesson and pictures.

- `index.ts`: every lesson by id (a page tour's id is `tour-<screen>`); the lesson host loads only this. A lesson file exports lessons only.
- `tours.ts`: one page tour per side-menu screen, 3 to 7 parts on screen in the order they stand, one short sentence each on what the control does and when to use it, with the Help screen of its written steps (`help`). A screen with tabs also lists each tab's parts in the test. A new screen in the side menu needs a tour here (`tests/unit/help-tours.test.ts`).
- `sub-tours.ts`: the tours of full-screen pages inside a route (one product's page; adding a product, a category, an item's offer, Sold out today, menu times and special menus, when an item is served, choices and extras, adding from the menu, a product's words), and of More and Your account, which no side menu lists and which have no written steps yet; below.
- `setup-tours.ts`: one tour for each screen of the new café setup (`tour-setup-<screen>`), opened only by the "?" in the setup's header and never offered. It lists the parts of every state of the screen, 2 to 7 on view; the button under the screen is always one of them. No `help`: setup has no written steps, and its tour leads nowhere else. A new setup screen needs its parts here (the type asks for it) and its states in the test.
- `sub-tours-page.ts`: the same for the screens and windows inside Your page (`screens/live-editor/`), joined into `sub-tours.ts`.
- `counter-tours.ts`: the cashier phone's page tours (`counter: true`, id `tour-counter-<page>`): Orders, Stamps, More and Sold out today, each listing the parts of every state its page can be in; kept out of `tours.ts`, which the owner's offer loads.
- `example-tours.ts`: one tour for each example order of the cashier phone (`example: true`, id `tour-counter-example-<case>`), 2 to 6 parts that each say what a button does and when to press it. A new case needs its words here and its order in `../../screens/counter/examples/cases.ts`. Staff read "your system", never "POS".
- `steps.ts`: the steps and endings the lessons share (go to a screen, save, close, publish, planned changes, "nothing to work on"). `from-lesson.ts`: a document's steps from its lesson, plus extra lines, tips or per-phone rows. `needs.ts`: shared needs.
- Products: `menu.ts` (`change-price`), `menu-items.ts` (one item: add, words, photo, hide, sold out, delete, move, copy, order), `menu-details.ts` (facts and tags, choices, one choice sold out), `menu-categories.ts` (add, rename, order, delete, publish products). Offers: `offers.ts` (make, change, end, plan).
- Guest page: `page-details.ts` (today's news, About, name, logo and cover, hours, contact, links, payments, words), `page-lists.ts` (add a gallery photo, service, review, question, branch), `page-look.ts` (move or hide, style, guest view, publish, delete a photo), `page-orders.ts` (order types, charges and currency, money off at checkout).
- `planned.ts` (plan, change and cancel a planned change), `sharing.ts` (share the link, QR code, a new page link), `wifi.ts` (network, visitor details, sign-ups).
- `alerts.ts`: what `pager` and `counter-ring` say when this phone cannot turn alerts on (iPhone outside the Home Screen app, notifications blocked), with the document that has the steps per phone (`install`, `allow-notifications`).
- `cashiers.ts` (cashiers, waiters, PINs, cashier phones; all live at once), `loyalty.ts` (stamps: what reaches the guest page ends with Publish), `team.ts` (People & access), `pager.ts` (connect a phone, counter mode, number of tables).
- `counter.ts`, `docs-counter.ts`: the cashier phone (stamp by number, a guest's name, keep the ring on; fake and cancelled orders, free-item code, undo, new guest, sign out, leave). Its lessons carry `counter: true` and run only there; its documents, and the ones in `docs-orders.ts` marked `counter`, are what Help in cashier mode shows, starting with the first shift (`first-day`); the red ring screen (`red-screen`) is a document too. Order jobs are documents, never lessons: an order always wins over a lesson.
- `docs.ts`: every topic as a document, loaded with Help only. The documents by area: `docs-menu.ts` (with `docs-menu-jobs.ts`), `docs-offers.ts`, `docs-page.ts` (with `docs-page-lessons.ts`), `docs-orders.ts` (with `docs-cashiers.ts`, `docs-loyalty.ts`, `docs-counter.ts`), `docs-owner.ts` (with the short ones without a lesson: stats, plan, switch page, language, sign out, update), `docs-business.ts` (with `docs-team.ts`), `docs-questions.ts`.

A lesson that fills a whole screen uses `fillAndSave` (the screen is lit; its Done, Save or Add is followed). `publishPage` ends as saved for someone who may not publish (`Step.or`).

A publish step carries `later` (how to publish afterwards), so the owner can answer "Not yet"; where part of the saved change already works, the topic's `done.later` says so instead of "Only you see it". A done step that replaces the whole app (cashier mode) has `leaves`. A line that names a feature a lower plan lacks has its own `need` (a test walks tiers 1 to 3). What Pro adds is said in the words ("With Pro, ..."), not hidden.

A new feature adds or updates its topic here in the same change: facts and button names as the app shows them today, a `need` for anything a plan, page, role or setting can lack, and an id listed in `../content.ts` if Help home should put it forward.

Pictures: each lesson step promises one, shared by steps that look the same (`shot.ring` rings another marker, `shot.value` is typed first); a document step asks with `shot: { screen, ring, open? }`. See [pictures](../pictures/INDEX.md).

Cashier-phone lessons have no pictures yet (the picture script walks the owner app).

A bubble's `note` gets the crossed-out eye only with `unseen`. A lesson that saves nothing ends with its `done.saved` title.

A sub-page's tour (a full-screen page inside a route; copy `catalog-product`):
1. Add its key to `pages` in `sub-tours.ts`: `within` (the route), `help` (the Help screen), a title and 3 to 7 parts. Reuse the page's `data-help` markers; a new one goes in `../anchors.ts`.
2. Put `<TourButton sub="<key>" />` (`apps/owner/ui.tsx`) in that page's own header, drawn only while the page is open. A `SheetFrame` window takes it as `tour={…}`. Write the key out once in the source, in one constant when the page has several steps; a window another route also opens shows it only there (`tour` of `OptionFlow`). Its mark tells Help which page is on screen, also inside a native `<dialog>`; when it is gone, the tour ends.
3. Light one control or row, never a list taller than the phone. Walk it at 320x640 in Arabic.
4. A page with several states (empty, a form, an open row) lists all their parts in one tour, and its `TABS` entry in the test says which show together: 3 to 7. A marker that depends on the state is set only in it.
5. Nothing typed is lost: "Read the steps instead" goes through the screen's `LeaveGuard`, so the screen must report what is typed (`onDirty`); Escape ends the tour and leaves the window open.

Words: about 12 per step at most; button names exactly as the app shows them in that language; Arabic formal and simple (owner, 2026-12-25; a doc's search `words` stay as people type them), customers «العملاء», waiter «النادل» / «النُدُل», «الرابط» and «الرمز».

A good lesson (`sold-out`, `counter-sold-out`, `waiter-link` are the examples):
- One goal, and it ends with that goal done. Never make the person undo it; point at the way back with a `read` step or a `fine` line.
- Any row can be used: `light` the whole list, keep `anchor` on the row's button, and give each button or row `data-help-item`.
- Only what was done now counts: a control that was already on before the lesson must not report success.
- Every state with nothing to do has a `missing` entry and a marker on what the screen says then (empty, not published, feature not there). Without it the lesson hangs or goes in circles.
- Walk it in the app with: the first item already in that state, others in it, an empty menu, an unpublished page, table orders off, the phone's other tab open.
