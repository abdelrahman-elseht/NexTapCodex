# Account page, phone picker, sign-out: handoff (2026-12-25)

Branch `claude/uiux-refactoring` of NexTapCodex. Everything below is pushed. Nothing is left uncommitted.
Specs: `docs/specs/ui-refactor/TEAM_SIGNIN_SCREEN.md`. Code: `apps/owner/sign-out/`, `apps/owner/screens/account.tsx`.

## Pushed

| Commits | What |
|---|---|
| 291d3fb5, merge 9a0866c9 | Account page (G-3), phone picker search and type buttons (G-4), Help lesson goes to the red box after a failed save (K-2) |
| a7f6afdf, merge 736f4907 | "Add a product" lesson no longer covers its buttons or the price error; a helper with no page access sees only Home and More |
| b0e7775b, merge f18ecc3b | Signing out clears the owner's and guests' data from the phone |
| 3001e511, merge 7d37d5cc | Sign-out compares orders by id (it went by day, so a phone-only order could be deleted with no word); offline it says you are still signed in and removes nothing |

## Sign-out rules as built (coordinator's choice, the user may change them)

- Sign out on this phone: if any kept order is not in the account's Order history answer, a sheet says so and offers all of the phone's orders as a CSV, then signs out.
- "Sign out the others": the other phone clears everything when it next opens NexTap (server answers 401 with `signedOut: true`).
- Session only ran out: guest data goes, but orders older than 44 days and an unsaved setup draft stay.
- A connected phone keeps getting order alerts, but keeps no history while signed out.
- A new browser store holding owner or guest words must be added to `personal` in `sign-out/device-data.ts`.

## Not finished (none of it was started; the user asked for nothing new)

1. Order history screen: "Older orders on this phone" still goes by day (`olderOnPhone` in `order-history/server.ts`). A phone-only order from a day the account lists is not shown there. Sign-out counts and downloads it. To fix: compare ids there too, but the screen loads days in pages, so only mark an order phone-only once its day is loaded.
2. If the connection drops in the first seconds after opening the app, "This screen stopped working. Orders may be waiting" shows above the page. It happens without touching sign-out: the made-orders part (`workspace.tsx`, `MadeOrders`) had not loaded yet.
3. One test fails on the branch and is not from this work: `tests/ui/shared/arabic-screens.test.tsx`, staff screen `slug-review` has an empty Arabic subtitle. It belongs to the NexTap staff app work.
4. Help pictures are old, so `tests/unit/help-pictures.test.ts` fails 2 tests. Remake once at the end: `node scripts/help-shots.mjs`.

## Not tested

- The last commit (3001e511) has no second-tester run. Try: a phone-only order from a day the account lists; sign out with no connection; a busy cafe whose answer leaves older days out (unit test only: the sheet then says "Some orders ... may not be saved anywhere else").
- "Sign out the others" with a cashier phone as the other phone.
- The "use another email" button on the no-access screen (same code as the other two buttons, not clicked).
- Real iPhone and Android: share sheet for the download, and alerts on a connected phone after sign-out.
- Full browser journeys (`npm run test:e2e`).

## Test results

- Unit and UI before the last merge: 3,647 of 3,650 pass (the 3 above).
- After the last merge: types pass, app builds, owner app within its size limit; re-ran sign-out, order history and Arabic screens tests (46 of 47, the `slug-review` one fails).

## Pictures and scripts (project files, not in the repo)

- Design pictures: `../PICTURES.md`; drawing scripts: `../tools/drawing/`. All of them are built; no drawing here waits to be built.
- Screenshots of the built screens are with the owner's files.

## Running it

Commit as `NexTap <dev@nextap.invalid>` (author and committer), no AI names or session links; check `git log --format=fuller`. For real sign-in locally, copy `scripts/help-shots/app.mjs`, rewrite its config with `LOCAL_TEST_AUTH: "false"` after the data is seeded, and delete the copy afterwards. More in `../PROMPT.md`, section 11.
