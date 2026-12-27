# Staff app test, 2026-12-25

Branch: claude/uiux-refactoring at 44aa3b69 (cloned, no commits or pushes made; no product code changed).
Local only: worker on 8787 (state .wrangler/e2e/staffcheck), staff app 4193 (NEXTAP_LOCAL_BROWSER_IDENTITY=staff), owner app 4194. Scripts in a scratch folder (not in the repo).
Browser: Playwright, Chromium from /opt/pw-browsers. Pictures are with the owner's files.
Not compared with 24da8a90 yet. Checked in the running app unless marked "read in code".

## Passed

**S-1 takedown (Open it, Hide for now, Turn off)** — EN 390 px; Turn off and Hide also AR 320 px.
- "Keep it open" / "Keep it closed" changes nothing (no request sent).
- Confirm stays disabled with an empty reason.
- A double press on the confirm button sends one request.
- The state changes and the reason is saved (local table takendown_events, one row per press: "E2E takedown test", "E2E reopen test").
- Owner Home shows "Your page is turned off / Customers cannot open it. Contact NexTap." for both Hide and Turn off (same block for both; read in code, apps/owner/screens/home/status.tsx, the takenDown flag is any state other than available).
- Customer page: 200 when open, 404 when hidden or turned off.

**S-1 publish planned change** — EN 390 and AR 320.
- Not now: no request, state stays draft.
- Publish it, double press: one request, state becomes scheduled. The sheet says "Customers see it when it starts. You can cancel it later."
- Cancel of the sheet and the sheet texts are true.

**S-1 archive colour set** — EN 390 and AR 320.
- Not now: colour stays active.
- Confirm: colour becomes archived. Sheet: "It can't be picked again, copied or brought back. Pages that use it keep their colours."

**S-1 assign card** — EN 390 only.
- Not now: no request, form kept.
- Confirm (one press) assigns page-test-001 and the card becomes active.

**S-1 address requests** — EN 390 only.
- Not now: request stays pending.
- Approve with a reason: one decision request. New address /nile-51528 returns 200 and the old /synthetic-profile still returns 200.
- Reject with a reason: status rejected, address stays as it was.

**S-3 business with no main page** — EN 390 only.
- The screen says "This business has no page yet / Customers have nothing to open." with "Add its main page".
- A taken address shows "That address is used. Choose another." and the sheet stays open; nothing created.
- Not now, a reload with a half-filled sheet: nothing created.
- A free address: "Main page /main-82006 · Not published yet · Open the page", then "Page created".

**Planned closing (part)** — states only.
- Seeded a closed override that started a minute ago and ends in 90 seconds, then published it. After one scheduled tick it is active; after the next tick (about 100 s later) it is completed.

**Layout, S-16 (part)** — 9 staff routes at 320, 390 and 1440 px, EN and AR: no horizontal overflow, no blank screens.

## Found (new or old not yet known)

1. **Double press on "Archive the colours" sends two archive requests** to the same colour set (EN and AR). Response of the second not logged. Likely harmless, but the rule is one request.
2. **Double press on "Assign the card" sends two assignment requests.** The first works (card active, page-test-001, revision 2). The second gets a revision conflict, and the screen shows "This record changed after it was loaded. The list was refreshed; select its latest revision and retry." after the assignment already worked. Misleading. Steps: Cards, Manage, type page ID and reason, Assign card, Assign the card (double press). Picture: card-en-1-ask.png.
3. **Second decider on an address request** (two tabs, same request) sees "This address request is no longer there. Refresh the list." The request was decided by the first tab, not removed. The sheet stays open. Wording is wrong.
4. **Create the page button is disabled until a business type is chosen**, and no line says why (sheet, S-3). Feedback gap, related to S-9.
5. **Publish a planned change, Arabic:** the time in the sheet uses Latin digits with Arabic date marks. Not checked against the digit rule.
6. **Owner Home for Hide** says "Contact NexTap" like Turn off. The Hide sheet says the owner "can still publish", which is true in the Worker (publishable flag) but a publish does not reopen the page.

## Not checked

- Big screen (1440 px) on the one-press actions and the sheets (only layout overflow was checked at 1440).
- Arabic for assign card and address requests (only AR 320 for takedown, publish and colours).
- Address requests in Arabic.
- Address "taken meanwhile" (approving a request whose address was taken after it was asked).
- Two staff deciding the same request truly at once (two tabs, one after the other, only).
- Planned closing: the page showing "Closed" and then "Open" was not looked at (only the schedule state and HTTP 200); cancelling a planned closing.
- S-3: a real closed tab (reload only); starting another business from the new-business form after a half-finished one.
- Plain fixes: S-8 (words), S-11 (charges card when it fails), S-12 (publish and visibility lines), S-15 (old link line), S-16 (long names in search and cards at 390), S-17 (schedule kind change keeps typed text; date zone).
- Permissions: a staff member without the needed right (only test-admin exists locally).
- Lost connection, browser Back, unsaved typing.
- Not built, not tested on purpose: S-2, S-4 to S-7, S-9, S-10, S-13, S-14, N-8.
- Browser tests staff-directory and staff-full-journey: not run.
- Comparison with 24da8a90: not done.
- Real phones, screen readers: not in scope.

## Commands run

- npm ci in the clone; start-local-worker.mjs (PLAYWRIGHT_RUN_ID=staffcheck); vite for staff (4193) and owner (4194).
- Playwright scripts: takedown, owner-side flows (hide, takedown, open), publish and colour confirmations, card, address requests, new business main page, layout overflow, planned closing (seed, publish, scheduled job ticks).
- Read the local D1 table takendown_events with wrangler (read only).
- Read in code: apps/staff/features/screens/page-availability.tsx, confirm-sheet.tsx, operations/schedules.tsx, operations/cards.tsx, operations/slug-review.tsx, missing-main-page.tsx; workers domain/pages.ts setPageAvailability; apps/owner/screens/home/status.tsx.
