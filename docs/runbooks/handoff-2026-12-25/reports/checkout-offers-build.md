# Offers at checkout (build thread): handoff, 2026-12-25

Branch: `claude/uiux-refactoring` on NexTapCodex. Everything from this thread is pushed. Nothing is deployed. The branch has moved on since (head was `7594ce11` when this was written), so pull first.

## Pushed
- `5ef9f912`: the offer screens, "Make your own", offers on the whole menu, categories or items (new items join), opened from the Ordering screen. The old long form is removed.
- `495bff18` (merged up to `167e163d`), the fixes from the test thread:
  - Every page editor screen now ends above the bottom menu when the "orders are waiting" line is on top. Shared fix: `.nx-full` in `apps/owner/phone.css` and `workspace.tsx`. It hid "Save offer" and "Done".
  - The money off and free delivery cards say what "On orders from" counts, and `PAGE_EDITOR_SCREEN.md` says it too. The new card still starts at 200.
  - A pickup or delivery guest with too many waiting orders no longer reads "This table...". Words only, the rule is unchanged (`routes/pager.ts`, `site-copy.ts`).

Where the code is: `apps/owner/screens/live-editor/checkout-offers/` (see its `INDEX.md`), `domain/order-deals.ts` (`resolveDealItems`). Design notes: `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`, "Offers at checkout". At deploy, deploy the Worker before the app.

## Not finished
Nothing from the asked list. Failing tests that are not from this work, left alone:
- `tests/unit/help-pictures.test.ts` (2 tests): Help pictures were not remade after lesson changes. Run `node scripts/help-shots.mjs --topic <id>` for each changed lesson, with `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`.
- `tests/ui/shared/arabic-screens.test.tsx` (1 test, staff screens): failed at 17:00 UTC. `7594ce11` may fix it; not re-run.
- `owner-demo-auth.test.ts` and `owner-draft-routes.test.ts` (integration): failed earlier because discovery now returns `email` (since `6f55315d`) and the tests were not updated; not re-run since.

## Not tested
- Two phones changing offers at once.
- A real phone, or a hosted or deployed copy.
- The new pickup and delivery words on a real guest page (covered by one route test in `phase1-pager-submit.test.ts`).
- The page's browser journeys (`tests/e2e`) after the layout fix.

## Pictures and scripts
- Approved drawings: `../PICTURES.md`, offers; script `../tools/drawing/draw-offers.mjs.txt`.
- Real screens and check scripts are with the owner's files.
