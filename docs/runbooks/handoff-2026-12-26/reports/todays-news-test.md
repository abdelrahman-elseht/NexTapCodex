# Today's news test, 2026-12-25 (tester only)

Commit tested: 8843f0d6 (branch claude/uiux-refactoring, news screen from 77af2314). Playwright in the running app, local Worker, demo cafes created for each check. No product code changed, nothing committed or pushed. Scratch tests removed. Worktree: /tmp/nt-news. Pictures are in reports/ (r5-*.png).

## Results

| # | Check | Result |
|---|---|---|
| 1a | English news, "Until I remove it", publish: guest sees it | PASS |
| 1b | Arabic news only, Arabic guest page shows it | PASS |
| 1c | Both languages (two-language page, "Also in Arabic"): English guest sees English only, Arabic guest sees Arabic only | PASS |
| 2 | Timed "Until we close today": stored end is 11:00 PM Cairo on the café's day (2026-12-26T21:00Z), shown as "Guests see this now, until 11:00 PM" | PASS for the stored end; not watched to the end (see below) |
| 2b | Browser on UTC for the timed end | NOT TESTED |
| 2c | Waiting for the 5-minute job to end the news at 11 PM | NOT TESTED (cannot wait for 11 PM Cairo here) |
| 3a | "Stop it now": news goes back to "Guests see it right away…" | PASS (screen only; guest page not checked after stop) |
| 3b | "Remove the news" | PARTIAL: guest page no longer has the words after Remove and Publish; the words were not checked on the guest page before Remove |
| 3c | Changing news that is already showing | NOT TESTED |
| 3d | News from the old screen (the page's earlier update) | NOT TESTED |
| 4 | "Change opening hours" opens Opening hours (Which days?, Your week, Holiday or special day, Done); going back with Done keeps the typed news text | PASS |
| 5a | Helper without Planned changes: "An end needs the owner, or someone with Planned changes and Publish changes." shows; Until I remove it works | PASS for the words; the greyed timed cards not inspected |
| 5b | Helper without Publish changes | NOT TESTED separately |
| 6a | Typed text, then Back at once | QUESTION (see below) |
| 6b | Lost connection while choosing | PASS: "Couldn't reach NexTap. Check your internet connection and try again." with Try again |
| 6c | Try again after reconnecting | NOT TESTED |
| 6d | Two browsers | NOT TESTED |
| 7 | 320 px: no sideways scroll on the news screen | PASS (scroll width 0); picture r5-news-320.png |
| 7b | 390 px and big screen (1440 px) | 390 seen in all checks; 1440 screenshot taken (r5-news-big-1440.png), not read |
| 7c | Arabic at 320 px | NOT TESTED (EN 320 only) |

## Questions for the coordinator

1. **Back with typed text:** typing news and pressing Back at once did not ask "Leave without saving?". The typed text was saved as soon as the box lost focus (the first screen's Today's news row then showed it). The spec says the leave prompt is for changes that are not saved yet. Is this the intended behaviour? (My check typed without leaving the box first, so the text was still unsaved; the prompt still did not show. Please check the case where no blur happens.)
2. **Remove:** the "Remove the news" button only appears when the page has news. Is that expected for a page with no news?
3. **Timed end at 11 PM:** I could only check the stored end time, not that the news actually leaves the page at 11 PM. Who runs the check for that, and should I run the 5-minute job locally with a changed clock?

## Notes

- Publishing needs two presses: Publish, then the confirm dialog "Orders will follow your hours" with its own Publish button. The Arabic button label is "نشر".
- "Also in Arabic" appears only on a page with the language switch on.
- Test cafes were created with a default owner. The helper (page:read, page:edit, catalog:products_edit, no schedule:manage) saw the news words above.

---

# Today's news, round 2, 2026-12-26 (tester only)

Commit tested: dc221b78 (origin/claude/uiux-refactoring at the time of the run; worktree /tmp/nt-news). Local Worker, Playwright in the running app, a demo cafe per check, owner signed in as the local owner. No product code changed, nothing committed or pushed. Scratch specs removed and my local servers stopped. Pictures in reports/ are from round 1 (r5-*.png); round 2 has text results only.

## Results

| # | Check | Result |
|---|---|---|
| 1 | News with an end (Cairo): "Until we close today", end moved to about 2 minutes ahead in the local DB, end work row moved too, scheduled job run (cron `*/5`). Guest page: timed news gone, earlier news "Fresh pastries are out at 7:30 AM." back. Schedule state: completed | PASS |
| 1b | Same, with the browser on UTC (`timezoneId: "UTC"`). Stored end is still 21:00Z, same result | PASS |
| 2 | Live news: change the words and the end while it shows. Fill new words, pick "Until I remove it", Publish. Guest still shows the first words. Screen after publish says "Published. Guests see it after the news above ends." Only one active schedule, still ending 21:00Z | FAIL |
| 3 | News made on the old screen (before this build) shows on the guest page, changes to "Until I remove it", then is removed. Each step checked on the guest page | PASS |
| 4 | Remove the news with the guest page checked before (words shown) and after (words gone) | PASS |
| 5 | Two browsers | NOT RUN |
| 5 | Try again after reconnecting (offline, then online, then Try again). Lost-connection message and Try again were checked in round 1 (PASS). The reconnect step was not | NOT RUN |
| 5 | Helper without Publish changes: Publish should be absent | NOT RUN (the helper check from round 1 covered the end message only) |
| 5 | Arabic at 320 px: no sideways scroll | NOT RUN (English 320 passed in round 1) |
| X | Order history with only phone-only orders (8c63b73d): "1 order on this phone only, so there is no total.", then normal totals once the cafe has its own orders | NOT RUN |

## Item 2 in detail

- Before the change: "Guests see this now, until 11:00 PM" with "First timed …", stored end 21:00Z, state active. The guest page showed it (PASS).
- After Publish: the owner screen still shows the first words in the box, and the new words do not appear as the live news. The message "Published. Guests see it after the news above ends." reads as if the new text was queued after the live one, not replacing it. The schedule list still has one active row with the old end. So the change did not replace the live news, and the guest never saw two versions. It also did not leave a second timed item behind in the database, but the new end was not applied either.
- Not yet known: whether the owner's Publish for a live change is supposed to show a different confirm. The spec does not say. Please check this against the spec before a fix.

## Answers to the open questions from round 1

1. Back with typed text saved on blur, no leave prompt: the coordinator said this is intended (01:54Z relay). Closed.
2. Remove button with no news: not checked this round.
3. 11 PM end: checked now with the job run (item 1 above). The end leaves the guest page on time.

## Not done in this pass

Items 5 (all four) and the 8c63b73d order-history check were not run. They need helper and order setup that I did not finish. Next pass: run them, starting with the Arabic 320 px check, which is short.

---

# Today's news, round 3, 2026-12-26 (tester only, after the coordinator's go-ahead)

Same commit as round 2 (dc221b78). Scratch specs removed, my local servers stopped. Pictures: r7-news-ar-320.png, r7-history-phone-only.png, r7-history-cafe-orders-totals.png.

| # | Check | Result |
|---|---|---|
| 5a | Two browsers: browser A publishes "Until I remove it"; browser B opens the news screen and sees the words; B removes; A (reloaded) and the guest page no longer show the words | PASS (the second browser reads the same live news; I took "two browsers" to mean two owner sessions on one page) |
| 5b | Try again after reconnecting: the publish with the connection cut did not show "Couldn't reach NexTap" in this run. My cut only aborted non-GET requests, and the publish was not saved. "Try again" never appeared, so the reconnect step was not reached | INCONCLUSIVE (round 1 had the message and Try again PASS; this run did not reproduce the path) |
| 5c | Helper without Publish changes: Publish should be absent | NOT RUN (the helper seed needs several database rows I did not set up in this pass) |
| 5d | Arabic at 320 px: no sideways scroll on the news screen (Arabic UI) | PASS (scroll width 0; screenshot r7-news-ar-320.png) |
| X1 | 8c63b73d, phone-only orders only: "1 order on this phone only, so there is no total." | PASS (screenshot r7-history-phone-only.png) |
| X2 | 8c63b73d, after the café has its own order: the phone-only sentence is gone | PASS (the sentence did not show) |
| X3 | 8c63b73d, normal totals | NOT CONFIRMED: the café order is still "Being made" (I did not reach "Done"), so it is not in the totals yet. The screen shows "1 order" with no total line. The Sales tab was not checked |

Next pass: mark the café order done, then check the Sales tab totals; run the helper check with its seed; repeat the reconnect check with the publish path confirmed.

---

# Today's news, round 4, retest on 9fffb53f (tester only)

Commit: 9fffb53f (worktree /tmp/nt-news, detached). Local Worker, a demo cafe per check, owner sessions and a helper session. Scratch specs removed, local servers stopped. Nothing in the product changed or pushed.

| # | Check | Result |
|---|---|---|
| 2a | Live news, "Until we close today", then change words only (end kept): guest shows the new words; the old words are gone; one active schedule | PASS |
| 2b | Words change and end change, in every direction: close to remove, remove to close, one version each time; schedules: one active at each step | PASS |
| 2c | Timed end moved two minutes ahead in the local DB, scheduled job run: the new words leave the guest page at the end, schedules show cancelled and completed. The old words do not come back. The "Fresh pastries" news did not show on this cafe (no earlier news on this cafe), so "earlier news comes back" is not checked here | PARTLY: the words were still on the guest page after the job, while the schedule had completed. Needs a re-check, since this may be a page cache. Not confirmed as a bug |
| 3 | Two owner browsers change the same live news at the same time | NOT COMPLETED: the second browser's Publish button did not appear for its change, so the test stopped there. Needs a closer look at the stale-page case |
| 4 | Connection cut mid-change (non-GET requests aborted), then Try again | FAIL in this run: no "Couldn't reach NexTap" message and no Try again button appeared. The guest kept the old words (no two versions, no empty news). My change was lost without a message on the owner screen. Round 1 had the message and Try again working, so this needs a closer look |
| 5a | Helper without Publish changes: no Publish button on Today's news; the helper can still type and pick a choice | PASS (0 Publish buttons; the explanation text shows) |
| 5b | Helper without Planned changes: "An end needs the owner, or someone with Planned changes and Publish changes." when picking an end | PASS |
| 6 | Order history, normal totals, after a café order is finished | PARTLY: the order was confirmed and marked ready, then the history Sales tab showed "EGP 0", "1 confirmed order", "1 order without a price, not in the money". The test order had no price, so no real total. The phone-only sentence is gone. A priced-order check is still needed |

Pictures are with the owner's files.

## Notes for the coordinator

- My first run of the live-news test failed because my test helper looked only for "Publish". A timed news shows "Show it to guests" for its first publish. Fixed in the test helper, not in the product.
- The helper checks used rows I inserted in the local test database (helper identity, membership, and page grants for page:read, page:edit, and schedule:manage; no page:publish).

---

# Today's news, round 5, settling the four open items on 9fffb53f (tester only)

Commit 9fffb53f. Requests were stopped with page.route (not setOffline). Each customer read used a new browser context and a `?nocache=` query; server reads used the same URL with a no-cache header. Scratch specs removed, local servers stopped.

## 1. Connection cut mid-change: FAIL (serious, as the coordinator described)

- Setup: live news "Until we close today" showed the first words (guest: yes).
- Owner typed new words, Tab, then cut the connection and pressed Show it to guests and the confirm.
- Requests aborted by the test: exactly one, `PUT /owner/businesses/…/schedules/<id>` (the publish). The request truly failed.
- Owner screen: no "Couldn't reach NexTap" message, no Try again button, and still "Your new words will replace it." The screen looked as if the change was pending.
- Guest while offline: old words yes, new words no.
- After the connection came back (no Try again to press, nothing retried by itself): guest still old words, new words no, server page still old words.
- So the save was lost with no message and no retry. Customers never saw two versions and never saw no news. The owner was not told.
- Picture: r9-cut-offline.png.

## 2. Timed end: PASS in this run (the n7 result is not reproduced)

- Before any news: guest showed "Fresh pastries are out at 7:30 AM." (the cafe's default update).
- After publishing "Until we close today": guest shows the timed words, Fresh pastries gone from the guest (the live news replaces it, as designed).
- The active schedule's end was moved to two minutes ahead in the local DB, and its pending end row moved too. The scheduled job ran (status 200).
- Right after the job: guest without the timed words; server page without them, with Fresh pastries back.
- One minute later: guest and server still without the timed words.
- The earlier run (n7, round 4) showed the words still on the guest after the job. That run had changed the news three times before the timed end. I did not reproduce it here, and I have not found the cause. Probably the earlier changes left a schedule row that did not match the end I moved. Worth a look at the schedule rows after several changes.

## 3. Two browsers, both open first: PASS for the rule "one version, the later change does not silently win"

- Both browsers opened the news screen. Browser A published new words (Until I remove it). Guest: A's words, start words gone.
- Browser B then changed the words on its stale screen and pressed Tab. B showed no Publish or Show it to guests button. The reason: the banner "This page was changed on another phone or tab. Your last change isn't saved yet." with "Keep my change" and a second choice.
- Guest after that: A's words only. Server: A's words only. B's words were not published.
- Not tested: pressing "Keep my change" and "Use the other" in the banner.
- Picture: r9-two-browsers-b-after-change.png.

## 4. Order history totals with one priced, finished order: NOT CONFIRMED (blocked)

- Order: Espresso (menu price 45.00 EGP), table 3, guest sent 202.
- Owner: See the orders, Confirm order, then "Ready, tell the guest". The order is now "Ready, not collected (1)". The buttons offered: "Ready time+5 min" and "Close". No finish button appeared.
- History Sales tab: "EGP 0", "1 confirmed order", "1 order without a price, not in the money". So the order stayed unpriced and never finished, and there was no total.
- Question for the coordinator: which button finishes a ready order (collected, paid), or does the price get checked on a step I did not find? The test needs that step to produce a priced, finished order.
- Picture: r9-history-totals-priced.png.

## Earlier results still standing

Item 2 live-change steps (words only, close/remove/close): PASS in round 4. Helper without Publish changes and without Planned changes: PASS in round 4. Phone-only history sentence: PASS in round 3.

---

# Today's news, last round on dcd5fc01 (tester only)

Commit: dcd5fc01 (checked out from origin/claude/uiux-refactoring). Requests cut with page.route (aborted writes logged by method and path). Customer reads: new browser context with a `?nocache=` query, plus server reads with no-cache. Scratch specs removed, local servers stopped.

## 1. Connection cut, each write

| Write cut | Owner told? | Typed words kept | Try again | After the connection came back | Result |
|---|---|---|---|---|---|
| Publish (Show it to guests / confirm), aborted as POST owner/batch (2 requests) | A red message shows, but it is the wrong one: "Nothing was published. The catalog could not be published. Check the products and try again." No "Couldn't reach NexTap", no "We couldn't confirm" | yes | no | Nothing retried; no Try again; customers kept the old words; the new words were never published | FAIL: wrong message, no way to retry |
| Stop it now, aborted as POST …/cancel | yes: "Couldn't reach NexTap. Check your internet connection and try again." with Try again | yes (the news still shows on the guest page) | yes | Try again: the news stopped, schedule list empty, message cleared | PASS |
| Schedule save on its own | not run separately (the Stop cancel is a schedule call; the publish cut above was a batch call) | | | | NOT RUN |

Picture of the cut publish screen: r10-cut-publish-full.png (shows the wrong message above).

## 2. News removed or changed without publishing

- Changed words, not published: no "Publish my page" warning on the screen. Customers still see the old words (guest checked). PASS for the customer side; the warning was NOT seen.
- Removed, not published: the screen says "Removed. Guests stop seeing it after you publish. Undo", with the Publish button at the bottom. Customers still see the words until publish (checked). The "Publish my page" warning was NOT seen. Picture: r10-unpublished-remove-full.png.
- Timed news removed and published, then the end passes: NOT CONFIRMED. My test could not find the "Remove the news" control after a timed publish (two tries with different selectors). Needs one more run with that control found.

## 3. Several changes in a row, then the timed end: PASS

- Changes: words, end to remove, end to close, words again. Customers saw the last words only; one active schedule each time.
- The current row's end was moved two minutes ahead (its pending end row moved too). The job ran (200). Customers and server: the words were gone right after the job, and still gone one minute later. The earlier round-4 result (words still shown) did not come back.

## 4. Two browsers

- Keep my change: the banner "This page was changed on another phone or tab. Your last change isn't saved yet." shows with two buttons: "Keep my change" and "Use the other version". Keep: the banner goes, the publish button returns, and after publishing customers see B's words, not A's. PASS.
- Use the other version: B's text box took A's words, the banner went, and customers see A's words. B's words were not published. PASS. Picture: r11-use-other-version.png (if saved).

## Earlier results still standing

Round 4: live changes between the three choices (words only and end changes), helper without Publish changes, helper without Planned changes. Round 3: phone-only sentence in order history.

---

# Today's news, final retest on 5bdd2134 (tester only)

Commit 5bdd2134 (in branch head). Writes cut with page.route; each POST cut was logged by path. Scratch specs removed, local servers stopped.

## 1. Publish with the connection cut (news screen, English 390)

| Cut | Requests cut | Message the owner sees | Blames products? | Typed words kept | Try again | After online | Result |
|---|---|---|---|---|---|---|---|
| POST /owner/batch | none: my cut matched no request, so the publish did not go through /owner/batch on this screen | none | no | yes | no | the save went through (guest has the new words) | NOT TESTED (the cut did not happen) |
| POST /publish | POST …/publish (1 request) | "Couldn't reach NexTap. Check your internet connection and try again." with Try again | no | yes | yes | Try again: saved; guest shows the new words; the message cleared | PASS for "not blaming products" and "Try again works". Deviation: the coordinator expected "It may have been published, check the page" for /publish. That wording did not show |
| Arabic, 320 px, POST /publish | — | — | — | — | — | — | NOT COMPLETED: the page closed during the test, twice (test harness error, not checked further) |

Pictures are with the owner's files.

## 2. "Publish my page first" warning, removed news, timed end: PASS

- Old news published (Until I remove it), then removed without publishing, then "Until we close today" picked.
- The warning shows above "Show it to guests". Its button publishes the change: the guest no longer shows the old words.
- New timed words published: guest shows the new words, not the old.
- The new timed end was moved two minutes ahead; the job ran (200). Guest: new words gone, old (removed) words not back. One minute later the same.
- Picture: r12-warning-old-news.png.

## Summary of this retest

- Publish cut: the connection message and Try again work on the /publish path, and the message does not blame products. The /owner/batch path was not reproduced by this test. The "may have been published" wording for /publish was not seen.
- Arabic 320 publish cut: not completed.
- Warning and removed-news-after-timed-end: pass.

---

# Normal Publish with the connection cut, Home and Products (tester only)

Commit: ea1d4ef2 (origin/claude/uiux-refactoring at the time). Scratch specs removed, local servers stopped.

NOT COMPLETED. I could not get a pending change that shows the Publish button on either screen, so no request was cut.

| Screen | Change I made | Publish button shown after the change | Requests Publish sent | Result |
|---|---|---|---|---|
| Home (overview), English 390 | Looked for a text box, a switch, and an order-mode button ("Delivery"). None produced a pending change | no | none | NOT COMPLETED |
| Products (catalog), English 390 | A product price changed (45.00 to 77.00) | no | none | NOT COMPLETED |
| Products, sold-out switch (earlier attempt) | Espresso sold out | no (the switch saves at once, the note says "Guests now see it as sold out. It comes back by itself at 4 AM.") | none | not a pending change |
| Home, Arabic 320 | Same as Home English | no | none | NOT COMPLETED |

Pictures are with the owner's files.

What is needed: the exact step on Home and on Products that leaves a pending change with the Publish button (for example "Save" on the product edit sheet, or a Home setting). Once I have it, the batch cut and the /publish cut run as planned, English 390 and Arabic 320 with a fresh browser.
