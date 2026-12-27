# Cashier phone fixes, waiter link (finished 2026-12-25, nothing left half-done)

Branch `claude/uiux-refactoring`, all pushed, nothing live.

## Pushed (commit ids)
- 86fd0bf5: PIN digits kept while the server answers (O-24); a stopped delivery can still arrive for 2 minutes (O-20);
  flagged-order words (O-22; the offers builder changed these words again later, c301e6f1); stop row updates at once.
- 34792110: formal Arabic on the "Orders now" card.
- 9c130146: camera will not open: photo of the code, plus steps to allow the camera for that phone (O-11, X-9).
- 325583b4: "Sold out today" under More for any signed-in cashier (O-21, X-4 on the cashier phone). No new storage.
- 96a1f329, 73ad0049: picks written in the specs.
- d7218a73 (merge 1e66c209): waiter page link and QR on Pager devices (O-56, X-8); under "Done" the waiter page says
  only their own list changes (O-50).

Specs: `docs/specs/ui-refactor/CASHIER.md`, `WAITER_SCREEN.md`, `TASKS.md`.

## Not finished (none of it was started; the owner said take nothing new)
- O-51 no new-order alert on a phone that only has the waiter page: needs a design and the owner's yes.
- O-53 cancelled or changed orders not shown to the waiter. Sharing "Done" between phones was ruled out for cost.
- O-54 no search on the waiter page (count and short rows are done).
- O-55 a new or lost waiter phone starts empty; O-57 "call the waiter / bill" button: new features, need a yes.
- Missing screens: X-5 older page versions (owner said not now); X-10 activity log and X-12 all branches left out (cost,
  new saved data); X-13 "cafés needing help" for staff (needs new reads); X-14 belongs to the lessons.
- Help texts and pictures do not yet mention "Sold out today" or the waiter link (lessons come last). Most Help text is
  still Egyptian colloquial; the owner picked formal Arabic.
- O-1 to O-19 and O-23 were built in the earlier cashier slice (see CASHIER.md). I did not re-check them one by one.

## Not tested
- No second session has tested any of the above.
- No real phone: camera steps (menu names come from public guides), photo of a code, scanning the waiter link QR with a
  camera, the "Send the link" share button (the test browser has none).
- Full `npm test` / `check:all` not run after the merges. Passed: tsc, owner UI tests and the touched unit and
  integration tests (last run 113 files, 999 tests), eslint on touched files, architecture, file budget, encoding, docs.

## Drawings and scripts
Pictures: `../PICTURES.md`. Script: `../tools/drawing/draw-cashier.mjs.txt` with `parts.mjs` beside it (needs the fonts in
/tmp/draw-deps, see the drawing memory note), `built/` screenshots, `try-in-app/` scripts.
