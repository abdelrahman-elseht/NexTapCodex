# Staff app test, 2026-12-25

Branch: claude/uiux-refactoring at 44aa3b69 (cloned, no commits or pushes made; no product code changed).
Local only: worker on 8787 (state .wrangler/e2e/staffcheck), staff app 4193 (NEXTAP_LOCAL_BROWSER_IDENTITY=staff), owner app 4194. Scripts in a scratch folder (not in the repo).
Browser: Playwright, Chromium from /opt/pw-browsers. Pictures: staff-app-test-pics/ next to this file.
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

---

# Retest, 2026-12-25 evening (branch at baeaa526, fixes 8e147caa and the merge)

Local stack restarted after the sandbox reset (worker 8787 with the same state, staff 4193, owner 4194). Pulled claude/uiux-refactoring with fast-forward only; no product code changed, nothing pushed.

## The three bugs: fixed

1. **Double press on Archive the colours**: now one archive request (EN 390, was two).
2. **Double press on Assign the card**: now one request, the screen says "Card change recorded." with no false error (EN 390, was two requests and a false "record changed" error).
3. **Second decider on an address request**: now "Someone else already answered this request. The list now shows their answer.", the sheet closes (EN 390; was "no longer there"). The worker now answers slug_request_conflict for an answered request.
4. **Create the page** (the missing main page sheet): now says "Still needed: business type, page address." and the hint drops to "page address" once a type is picked (EN and AR, 320 and 390 wording checked).

## Grey buttons say what is missing

Checked in EN and AR at 390 and 320 px. Each grey button shows a "Still needed: …" line (AR "المطلوب أولًا: …") that names what is missing, and the line goes once the field is filled:

- Takedown sheet, "Turn the page off": "Still needed: the reason." → gone after typing, button enabled. Passed both locales, both widths.
- Address decision, "Reject the address": "Still needed: your reason." → gone after typing. Passed both locales, both widths.
- Missing main page, "Create the page": "Still needed: business type, page address." → "page address" after a type is picked. Passed both locales, both widths.
- Card, "Assign card": "Still needed: target page ID, audit reason." → gone after both are filled. Passed both locales, both widths.
- New business form (directory): "Still needed: business name, business type, page title, page slug." → name removed after typing. Passed EN 320 and AR 390.

## Earlier passes, rechecked (nothing broke)

- Takedown: Keep it open changes nothing; double press sends one request; reason saved; reopen works (EN 390 regression run).
- Publish planned change: Not now sends nothing; confirm sends one request (EN 390).
- Address approve: one decision request; new address 200, old 200 (EN 390).
- Layout: no horizontal overflow on 9 staff routes at 320, 390 and 1440, EN and AR.

## Found now (small)

1. On the publish planned change sheet, the status line "Schedule sent for publishing." shows twice on screen (EN and AR). Seen before too, not new. Check whether one of the two lines is meant to be there.
2. The audit API (GET /admin/businesses/biz-test-001/audit) does not return the reason of a takedown; the reason is stored in the local table takendown_events (checked). Question below.

## Still not checked

- Grey buttons not checked: palette creator, branches and page archive dialog (LifecycleDialog), business archive, plan tier. Only the five above.
- Big screen (1440 px) for the grey-button hints and sheets.
- The planned closing's Closed and Open on the page, cancelling a closing.
- Address taken meanwhile; two staff at the same time (only two tabs, one after the other).
- Plain fixes S-8, S-11, S-12, S-15, S-16 (long names), S-17.
- Permissions for a staff member without the right; lost connection; browser Back; unsaved typing.
- Comparison with 24da8a90.

## Questions for the coordinator

- Should the audit screen show the reason of a takedown or a decision? Today the audit API has no reason field, only the takedown table keeps it.
- Is the second "Schedule sent for publishing." line on the publish sheet intended?

Pictures for this retest: staff-app-test-pics/retest-*.png (the takedown sheet at 320 px, the new business form at 320 and 390 px).

---

# Retest 2, 2026-12-25 late (branch at 3ce83995)

Stack restarted again after a sandbox reset (worker 8787 same state; staff 4193; owner 4194). Pulled with fast-forward only. No product code changed, nothing pushed. Local data changed by the tests: the test business's plan (tier 3 → 2 in EN, 2 → 3 in AR), the test page's address changes, and three local staff rows (e2e-auditor, e2e-inventory) added to the local database. Local only.

## Passed

1. **Failed publish (Profile factory)** — EN 390, AR 320. The failure is injected in the browser (a 503, then a 409 that stands for a revision conflict), so this is a simulated failure, not a real one.
   - The reason ("Couldn't publish" and the message with its code) and "Try again" show under the publish button, inside the same box.
   - Try again still failing: the reason shows again, one publish request per press.
   - Try again working: "Published · Customers see the new version now.", and the error box goes.
   - Simulated 409: "This changed since it was loaded. Refresh, check the latest version and try again." (EN), with Try again.
   - Not checked: a real revision conflict from another phone.
2. **Plan change (business settings)** — EN 390 and AR 320.
   - Choosing a tier and typing a reason: the question says what changes, what stops or starts and the photo limit ("Stops: cashier ring, analytics, photo setup helper", "Photos per page: 65 (now 135)"; AR the same).
   - Not now: no request.
   - Double press on the confirm: one plan request.
   - After: "Plan updated. 1 of 1 live page republished." (EN) and "تم تحديث الخطة وإعادة نشر صفحة واحدة." (AR).
   - The grey Update plan button says "Still needed: the reason." until a reason is typed.
3. **New business, its own screen** — EN 390.
   - Normal setup: "Business and main page created."; one business with that name in the list (checked through the staff API, not by looking at the list screen).
   - Half-failed setup (address already used): the business is created, the page is not, and the message is "That page address is taken or not valid. Choose another address and try again." The message does not say the business was created (see Found).
   - Retry with a free address on the same screen: "Business and main page created."; still one business (no duplicate).
   - Back link: goes to the business list. Browser Back returns to the form with the typed name still there.
4. **Schedule status line** — EN 390 and AR 320: "Schedule sent for publishing." / "تم إرسال طلب النشر." shows once. Fixed.
5. **Palette creator** — EN 390 and AR 320.
   - Grey Create palette: "Still needed: English name, Arabic name." then "Arabic name", then none.
   - Lost connection on create: "The request could not reach the staff service. Check your connection and retry." (AR: "تعذر الوصول إلى خدمة الفريق…"). The typed name stays.
   - Back online and pressing again: one palette created, "Palette saved. Guests see the change after the owner's next publish."
6. **Branches** — EN 390, AR 320 (create only in AR).
   - Grey Create branch: "Still needed: parent page, page title, slug." then shrinks as each is filled.
   - Created: "Branch “…” created." (EN).
   - Archive dialog (EN 390): "Archive this page? … Reason for this action · Still needed: the reason." Confirm is grey until a reason is typed, then one archive request on double press.
7. **Permissions, a real read-only identity** — set with the x-local-test-staff header, the staff server started without the forced identity (see Found 4).
   - Auditor (read, leads:read only) on Profile factory and Business settings: "Your staff account does not have access to this business or operation. Ask a NexTap administrator to review your grant." (Profile factory shows a Request ID); no Publish, Turn off or Save buttons.
   - Auditor on New address requests: the same no-access message.
   - Auditor writes refused by the Worker (403): availability, publish, plan-tier, page archive, palette archive.
   - Inventory role (AR 320): the same no-access message on the same screens.
8. **Layout** — the 1440 px takedown sheet (EN) passed: cancel changes nothing, double press one request, reason saved.

## Found

1. **Half-failed business setup says only the address is wrong.** The business is created but the message does not say so, so a tester may create it again. Question for the coordinator below.
2. **Auditor sees write buttons on some screens.** On Palettes the auditor sees Edit, Clone and Archive; pressing Archive is refused (403), but the screen shows no reason up front. On Cards, Manage and Replace card show. These are the S-10 items ("people without the right see full forms, then forbidden"), not built yet.
3. **Auditor on Business settings and Cards sees "Retry" buttons** (no reason shown on those screens, except the Request ID on Profile factory). Retry does nothing useful for a missing right.
4. **Test setup, for future testers:** with NEXTAP_LOCAL_BROWSER_IDENTITY=staff the dev server adds the test-admin identity to every request, whatever the browser header says. My first auditor run therefore acted as admin (it turned the page off and published it). I restored the page to open (checked) and restarted the staff server without that variable for the real permission tests. The earlier permission results in the first runs of this section are void.

## Not checked

- Real revision conflict on publish (only simulated).
- Plan change at 1440 px; AR plan change at 390 px.
- Half-failed setup from a real closed tab; starting another business from the new-business form after a half-finished one.
- Business list screen looked at after the new business (only checked through the API).
- Archive dialog in AR (the AR branch row was not found by my test; not investigated).
- Grey hints on the business archive / restore dialog and the page restore dialog.
- Inventory role on Palettes and Cards in English; auditor on Cards in Arabic.
- Lost connection on publish, plan change and new business (palette create only).
- Unsaved typing on the profile page and settings (Back and reload).
- 1440 px for the hints and most sheets.
- Comparison with 24da8a90.

## Questions for the coordinator

- For a business that is created but whose page fails, should the message say the business was created and that Retry only makes the page?
- Should the auditor's Palettes Edit/Clone/Archive and Cards Manage be hidden now, or wait for S-10?

Pictures are with the owner's files.

---

# Retest 3, 2026-12-25 night (branch at 23cc092f: S-5, S-7, S-10)

Local stack restarted after a sandbox reset. The staff server runs without the forced identity, so each context sends its own x-local-test-staff header. No product code changed, nothing pushed. Local data added for this test: staff rows e2e-editor, e2e-publisher, e2e-auditor and e2e-inventory, each with a business grant on the test business, and some schedules, palettes and an announcement draft. Local only.

## Passed

1. **Overview (S-5)**, administrator and editor, EN 390. The overview shows Business status, Recent activity, Branches and pages, and one line "Business settings / Brand, QR code, plan, name, archive" with a button. The old settings are in Business settings: brand, QR look, plan, name and archive all show there for the administrator.
2. **Planned change screen (S-7)**, EN 390 and AR 320.
   - The list has "New planned change" and per item Edit, Publish schedule, Cancel schedule.
   - New planned change opens its own form. Save draft is grey until the announcement is filled.
   - Lost connection on Save draft: "The request could not reach the staff service. Check your connection and retry." (AR: "تعذر الوصول إلى خدمة الفريق…"). Going online and saving again: "Draft saved. Publish it from the list." One draft is created, no duplicate.
   - Edit on a draft, then browser Back and Forward: the typed text is still there.
   - Publish from the list: Not now sends nothing; a double press on "Publish it" sends one publish request, with "Schedule sent for publishing." once.
   - Planned changes at 1440 px: save and lost-connection messages look right.
3. **Rights with real accounts (S-10)**, against the Worker matrix.
   - Administrator: nothing greyed on the profile, settings, cards, address requests, branches or palettes. Every button enabled that the Worker allows.
   - Publisher (EN 390): Publish, Open, Hide and Turn off enabled. Plan, business archive, cards, address requests and palettes grey, each with "Your role (Publisher) can't … Ask …".
   - Editor (EN 390): Publish, page open/hide/turn off, plan, archive business, address decisions, palette changes and branch archive grey, each with the role and who to ask. Schedule and branch creation enabled, as the Worker allows. AR 320: "دورك (محرر) لا يسمح بنشر التغييرات المجدولة. اطلب من ناشر أو مسؤول." (matches).
   - Auditor (EN 390): all writes grey with their hints (including "Your role (Auditor) can't add or change planned changes. Ask an editor or an administrator.").
   - Inventory (EN 390): Cards Manage and Replace card enabled (the Worker allows inventory assignment); publishing, plan, palettes and address decisions grey with hints.
   - Worker write matrix (11 write routes, invalid bodies so that only the role check decides; 403 = refused by role): publish, availability, page archive, address decision, card assignment, plan tier, branch create, palette create, palette archive, business archive and schedule publish all match the roles in security/capabilities.ts and the grants. Schedule cancel is allowed for editor, as the UI shows. The Worker refused every write the role should not do.
4. **Half-failed new business (item 4)**, EN 390 and AR 320: "The business was created; only its page is missing. That page address is taken or not valid. Choose another address and try again." (AR: "تم إنشاء النشاط، والناقص صفحته فقط…"). Retry with a free address: one business, page created.
5. **Unchecked list from last time**
   - Publish while offline (profile): "Couldn't publish / The request could not reach the staff service…" with Try again; Try again online: "Published". EN 390 and AR 320.
   - Overflow: no horizontal overflow on 9 routes at 320, 390 and 1440 px, EN and AR.
   - Palette creator and branch creation: passed in the earlier retest; not rerun.

## Found

1. **Save draft on the planned change form stays enabled while the Arabic announcement is empty.** Clicking it does nothing (the Arabic field is required by the browser, so the click is refused with no message on screen). The grey hint does not name the Arabic announcement either, so the rule "grey says what is missing" is broken for this form. Steps: New planned change, type only the English announcement, press Save draft. Picture: sched2-en-390-new.png shows the form.
2. **Business settings: unsaved typing is lost on browser Back then Forward.** On Settings, type a new business name without saving, press Back and then Forward: the field shows the saved name again. On the planned change form the typed text survives the same steps. Unsaved-typing rule: settings should keep it or ask first.
3. **Recent activity on the overview shows raw IDs**, for example "5f3e5fda b9ee 4aad a06e 53d32e3e7ff6 · Page · Done", next to each entry. Plain words should replace them.

## Not checked

- Arabic for the rights greys on every screen (only the editor's schedule grey in AR 320 and the planned-change form in AR 320).
- Arabic 320 for the overview; the administrator's overview at 1440 px (layout overflow was checked, not the look).
- Archive dialog in AR (branch row lookup failed in my test, not investigated).
- Business archive and page restore dialogs with a reason (grey hint and double press).
- Real revision conflict on publish; a planned change with a clash across two staff members.
- Address "taken meanwhile".
- Permissions beyond these five roles (no other role exists locally).
- Comparison with 24da8a90.

## Questions for the coordinator

- Should Save draft on the planned change form show "Still needed: the Arabic announcement" (and be grey) until the Arabic text is typed? It is currently enabled but silently refused.
- Should Settings keep unsaved typing across Back and Forward like the planned change form does?

Pictures are with the owner's files.

---

# S-8 round, 2026-12-26 (commit f8f140ba, staff build from claude/uiux-refactoring)

Local test data only. No product code changed, nothing pushed.

## Passed

1. **Save draft names the missing Arabic announcement (finding 1).** EN only: Save draft is disabled and reads "Still needed: the announcement in Arabic." Fill the Arabic text and it turns enabled.
2. **Unsaved business name survives Back and Forward (finding 2).** On Settings, typed name "E2E typed s8 spa", then in-app navigation to Branches & pages and browser Back: the typed name is kept. Note: a full page reload loses it (the app keeps it in memory only), so a reload was not counted as a failure.
3. **No raw IDs in Recent activity (finding 3).** Overview, EN 390: entries read "Schedule · Done …" and "Published page · Done …". No UUID or hex id strings found. Picture: s8-overview-en-390.png.
4. **New words.** "Page details" and "Owner invitations" show in EN and AR. Source grep: no visible "Profile factory", "مصنع الملفات", "Owner grants" or "منح المالك" in apps/staff. Only a code comment in staff-wording.ts (line 198) still has the old word; it is not shown to users.
5. **Old links and menu items.** All 17 menu routes open in EN and AR at 390 px with content, no blank screen, no page errors: overview, branches, page details, owner invitations (/grants), media, schedules, analytics, leads, cards, manufacturing, address requests, audit, recovery, palettes, settings, staff access, new business.
6. **Cards: deactivated, retired and active cards (item 3).**
   - Card BATCH-0159…-0001 set to disabled through the state route. Its Manage panel: "Assign card" is disabled. Arabic text: "تعطيل البطاقة / هذه البطاقة متوقفة ولا يمكن تغييرها." (This card is stopped and cannot be changed.) Picture: s8-card3-en-A-manage.png.
   - The disabled card kept its existing page assignment (page-test-001) after disabling. Assigned cards are not changed by the disable.
   - Active card BATCH-CFCC…-0001 (not assigned at first): "Assign card" enabled, the sheet "Point this card at this page?" opens, "Not now" sends no request.
   - Replace card on the assigned active card (EN and AR): the replacement list has only the unassigned inactive card (BATCH-5866…-0001). The disabled card is not offered. "Cancel" sends no request.
   - Retired cards: the UI has no retire action and no retired card exists locally, so only the server rule was checked (domain/cards.ts line 86: disabled or retired cards refuse assignment, 409).
7. **Rights greys in Arabic (item 4).** Address requests (slug-review) for auditor, inventory and editor: Approve and Reject all disabled, hint "دورك (… ) لا يسمح بالرد على طلبات تغيير العنوان. اطلب من مسؤول." (Your role can't answer address change requests. Ask an administrator.). Cards for auditor: blocked with "دورك (مراجع) لا يسمح بعرض البطاقات أو تغييرها." Inventory on cards: Manage buttons present (inventory can edit cards).
8. **Arabic archive dialogs (item 4).**
   - Branch archive ("أرشفة الصفحة؟"): reason field, hint "المطلوب أولًا: سبب الإجراء.", confirm disabled until a reason is typed, Cancel sends no request. The main page's Archive is disabled with "لأرشفتها، أرشف النشاط كله." (to archive it, archive the whole business).
   - Business archive ("أرشفة النشاط؟"): "ستصبح كل الصفحات غير متاحة للعامة. سيفقد المالكون الوصول إلى مساحة العمل حتى الاستعادة." Reason hint, confirm disabled, Cancel sends no request.
9. **Page restore dialog and one request (item 4).** Archived test branch shown with "Show archived" on Branches. Restore dialog, AR: "استعادة الصفحة؟ / سيعود الرابط والمنشورات إلى حالة الإتاحة السابقة." Reason hint, confirm disabled until a reason is typed. A double press after the reason sent ONE restore request. Page restored afterwards (local data).
10. **Real publish conflict (item 4).** Another change moved the draft revision while the profile page was open, then Publish was pressed. EN: "Couldn't publish / This changed since it was loaded. Refresh, check the latest version and try again." with Try again. AR: "تعذر النشر / تغيّر هذا منذ تحميله. حدّث الصفحة وراجع أحدث نسخة ثم أعد المحاولة." One publish request sent, no silent failure. Picture: s8-realconflict-en-390.png.

## Found

1. **"Start a new schedule instead" is gone (item 5, compared with 24da8a90).** In 24da8a90, while editing a planned change, a button beside the form let you start a new one. Now, while a planned change is open for editing, the only button on the form is "Save draft" and the "New planned change" button is hidden. Leaving the edit and pressing "New planned change" still works (tested, EN 1440). So nothing is lost for good, but the in-place button is missing. Question for the coordinator below.

## Compared with 24da8a90 (item 5)

- All 17 menu routes are still there. All staff files from 24da8a90 still exist.
- Renamed, not removed (same action, new wording): "Approve request" and "Reject request" (now Approve and Reject), "Takedown" and "Temporarily disable" (now Turn off), "Edit schedule" (now Edit planned change), "Save schedule draft" (now Save draft), "New schedule" (now New planned change), "Keep active" (now the Cancel button in the deactivate dialog), "Profile factory" (now Page details), "Owner grants" (now Owner invitations), "Start a business" (now in the business list, staff-labels.ts).
- Changed in commit 3e0c8f31 (the commit message does not say why): the tap-report CSV used fixed columns "UTC day, WhatsApp, Phone, Directions". Now the columns come from the page's own tracking options. Not tested: the CSV download itself.
- Export and download labels are the same as in 24da8a90 (Export CSV, Download batch, Download all).
- The only missing in-place action found is "Start a new schedule instead" (Found 1).

## Not checked

- EN text of the disabled-card hint (only AR read). Button state checked in EN.
- Retired card (no UI, no local retired card).
- Arabic greys for schedules, media and leads (only address, cards, and archive dialogs were read in AR).
- Rights greys at 1440 px in AR.
- The tap-report CSV download after the change.
- Address "taken meanwhile" and a schedule clash between two staff members (still open from earlier rounds).
- Lost connection on the business form (still open).

## Questions for the coordinator

- Should the planned change form get back "Start a new schedule instead" while editing (24da8a90 had it), or is removing it on purpose? Leaving the edit and using "New planned change" works today.

## Local data left behind (test only)

- Card BATCH-0159…-0001 disabled, still assigned to page-test-001.
- Card BATCH-CFCC…-0001 assigned to page-test-001 (active).
- One new inactive card BATCH-5866…-0001 (from the seed batch).
- Page quick-actions per row restored to 5. Page restored to available.

Pictures are with the owner's files.

---

# Cards screen, 2026-12-26 (commit 6c9b3225, claude/uiux-refactoring)

Local test data only. No product code changed, nothing pushed. Stack restarted for this round (worker and staff dev server on 4193).

## Real bugs

None found in the Cards screen.

## Passed

1. **One short row per card, no overflow.** Rows show a short code (for example 0159A7A7-0001) with the page and batch, and a state badge. EN and AR at 320 and 390 px: no horizontal overflow, no row overflow. The sheet shows the full number (BATCH-…-0001, about 45 characters) on its own line, LTR in AR, with no overflow at 320 px. Pictures: c6-en-320-list.png, s8-card3-en-A-manage.png (older), c6-*-sheet.png.
2. **Assign by page name.** The page picker shows the page name ("Synthetic Profile"). Assign needs a reason (the hint "Still needed: …" shows until both are set). The sheet asks "Point this card at this page?" and then "Assign the card". One assignment request per confirm. A double press on "Assign the card" sent ONE request (EN 390 and AR 320). "Not now" sends no request. The list then shows the new state ("Opens Synthetic Profile"). Observed: assigning an inactive card makes it active.
3. **Replace.** "Replace card" on an active, assigned card. The replacement picker lists only unassigned inactive cards. Reason needed. Confirm "Replace this card?" then "Replace". One request on double press (EN 390, AR 320). Old card becomes disabled and keeps the page; new card is active and assigned to the same page. Message "Card replaced." / "تم استبدال البطاقة."
4. **Deactivate.** "Deactivate card" with reason. Confirm disabled until the reason is typed (hint "Still needed: the reason."). Confirm sends one request on double press (EN 390, AR 320). State shows "Deactivated". AR confirm text: "تأكيد التعطيل", body "تتوقف البطاقة عن فتح صفحتها، ولا يمكن تشغيلها مرة أخرى من هنا."
5. **Filters and search.** State filter: All states, Not in use, Active, Deactivated, Retired. "Deactivated" shows only the four disabled cards. Page filter: All pages, Synthetic Profile, and the branches; a branch with no cards shows "No matching cards". Search by short code: "6E37A6EB" finds two cards, lower case "6e37a6eb-0002" finds one, full serial finds one, "zzzz" shows "No matching cards".
6. **Deactivated cards cannot be assigned or changed.** A disabled card's sheet shows only "Not now" and "This card is turned off for good and cannot be changed." (AR: "هذه البطاقة متوقفة ولا يمكن تغييرها."). No assign, replace or deactivate buttons. Replacement lists never offer disabled cards. Active cards keep working. Retired cards: no UI to make one and none local; the server refuses (domain/cards.ts line 86).
7. **Double press.** Assign, replace and deactivate each sent one request on a double press (EN 390; assign and deactivate also AR 320).
8. **Another person changed the card first (EN 390).** Another person disabled the card; then "Deactivate card" from the stale view gave: "This record changed after it was loaded. The list was refreshed; choose it again and retry." Nothing overwritten: the card stayed disabled with the other person's state and revision.
9. **Rights (item 6).** Editor and publisher: the whole card screen is blocked with a message that names who to ask. EN (editor): "Your role (Editor) can't see or change cards. Ask someone with the Inventory role or an administrator." AR (editor): "دورك (محرر) لا يسمح بعرض البطاقات أو تغييرها. اطلب من موظف بدور إدارة المخزون أو مسؤول." Inventory role: all three actions on (Replace, Deactivate on; Assign is grey only because the page and reason are not set yet).

## Partly checked

- Item 4 in AR: one run of the stale deactivate showed the sheet already refreshed to the other person's "turned off" state, not a message. So no conflict message was seen in AR (EN shows the message). The data was not overwritten. Not repeated: no spare active card left.

## Small notes (not bugs)

- In the sheet for a card already on Synthetic Profile, the hint reads "Still needed: another page, the reason." That is correct (you need to choose another page to assign), but "another page" may read oddly. Wording only.
- No role can reach a grey button on this screen: the list needs the Inventory right, so editor and publisher get the blocked screen instead of greys. This is what the server enforces (routes/staff-admin.ts line 222). Question for the coordinator below.

## Checked earlier (f8f140ba round, not repeated)

- Plain words "Page details" and "Owner invitations"; grey Save draft naming the missing Arabic announcement; typed business name kept on Back and Forward. All passed in the S-8 round above.

## Not checked

- Retired card (no UI, no local retired card).
- Arabic conflict message on the Cards sheet (see Partly checked).
- Editor (EN and AR) and publisher (EN) confirmed blocked. Publisher in AR and auditor on Cards not run this round (earlier rounds: auditor blocked too).
- Staff with the Inventory right at 1440 px (layout not checked at 1440).

## Questions for the coordinator

- Should editor and publisher see the Cards list read-only? Today the list needs the Inventory right, so they only see the blocked message and no grey buttons. Current behaviour matches the server rule; the request asked for grey buttons.
- Should the Assign hint say "a different page" when the card is already on that page?

## Local data left behind (test only)

- Cards in the local D1 are mostly disabled now (the tests replaced and deactivated them). Active: none. Inactive: none after the last test.
- Page quick-actions unchanged since the S-8 round. Page available.

Pictures are with the owner's files.
