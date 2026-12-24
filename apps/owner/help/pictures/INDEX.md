# Help pictures

Parent: [Help](../INDEX.md). Made from the real app by [`scripts/help-shots.mjs`](../../../../scripts/help-shots/INDEX.md). Never edit a picture or `record.ts` by hand.

- `<name>.en.webp`, `<name>.ar.webp`: a control (`<screen>_<marker>`; a window's own control also names what opened the window), or a screen's tile on Help home (`screen-<screen>`). Steps that look the same share one picture: one per side-menu item, one for each screen's window Done and Close, one per control otherwise (`lessonShotName` in `names.ts`, derived from the steps).
- `record.ts` (generated): each picture's width and height. `names.ts`: the names. `index.ts`: the hashed addresses for the app.

They are Vite assets: named by content under `/assets/` (cached as immutable there), never inlined, not in the precache list, loaded when seen. No picture, or one that fails to load, leaves no box.

A step gets a picture from its lesson (all but cashier-phone and waiter-page documents), or from `shot: { screen, ring, open? }` on a document step; Help home's come from `SCREEN_PICTURES` in `../content.ts`. Steps done in the phone's settings, on a guest's or cashier's phone, or on an order that has to arrive have none.

## After a redesign

1. Keep the `data-help` markers on the controls they name (move them with the controls).
2. Run `node scripts/help-shots.mjs` (`--topic <lesson id>` or `--topic screens` for part; `--check` only reports). A marker that is gone or hidden is reported, naming the lesson and step.
3. Look at the changed pictures: right control, arrow on it, no cut words, both languages. Commit them with `record.ts`.
