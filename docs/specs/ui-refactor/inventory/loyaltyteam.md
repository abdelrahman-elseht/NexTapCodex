# Audit report, area L: Loyalty, Team, Help and Sign-in (owner app)

Scope: LOYALTY, TEAM, HELP, SIGN-IN in the owner app. Code read-only in `uiux`. Browser checks on local demo data only (Worker 127.0.0.1:8787, owner app 127.0.0.1:4194). Specs and pictures are in `audit/loyaltyteam/`.

How to read this:
- "Browser" = seen in a real run (picture and text dump saved). "Code only" = read in code, not run.
- Pictures: only four were opened and looked at directly (loyalty/01-off, team/10-many-people, signin/01-email, team/21-member-loyalty). The rest are described from their text dumps (`*.txt` next to each picture). Visual checks of the other pictures are still to do (see Screenshot gaps).
- Labels: PURPOSE, COMPETING, CROWDED, SPEED, FEEDBACK, MOTION, WORDS, LAYOUT, DUPLICATE, BUG, MISLEADING (a screen, word, badge or message makes a person believe something untrue), MISSING (a moment where a person needs a screen, message, way back or action and none exists).
- Severity: high / medium / low.

---

## Screen index

| ID | Screen | Who sees it | Seen in |
|---|---|---|---|
| L1 | Loyalty stamps (full, plan tier 4) | Owner, manager | Browser |
| L2 | Loyalty stamps, tier 3 (cashier part only) | Owner | Browser |
| L3 | Loyalty stamps, tiers 1-2 (locked) | Owner | Browser |
| L4 | Staff setup `/owner/staff` (business picker, "staff phone" confirm, failures) | Anyone signed in on a phone | Browser (picker only) |
| L5 | Cashier mode phone list and lock/unlock | Owner, manager | Code only (cashier-mode label box seen in browser) |
| T1 | People & access (team list, invite, invitations) | Owner | Browser |
| T2 | Manage page access (per-person checklist, inside T1) | Owner | Browser |
| T3 | Team member's own view (reader, and no-grant member) | Team member | Browser |
| A1 | Access landing `/owner` (business and page pickers, no-business, service-off) | Any signed-in person | Browser |
| A2 | Invitation page `/owner/invitations/:token` | Invited person | Browser (mocked outcomes) |
| S1 | Sign-in: email step | Anyone signing in | Browser |
| S2 | Sign-in: code step and its errors | Anyone signing in | Browser |
| S3 | Signed out during work (save answers 401) | Owner | Browser |
| H1 | Help home | Owner | Browser |
| H2 | Help search: results / nothing found | Owner | Browser |
| H3 | All jobs / All screens lists | Owner | Browser |
| H4 | Screen help (one screen's topics) | Owner | Browser |
| H5 | Topic page (steps, "Show me in the app") | Owner | Browser |
| H6 | Lesson running on the real screen (bubble and bar) | Owner | Browser |
| H7 | Tour offer card (on each page, first visit) | Owner | Browser |
| H8 | Lesson "nothing to work on" (cashier-off with no staff) | Owner | Browser |

Total: 24 screen or state groups (about 60 distinct states). Browser-seen states: about 45. Code-only states: about 15.

---

## L1. Loyalty stamps (tier 4, full)

**For:** The owner sets up the stamp card, the cashier PINs and the cashier phone, fixes a guest's count, removes a guest card, and sees the last 14 days.

### Everything on it (browser, text in `shots/loyalty/01-off-en.txt`)

| Item | What it does | Where it leads or saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| "How to do this" | Opens the help lesson list for this screen | Help | Always | Second |
| "Show me this page" | Starts the page tour | Tour | Always | Second |
| Stamps are on (checkbox) | Turns the program on or off | Saved only with "Save program" | Always | Main |
| Stamps for one free item (number, 2–20) | Stamps needed for a free item | Saved with "Save program" | Program on or off | Main |
| Wait between stamps on one card (number + min/h/d) | Blocks a second stamp on the same card for this time (0 = no wait) | Saved with "Save program" | Always | Main |
| Free item (English) / (Arabic) | Name of the free item, in both languages | Saved with "Save program" | Always | Main |
| Most stamps one cashier can give a day (number) | Daily cap per cashier, default 200 | Saved with "Save program" | Always | Second |
| Time to undo a stamp (minutes, 1–120) | How long a cashier can take back a wrong stamp | Saved with "Save program" | Always | Second |
| Minimum order for a stamp (money) | Orders below this give no stamp (0 = any) | Saved with "Save program" | Always | Second |
| Line under the guest's number at checkout (3 radio choices: From my program / My own text / No line) | What guests read under the number box | Saved with "Save program" | Always | Second |
| Group orders (radio: one stamp for the guest who sends / a stamp for each guest) | How stamps work for table-group orders | Saved with "Save program" | Always | Second |
| Save program | Saves all of Program | Server | Always | Main |
| Cashiers and PINs: Name, Role (Cashier or Manager only; a cashier with Tables set is listed as Waiter), PIN (4–6 digits), Tables (waiter, tier 4 with on-site orders), Add | Adds a cashier | Server | Always | Main |
| Per cashier row: role label, "Tables" (tier 4), "New PIN", "Turn off" / "Turn on" | Changes one cashier | Server | Always | Main |
| Cashier mode: label box and "Turn on cashier mode on this phone" | Sets this phone as a counter phone and reloads `/owner/` | This phone | Always | Main |
| Counter phone list with "Turn off" | Removes a counter phone | Server | When phones exist (none in test) | Rare |
| Last 14 days (table: Day / Stamps / Free items / Undone, and per-cashier totals) | Daily summary | Read only | Always | Second |
| Fix a guest's stamps: phone number field, Find, then +/- and Confirm change | Changes one card's stamp count | Server | Program on | Second |
| Remove a guest: phone field, Remove, then "Yes, delete the card" | Deletes one card, stamps and history | Server | Always | Rare |

### States (browser unless noted)

| State | How it happens | Exact words (EN) | What they can do | Picture |
|---|---|---|---|---|
| Program off, new business | First visit, defaults: 8 stamps, "A free drink", 30 min, cap 200, undo 10 min | Program hint "Not on yet. Press 'Save program'…" when the box is ticked but not saved; "Still on…" when turning off | Edit, save | loyalty/01-off-en-390-full.png (viewed) |
| Wrong values | Out of range, e.g. stamps 1 or 25 | "Use 2 to 20 stamps.", "Fix the boxes marked in red above." | Fix and save | loyalty/02-wrong-all |
| Wrong free-item name (empty) | Save with empty name | Red message under the box | Type a name | loyalty/03-wrong-reward-empty |
| Saved, program not live yet | First save | "Saved. It works now." | Nothing more | loyalty/05-first-save |
| Saved, program on, page not published | Save while the page is live but not published | "Saved. Stamping uses it now. Your page changes when you publish." + link "Go to Pages" | Go to Pages | Code and text |
| Lowering the number with guests | Guests hold cards | "Guests keep their stamps. Anyone who already has N or more gets the free item at their next stamp." | Save or cancel | loyalty/26-lower-to-3 |
| Raising the number with guests | Guests hold cards | "Guests keep the free items they already earned. Only new stamps count toward the new number." | Save or cancel | loyalty/27-raise-to-8 |
| Guest found | Type a phone number, tap Find | Card: "Latest stamps: dates (+N with no date) · last by <cashier> · Free items: dates" | Fix count, Remove | loyalty/22-find-holder-3, 25 |
| Fix confirm | +/- then Confirm change | "Change stamps from X to Y?" | Confirm or cancel | loyalty/23-fix-confirm-question |
| Fix saved | Confirm | Saved note in the fix card | — | loyalty/24-fix-saved |
| Guest not found | Unknown number | "No card for this number." | Try another number | loyalty/21-find-unknown |
| Remove asks | Tap Remove | "Yes, delete the card" | Confirm or cancel | loyalty/28-remove-asks |
| Guest removed | Confirmed | "Guest removed." (in the Remove card) | — | loyalty/29-remove-done |
| 14 days: no guests | Nothing yet | "0 guest cards in total." / "No stamps yet." | — | loyalty/01-off |
| 14 days with data | Stamps given | Table and per-cashier totals; "Check: … stamps in 7 days" flags | Read only | loyalty/30-last-14-days |
| No cashiers yet | Fresh business | Empty list (add form only) | Add a cashier | loyalty/40-staff-empty |
| Cashier added | Add works | "Cashier added." under the add form | — | loyalty/42-cashier-added |
| PIN too short | Under 4 digits | Red message under the PIN | Fix | loyalty/41-pin-short |
| Duplicate name / duplicate PIN | Same name or same PIN | Code messages: cashier_name_taken, cashier_pin_taken | Change | loyalty/43, 44 |
| Manager needed | Adding a counter phone without a manager | "Add a manager first…" (manager_pin_required) | Add a manager | Code and browser (409 seen) |
| Only manager turned off | Turn off the last manager | "This is your only manager…" with "Turn off anyway" / "Keep" | Confirm or keep | loyalty/49-last-manager-asks |
| Turn off / on | Tap Turn off | Row moves down the list (order changes) | Turn on again | loyalty/48-cashier-off |
| Cashier list (Arabic) | Arabic locale | Arabic text, English page chrome | — | loyalty/51-list-ar |
| Pin changed | New PIN saved | Saved note | — | loyalty/47-pin-changed |
| Too many cashiers, too many phones, one-per-role, feature not on plan | Server limits | Codes: too_many_cashiers (50), too_many_counter_phones (20), one_per_role_below_tier_4, one_phone_below_tier_4, feature_not_entitled | Change plan or remove | Code only |
| Owner only | Non-owner | owner_only text | — | Code only |

### What happens by itself
- Defaults are set by the server for a new business (program off).
- Cashier list re-orders after a turn off or on (Turned-off cashier moves below the others).
- Save errors show under the card they belong to (`errorAt`).

### Findings (L1)
1. **FEEDBACK, low.** "Cashier added." stays under the add form after later actions (seen when New PIN opened). File: `apps/owner/screens/loyalty.tsx` notices. Browser: loyalty/42.
2. **SPEED/WORDS, low.** Turned-off cashiers move to the bottom of the list with no label saying why. Browser: loyalty/48.
3. **MISSING, high.** No way to delete a cashier. The worker has no delete route. A cashier who left stays in the list until turned off. Rename: the server already accepts a new name (`PATCH /loyalty/cashiers/:id` takes name, role, pin, active, tables, `routes/owner-loyalty.ts` line 110); only the screen has no name field. Browser: loyalty/50-list.
4. **MISSING, high.** A free item can't be given or taken back from the owner screen. The fix card shows "Free items: dates" but has no action for a free item. Cashiers can undo a stamp only in the time window (undo minutes). A disputed free item has no owner-side screen. Code: `routes/owner-loyalty.ts` line 228 has an undo-stamp route for orders only; no free-item route exists.
5. **MISSING, medium.** A guest who changed number cannot move the card to the new number. Only Remove (deletes all stamps and history) and Fix count exist. No merge, no move. Code: routes list has remove-guest, guest-card and fix-count only.
6. **MISSING, medium.** No overall view of how loyalty is doing. Only the last 14 days (Day / Stamps / Free items / Undone) and per-cashier totals. No all-time count, no count of free items given, no period choice in the UI.
7. **CROWDED, low.** The page is 4.5 screens tall on a phone (loyalty/30 is 3784 px tall at 390 px wide). Program, cashiers, cashier mode, 14 days, fix and remove are all on one page with no grouping.
8. **LAYOUT, medium.** The floating "+" button sits on top of the Arabic free-item box (loyalty/01-off, viewed). It hides text the owner needs to type or read.
9. **PURPOSE, low.** "Cashier mode" block says "open /owner/staff once (or turn on cashier mode here)". Two ways to do one thing, and the text is long (about 50 words). Browser: loyalty/01-off.
10. **WORDS, low.** "Free item (Arabic)" and "Free item (English)" are separate boxes with no hint that both are needed for save. Browser: loyalty/01-off.
11. **COMPETING, low.** "Line under the guest's number at checkout" and "Group orders" radios each have two lines of help text in a card that is already long. Browser: loyalty/01-off.
12. **MISLEADING, low.** The 14-day heading says "Last 14 days" but the summary card title and the empty text say "0 guest cards in total." (total of all time). Browser: loyalty/01-off.
13. **BUG (unconfirmed), medium.** A manager-less business cannot turn on cashier mode: the server says "Add a manager first…" (409 manager_pin_required). The message is right, but the owner is not told that the manager step must come first on this screen. Browser: lock call returned 409 in test.

---

## L2. Loyalty stamps, tier 3 (cashier part only)

**For:** the owner on the cheapest plan that has one cashier phone.

### Everything on it (browser, `shots/loyalty/50-tier3-en.txt`)
- Heading "Loyalty stamps" is not shown. Instead there is "Cashier phone" (text: "One counter phone where your cashier signs in with a PIN and gets the order alerts, apart from your own account. Loyalty stamps come with tier 4.").
- "Cashiers and PINs" with Name, Role (Cashier / Manager), PIN, Add.
- "Cashier mode" with the explanation and "Turn on cashier mode on this phone".
- Note: "Your plan has one cashier, one manager and one cashier phone. More staff, waiter tables and more phones come with tier 4."
- No program, no fix, no 14-day table, no remove.

### States
| State | Words | Picture |
|---|---|---|
| Tier 3 | As above | loyalty/50-tier3-en-390-full.png (1320 px tall) |

### Findings (L2)
1. **PURPOSE, medium.** A tier 3 owner opens the same "Loyalty stamps" page from the side menu, but the content is only the cashier part (heading "Cashier phone", then "Cashiers and PINs" and "Cashier mode"). Nothing on the page says the stamp program is missing because of the plan, apart from the small note near the bottom. Browser: loyalty/50-tier3. (Not checked: the browser tab title.)
2. **WORDS, low.** The upgrade note is in the middle of the form ("come with tier 4") and not near the locked parts. The owner has no button to ask about upgrade on this screen (only the plan page or Contact NexTap elsewhere). Browser: loyalty/50-tier3.

---

## L3. Loyalty stamps, tiers 1 and 2 (locked)

### Everything on it (browser, `shots/loyalty/50-tier2-en.txt`)
- "Loyalty stamps" heading.
- "Loyalty stamps: included from tier 4"
- "Ask NexTap to change your plan."

### Findings (L3)
1. **MISSING, medium.** The lock says "Ask NexTap" but has no button, link or contact on the screen. The owner must find Contact NexTap in Help or the plan page. Browser: loyalty/50-tier2 and tier1 (identical).
2. **WORDS, low.** "Ask NexTap to change your plan" differs from the plan page wording "Contact NexTap to change your plan" (Plan & usage page). Browser: team/30-reader-usage.

---

## L4. Staff setup `/owner/staff` (phone picker)

**For:** a person on a staff phone chooses which business the phone works for.

### Everything on it (browser, text only: `shots/loyalty/51-staff-setup-tier3-en.txt`)
- "Which business is this staff phone for?"
- A list of every business the signed-in owner can use. In the test account this list had 30+ entries, so the page is 38 screens tall.
- Code only: "Make this phone a staff phone for X?" with "Make it a staff phone" and "Back"; failure text "Sign in as the owner on this phone first…" with a Sign in button.

### Findings (L4)
1. **CROWDED, high.** With many businesses there is no search or filter; the list is the only way to choose. Browser: loyalty/51-staff-setup-tier3 (38 screens tall). This is a test artifact in size, but the design has no search at all.
2. **MISSING, low.** No picture of the confirm step or the failure state was taken.

---

## L5. Cashier mode phone list and lock/unlock (code only)

**For:** the owner sees which phones are in cashier mode and can turn one off.

### Code only (not run in browser)
- Phone list: label + "Turn off" per phone (DELETE `/loyalty/counter-phones/:lockId`).
- Wrong PIN: "Wrong PIN." (wrong_pin). After too many wrong PINs: "Too many wrong PINs. Try again at <time>." (pin_locked). Leaving cashier mode needs a manager PIN: "Only a manager's PIN can leave cashier mode." (manager_pin_required).
- Source: `apps/owner/screens/counter/cashier-app.tsx` lines 46–47; `routes/owner-counter.ts`.

### Findings (L5)
1. **MISSING, high.** No owner-side unlock for a cashier locked by wrong PINs. The owner must wait for the time shown, or use a manager PIN on the phone. No owner screen shows a locked cashier. Not checked in browser.
2. **MISSING, medium.** A lost or stolen counter phone: the owner can turn it off (phone list), but the screen does not say which phone is which beyond the label the owner typed. Not checked in browser.

---

## T1. People & access (team list, invite, invitations)

**For:** the owner invites people, sees who is on the team, and sets which pages each person may use.

### Everything on it (browser, `shots/team/10-many-people-en.txt` and picture, viewed)
| Item | What it does | Where it leads or saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| "Show me this page" | Page tour | Tour | Always | Second |
| Invite collaborator: Email address, Send invitation | Sends an invite | Server | Always | Main |
| Helper text: "They get no access until they accept the invite and you choose what they can do on this page." | — | — | Always | — |
| Current collaborators list: email, "Active" badge, "N kinds of access on this page", "Manage page access" | Opens T2 | — | Always | Main |
| Invitations list: email, status ("Revoked", "Accepted", "Expires <date>"), Resend, Revoke | Re-sends or cancels | Server | When invitations exist | Main |
| "Access stays explicit" footer | Information only | — | Always | Second |

### States (browser)
| State | How it happens | Exact words | What they can do | Picture |
|---|---|---|---|---|
| No collaborators | New business | "No collaborators" / "Only the business owner can manage invitations." (non-owner) | Invite | team/01-none-en-390-full.png |
| Invited | Send | "Invitation saved. The email is on its way." (pending) | Resend, Revoke | team/02-invited |
| Email not confirmed (local env) | No email service | "The invitation was made, but the email couldn't be sent. Try Resend later." | Resend | team/02-invited |
| Re-sent | Resend | Second row with the same email; old row becomes "Revoked" | — | team/03-resent |
| Revoked | Revoke | "Invitation revoked." (notice shown in the Invite card at the top) | — | team/04-revoked |
| Expired but still pending (checked by moving browser clock +90 days) | Time passes | Row still says "Expires 31 Dec 2026, 12:59" with Resend and Revoke | Resend, Revoke | team/06-pending-90-days-later |
| Many people | Four or more | Long list, four people with "12 / 0 / 1 / 2 kinds of access" | Manage | team/10-many-people |
| Active with 0 access | Last page access removed | "Active" + "0 kinds of access on this page" | Manage | team/15-access-removed |
| Arabic | Locale | Arabic labels | — | team/17-many-people-ar |

### What happens by itself
- Re-sending creates a new invitation row. The old one stays as "Revoked".
- Expiry is not checked when the list is shown.

### Findings (T1)
1. **FEEDBACK, high.** Notices for Resend, Revoke and Save page access appear only in the Invite card at the top (`screens/collaborators.tsx` line 213, `notice`). The owner taps a row at the bottom and the message appears far away at the top. Browser: team/03, team/04.
2. **MISLEADING, high.** A pending invitation past its expiry still shows "Expires <date>" with Resend and Revoke, and no "Expired" label. The owner thinks the invite is live. Code: `screens/collaborators.tsx` line 403 (date only, no check). Browser: team/06-pending-90-days-later.
3. **MISLEADING, medium.** "Active" badge with "0 kinds of access on this page" (team/15). A person with no access is still shown as Active.
4. **MISSING, high.** No way to remove a person from the business. The only way to cut access is to untick all boxes and save page access (the person stays in the list). Code: no delete/remove membership route (`routes/owner-collaborators.ts` has invitations only).
5. **DUPLICATE, low.** Resend creates a second row for the same email and leaves the old row as "Revoked". Two rows with one email, both visible, no explanation.
6. **WORDS, medium.** Two different messages for the same delivery problem: the invite form says "The invitation was made, but the email couldn't be sent. Try Resend later." and the list says "We couldn't confirm the email was sent. Try Resend." (`deliveryText`, line 480). Browser: team/02.
7. **LAYOUT, medium.** The floating "+" button covers the "Manage page access" button of the third person in the list (team/10, viewed).
8. **MISSING, medium.** No way to see whether an invitation email was delivered or bounced, beyond the one-line message at the moment of sending. Frequency: every invite. Estimate, not measured.
9. **BUG (unconfirmed), low.** Expired invitations are not marked; the server returns invitation_invalid (404/403) when redeemed. Check: the owner sees "Resend" on a dead invite (finding 2).

---

## T2. Manage page access (checklist, opened from T1)

**For:** the owner sets which of the 13 page permissions one person has on this page.

### Everything on it (browser: `shots/team/11-access-open-en`, `12-loyalty-ticked-alone`, `14-saved-access`)
13 checkboxes (names from `capabilityNames` in `screens/collaborators.tsx`):
See this page; Edit the page; Publish changes; Upload photos; Edit menu items; Edit menu categories; Edit offers; See analytics; See Wi-Fi sign-ups; Download Wi-Fi sign-ups; Delete Wi-Fi sign-ups; Manage schedules; Change loyalty stamps and fix a guest's count.
Buttons: "Save page access" (disabled rules below), Cancel.
Red hint: "Changing loyalty stamps also needs 'Edit the page'." (only when Edit is off).

### States
| State | How it happens | Words | Picture |
|---|---|---|---|
| Open | Tap Manage | the checklist | team/11-access-open |
| Ticking loyalty | Tick "Change loyalty stamps…" | "See this page" and "Edit the page" are ticked for you, with no note | team/12-loyalty-ticked-alone |
| Save disabled | Nothing ticked, or loyalty without edit | Save is disabled | team/12 |
| Saved | Save | Editor closes; the list shows the new count | team/14-saved-access |

### Findings (T2)
1. **FEEDBACK, medium.** Saving closes the editor and the only confirmation is the count in the row. Notice goes to the top Invite card (see T1-1).
2. **MISLEADING, medium.** Ticking loyalty silently ticks "See this page" and "Edit the page" (`withRequiredAccess`). The owner is not told why the other two boxes changed. Browser: team/12.
3. **COMPETING, low.** The rule that loyalty needs "Edit the page" appears in a red hint only after the box is unticked. Browser: team/12.
4. **WORDS, low.** "kinds of access" is an unusual phrase for "permissions". Browser: team/10.

---

## T3. Team member's own view (what a person with limited access sees)

**For:** a team member opens the owner app on their own phone.

### Everything on it (browser, text dumps `shots/team/20-…`, `21-…`, `22-…`, `23-…`, `30-reader-*` and `30-nothing-*`)

Two people were tested in the browser:
- **reader**: "See this page" only (one permission).
- **nothing**: no permissions.

| Screen | reader | nothing |
|---|---|---|
| Overview ("Home") | Loads. Shows "New here? See this page in 5 steps", tiles, and the menu list. | Loads. Shows tiles and menu, with "Page" and "Business" headers; "0 of 3" checklist. |
| Loyalty stamps | Header "أختام الولاء" in Arabic, text "تم تحديث صلاحياتك للتو. أعد التحميل وحاول مرة أخرى." (picture team/21, viewed). Floating "+" button still shown. | Header "Loyalty stamps", "You don't have access to this. Ask the business owner." |
| People & access | Team header and invite form still visible. Current collaborators: "You don't have access to this. Ask the business owner." + Retry. | Same as reader. |
| Products | Heading and "Publish products" button shown; "You don't have access to this. Ask the business owner." + Retry. | — |
| Pages | Template list shown. | — |
| Stats | "You don't have access to this. Ask the business owner." + Retry. | — |
| Wi-Fi sign-ups | List heading and "Export CSV" button shown. | — |
| Share & QR code | Shown with "Show me this page". | — |
| Pager devices | Shown, "Connect this device" button. | — |
| Order history | Shown, with the Safari and "saved only on this phone" notes. | — |
| Plan & usage | Shown, "Contact NexTap to change your plan". | — |
| Help | Shown, Products and Pages groups. | — |

### States
| State | Words | Picture |
|---|---|---|
| Access changed while open | "تم تحديث صلاحياتك للتو. أعد التحميل وحاول مرة أخرى." (Arabic, on English page) | team/21-member-loyalty (viewed) |
| No permission | "You don't have access to this. Ask the business owner." (English) and Arabic on some pages: "ليست لديك صلاحية لهذا. اسأل مالك النشاط." | team/30-nothing-loyalty; team/22-member-collaborators; team/23-member-catalog |

### Findings (T3)
1. **Withdrawn: Arabic on English screens.** The Arabic on team/20–23 was caused by the test. In `team.spec.ts` the Arabic block (line 110) set the locale to Arabic in the same browser context, and the member page reused it. Clean English member captures (`shots/team/30-*`) are English. `apps/owner/error-text.ts` has both languages; nothing is hard-coded.
2. **Why "Your access was just updated" appears (round 2, `member-capture.spec.ts`).** The Loyalty page for a member calls `GET /owner/businesses/{b}/pages/{p}/late-orders` (not loyalty settings). Captured requests:
   - Case 1, nothing changed: `late-orders` → 403 `{"error":"forbidden"}`. Screen: "You don't have access to this. Ask the business owner."
   - Case 2, owner changed the member's membership revision (1 → 2) while the member's app still sent `x-owner-grant-revision: 1`: `late-orders` → 403 `{"error":"stale_revision"}`, and `order-modes` → 403 `stale_revision`. Screen in this run: still "You don't have access to this."
   - Case 3, fresh fences (revision 2): `late-orders` → 403 `forbidden` again.
   So `stale_revision` is the server's answer when the app holds old fences after an owner change. The team/21 picture ("Your access was just updated…") came from the earlier run in the same test, where the owner had just saved access. The harness sends fixed fence headers from `seedCollaborator` (`journey-push.ts` line 153), so repeated reloads keep sending the old value. A real app gets fresh fences from its own responses.
   Finding: the text says "Reload and try again". After a reload a member with no access gets "forbidden", so the message does not tell them that access was removed.
3. **MISSING, high.** A locked-out team member has no screen that says "ask the owner for X". The message says "Ask the business owner" but does not say which permission they lack. Browser: team/30-nothing-loyalty.
4. **MISLEADING, medium.** Permission-denied pages show a "Retry" button (team/23, team/30). Retry cannot fix a missing permission.
5. **LAYOUT, medium.** The floating "+" button shows on the member's loyalty page (team/21) even though the member cannot add anything.
6. **CROWDED, low.** The member's overview shows every menu item they cannot open (Loyalty, Pager, Order history) with no sign they are locked. Browser: team/30-reader-overview.

---

## A1. Access landing `/owner` (business and page pickers, no business, service off)

**For:** a person who is signed in chooses the business and page to work on, or sees why they can't.

### Everything on it (browser: `shots/signin/20-no-business`, `30-service-off`)
- Title "Business access required" (`access.tsx` line 134 area).
- Subtitle "Sign-in is managed by your business".
- Long instruction: "Sign in with the email address your invitation was sent to. We email you a 6-digit code. Tap the button below. If you are not signed in yet, we will email a sign-in code…" (`ui.tsx` signInBlocked).
- Heading "Choose a business page you can access".
- Error text (no business): "You are signed in, but this email is not linked to an active business membership. If you own the business, ask NexTap support to link this email…" (identityNotMapped).
- Error text (service off): "We could not read your business access list. Check that you are signed in, then retry. If the problem continues, ask NexTap support to check the owner service connection." (discoveryUnavailable).
- Button "Retry access check". Business and page dropdowns (when there is access). "Open workspace".

### States
| State | How it happens | Words | Picture |
|---|---|---|---|
| No business assigned | Signed in, no membership | identityNotMapped text + "Retry access check" | signin/20-no-business |
| Service off | Owner service returns 503 | discoveryUnavailable text + "Retry access check" | signin/30-service-off |
| Access list empty | Member with no page | "No business pages are assigned to this account" | Code only |
| One business, one page | Auto-opens | — | Code only |

### Findings (A1)
1. **MISLEADING, high.** The title "Sign-in is managed by your business" is shown when the real problem is "no membership" or "the service is down". The owner or member thinks sign-in is the problem. Browser: signin/20, signin/30.
2. **MISLEADING, high.** The instruction says "Tap the button below" to get a sign-in code, but the screen has no sign-in button. Only "Retry access check". Browser: signin/20.
3. **MISSING, medium.** No button to contact NexTap support or the business owner from this screen. The text says "ask NexTap support" with no way to do it here. Browser: signin/20.
4. **WORDS, low.** "Retry access check" is the only action for two different causes (no membership vs service down). Browser: signin/20, signin/30.

---

## A2. Invitation page `/owner/invitations/:token`

**For:** an invited person opens the link and joins the business.

### Everything on it (browser, mocked outcomes: `shots/signin/10`, `11-*`, `12-*`)
- Ready state: "Redeem invitation" button (from `access.tsx` line 341: `signInBlocked` + `invitationReady`).
- While working: "Redeeming invitation…".
- Failure: "Business access required" + "This invitation could not be redeemed. Check that you signed in with the invited email…" + "Return to access".
- Success: goes to `/` (access landing A1).

### Outcomes checked (mocked responses)
| Server answer | Screen shown | Picture |
|---|---|---|
| 403 invitation_invalid (expired, used, revoked, other account) | "Business access required" + invalid text | signin/11-redeem-invalid |
| 404 not found | Same text as 403 | signin/11-redeem-notfound |
| 401 unauthorized (not signed in) | Sign-in screen (S1) | signin/11-redeem-signedout |
| Network failure | Same invalid text as 403 | signin/12-redeem-network |
| Success | Access landing | Code and test (not picture) |

### Findings (A2)
1. **MISLEADING, high.** A network failure is shown as "This invitation could not be redeemed…" (same text as an invalid invitation). The person thinks the link is dead and asks for a new one. Browser: signin/12-redeem-network.
2. **MISLEADING, medium.** Expired, used, revoked and "wrong email" all show one message. The person cannot tell which fix applies. Code: `security/invitations.ts` throws invitation_invalid for all four.
3. **MISSING, medium.** No "Try again" button on the failure screen for the network case; only "Return to access".

---

## S1. Sign-in: email step

**For:** anyone who needs an owner sign-in code.

### Everything on it (browser: `shots/signin/01-email-en-390-full.png`, viewed)
- NexTap Owner logo, language button "العربية".
- Title "Sign in to NexTap".
- Field "Your email". Help "Use the email address your invitation was sent to."
- Button "Email me a code" (greyed until something is typed).

### States
| State | Words | Picture |
|---|---|---|
| Empty | as above | signin/01 (viewed) |
| Arabic | "بريدك الإلكتروني" field | Checked in test |
| Bad email | "email_invalid" message under the field | Code only |

### Findings (S1)
1. **WORDS, low.** "Use the email address your invitation was sent to." is shown to every owner, including owners who were never invited (owner who set up the business). Browser: signin/01 (viewed).
2. **PURPOSE, low.** The screen is clear. Good.

---

## S2. Sign-in: code step and its errors

### Everything on it (browser: `shots/signin/02-…` to `05-…`, `06-*`, `07-*`, `08-*`)
- Title "Check your email".
- "If X has a NexTap account, a 6-digit code is on its way. It works for 10 minutes."
- Field "Sign-in code". Button "Sign in". "Send a new code" (greyed with "Send a new code in N s" for 60 s). "Use another email".

### States (browser)
| State | How it happens | Words (EN) | Picture |
|---|---|---|---|
| Code step, unknown email | Any email | "If nobody-… has a NexTap account, a 6-digit code is on its way." (same wording for known and unknown emails) | signin/02 |
| Wrong code | Type wrong digits | "That code isn't right. 4 tries left." | signin/03 |
| Tries used up | 5 wrong | "This code has expired or was used too many times. Send a new code." | signin/04 |
| Resend wait | Tap send again | "Send a new code in 55 s" (disabled) | signin/04 |
| Code sent less than a minute ago | Send twice fast | "A code was sent less than a minute ago. Wait a moment, then send a new one." (moves to code step) | signin/06-soon |
| Too many codes this hour | 5 codes | "Too many codes were sent to this email in the last hour. Try again later." | signin/06-limit-hour |
| Too many tries on this network | Many attempts | "Too many tries from this network. Wait a minute, then try again." | signin/06-ip-limit; signin/07 (Arabic) |
| Email service down | Server 503 | "We couldn't send the email just now. Try again in a minute." | signin/06-down |
| Offline | No network | "We couldn't reach NexTap…" | signin/06-offline |
| Real owner (local only) | Local env only | Code is prefilled in the box (dev code) | signin/08 |

### What happens by itself
- Countdown on "Send a new code" from 60 s to 0.
- Code expires after 10 minutes (server).

### Findings (S2)
1. **MISLEADING, medium.** The same text is shown for known and unknown emails ("If X has a NexTap account…"). This is deliberate (privacy) but the person who typed the wrong email gets no hint to check spelling. Browser: signin/02, signin/04.
2. **WORDS, medium.** "4 tries left" changes to "This code has expired or was used too many times." at 0 tries. The screen does not say the code is now dead until a new one is sent. Browser: signin/04.
3. **FEEDBACK, low.** After "A code was sent less than a minute ago", the screen moves to the code step with the message, but the person has no code. Browser: signin/06-soon.
4. **MISSING, medium.** No "Didn't get it? Check spam" text. Browser: signin/02.
5. **MISSING, medium.** No way to reach NexTap when email is never received (no support link on this screen). Browser: S2 all states.

---

## S3. Signed out during work

**For:** the owner was signed in, the session expired or was signed out elsewhere, then they press Save.

### Everything on it (browser: `shots/signin/40-signed-out-on-save-en`)
- The server answers 401 unauthorized to the save. The app shows the sign-in screen (S1). The typed values in the form are gone (page shows the sign-in screen, not the form).

### Findings (S3)
1. **MISSING, high.** After a 401 the typed changes are lost. The owner has no warning and no "your changes were not saved" message. Browser: signin/40 — the sign-in screen replaced the page. Code: `apps/owner/session.ts` (noteOwnerAnswer 401 → sign-in listener).
2. **MISSING, medium.** No "Sign out other devices" and no "sessions list" (see Missing screens M-7).

---

## H1. Help home

**For:** the owner looks for how to do a job or a screen.

### Everything on it (browser, `shots/help/01-home-en.txt`, `help/01-home-en-390-full.png`)
- Title "How can we help?"
- Screen chips: Products, Pages, Orders and cashiers, Wi-Fi setup ("Show me this page" under the title).
- Search box "Search help" (searchbox).
- "I want to…": change a price; mark an item sold out; change something on my page; add a cashier; print my QR code; set up guest Wi-Fi; "See all jobs".
- "Common questions": Why do guests still see the old price? Why do guests still see the old page? Can a cashier change prices? Why did the phone not ring? Why is an item missing from the menu? Where did my old orders go? Why is a button not there?
- "Contact NexTap" (block with WhatsApp or email; not tested in browser, see Not seen).
- Tour offer card at top: "New here? See this page in 5 steps", Show me, No thanks.

### Findings (H1)
1. **COMPETING, medium.** Four screen chips, then "See all screens" link at the bottom of the same list. Two places to find the same screens. Browser: help/01.
2. **CROWDED, low.** The page is about 1721 px tall at 390 px wide. Browser: help/01.
3. **WORDS, low.** The Arabic title "محتاج مساعدة في إيه؟" is informal. The English title is "How can we help?" (correct).

---

## H2. Help search

### States (browser)
| State | Words | Picture |
|---|---|---|
| Results (search "stamp") | List of 13 topics: "Minimum order for a stamp", "Wait and daily limits for stamps", "Stamps for group orders", "Set up loyalty stamps", "Add a cashier or waiter", "Turn on cashier mode on this phone", "Change a PIN", "Turn a cashier or waiter off or on", "Set a waiter's tables", "Turn a counter phone off", "Change the free item", "Remove a guest", "Turn things off or undo them". First result expanded: "Show me in the app", "See the steps with pictures". | help/02-search-found-en |
| Nothing found ("helicopter pizza") | "Nothing found" + "Contact NexTap" only | help/03-search-nothing-en |
| Clear search | Button "Clear search" | Browser: help/ (ran) |

### Findings (H2)
1. **MISSING, medium.** "Nothing found" has no hint of what to try and no "See all jobs" or "See all screens" link. Browser: help/03.
2. **PURPOSE, low.** Results are useful. The first answer is expanded and the others stay closed. Good.

---

## H3. All jobs and All screens

### Everything on it (browser: `shots/help/04-all-jobs-en`, `05-all-screens-en`)
- "All screens" list: Products, Pages, Orders and cashiers, Wi-Fi setup, Share & QR code, Loyalty stamps, Home, Planned changes, People & access, Change page link, Contact NexTap.
- All jobs: 7 pages long at 390 px wide (help/04-all-jobs-en-390-full.png is 5900 px tall).

### Findings (H3)
1. **CROWDED, medium.** All jobs is 5900 px tall with no grouping shown on screen beyond the job names. Browser: help/04.
2. **WORDS, low.** "Pages" and "Change page link" are both listed in All screens, but "Change page link" is the Requests screen name. Two names for one thing across the menu and help. Browser: help/05.

---

## H4. Screen help (one screen's topics)

### Everything on it (browser: `shots/help/06-screen-loyalty-en`)
- Title "How can we help?" with the screen chips (Loyalty, Products, Pages, Orders, Wi-Fi).
- "I want to…" list for loyalty: add a cashier; turn a phone into a cashier phone; Change a PIN; Turn a cashier or waiter off or on; Set a waiter's tables; Turn a counter phone off; Set up loyalty stamps; Change the free item; Minimum order for a stamp; Wait and daily limits for stamps; Stamps for group orders; Remove a guest; Contact NexTap.

### Findings (H4)
1. **DUPLICATE, low.** "add a cashier" appears in both the job list and the Loyalty screen list, with slightly different words ("add a cashier" vs "Add a cashier or waiter"). Browser: help/06 and help/02.

---

## H5. Topic page (lesson detail)

### Everything on it (browser: `shots/help/07-topic-loyalty-setup-en`, `08-…-step2-en`)
- Title "Set up loyalty stamps". "Step 1 of 7" (counter). Step text: "Open Loyalty stamps". Buttons: "Next step", "Show me in the app", "Contact NexTap".
- Code: "What can go wrong", "Tip:", device rows, "Watch video" (YouTube, not tested), Back.
- Cashier phone topics show "Try it on the cashier phone: tap Help there." (code only).

### Findings (H5)
1. **MISSING, medium.** No "Back" to the list of topics on the Topic page in the browser text (only Show me / Next / Contact). Browser: help/07.
2. **MISSING, low.** "Watch video" is in code, not confirmed in browser. Not checked.

---

## H6. Lesson running on the real screen

**For:** the lesson walks the owner through one job on the real screen. Each step says what to tap. The owner does every tap.

### Everything on it (browser: `shots/help/20-…`, `21-…`, `22-…`, `23-…`(not saved), `25-…`)
- Start card (bottom): "Start" and "Not now". Step list bar: numbers 1–7 with the title "Turn stamps on".
- Speech bubble (the step): e.g. "Tick Stamps are on." + "Go to it".
- Step texts seen in browser:
  - Step 1: "Tick Stamps are on." (Go to it)
  - Step 2: "Type how many stamps give a free item. From 2 to 20." (Go to it)
  - Step 3: "Tap the free item boxes." (Go to it)
  - Step 4: "Write it in English and Arabic, then tap Next." (Go to it, Next)
  - Failed save step: bar "Write the free item"; bubble "Tap the free item boxes. Go to it".
- "Close the lesson" (X) closes the bar.
- The rest of the screen is shaded grey during the lesson (see Screenshot gaps).

### States
| State | How it happens | Words | Picture |
|---|---|---|---|
| Start card | Open by address `#lesson=loyalty-setup` or Show me | "Start" / "Not now" | help/20 |
| Step 1–4 | Tap Go to it or the field | As above | help/21, 22 |
| Failed save | Save with 99 stamps | Form: "Use 2 to 20 stamps." "Fix the boxes marked in red above."; lesson still says "Tap the free item boxes." | help/25 |
| Closed at step 1 | Close the lesson | Bar gone, page stays (checked in browser) | Browser: close-check (passed) |
| Closed after a failed save | Close the lesson | Page stays on /loyalty (confirmed by the coordinator's orch-close.spec.ts run; not re-tested here) | — |
| Resume after reload (mid-lesson) | Reload the page at step 2 | No bubble and no bar after reload; no resume offer seen (browser, round 2) | help/80 |

### Findings (H6)
1. **MISLEADING, high.** After a failed save for 99 stamps, the lesson still says "Tap the free item boxes." The problem is the stamps box. The lesson's instruction points to the wrong box. Browser: help/25 and the log "F1 failing save: bubble=Tap the free item boxes".
2. **Not a bug (coordinator check).** Closing a lesson after a failed save keeps the page open on /loyalty (coordinator ran orch-close.spec.ts twice). My earlier "Target page has been closed" was Playwright ending a test that had timed out. Removed from findings.
3. **FEEDBACK, medium.** The lesson bar and the bubble both sit over the form. Step bar is at the bottom and covers the Save button area on a 390 px screen. Browser: help/21, help/25.
4. **MOTION, unknown.** Not checked (tests run with reduced motion).
5. **MISSING, medium.** No "Resume" card is seen in browser because the page closed. The code has a "leftMidway" check; not verified.

---

## H7. Tour offer card (on each page, first visit)

### Everything on it (browser: `shots/help/28-loyalty-tour-offer-en-390-full.png`)
- Card: "New here? See this page in 6 steps" + "Show me" + "No thanks".
- Shown after two or more parts of the app are visited, once per screen per phone and once per app opening (code: `help/tour/offer.tsx`). Not shown on the cashier phone.

### Findings (H7)
1. **COMPETING, low.** The card takes space at the top of every page the first time (help/28 is 3140 px tall). On loyalty it sits above the program.
2. **WORDS, low.** "See this page in 6 steps" — "6 steps" tells the owner nothing about time. Browser: help/28.

---

## H8. "Nothing to work on" (cashier-off with no staff)

### Everything on it (browser: `shots/help/29-missing-no-staff-en`)
- Card: "No cashier yet" / "Add one first." / "Add a cashier" / "Not now".

### Findings (H8)
1. **PURPOSE, low (good).** The card tells the owner what to do first. Keep the pattern.
2. **MISSING, low.** The same card does not offer the lesson steps when there is a cashier to turn off (not checked).

---

## Findings summary (sorted)

High:
1. **MISSING** No way to delete or rename a cashier. A left cashier stays in the list. (L1-3)
2. **MISSING** Free items cannot be given or taken back by the owner. (L1-4)
3. **MISSING** No way to remove a person from the team. Only untick all. (T1-4)
4. **MISLEADING** Expired pending invitation still shows "Expires" with Resend and Revoke. (T1-2)
5. **FEEDBACK** Resend, Revoke and Save page access results appear at the top, far from the row. (T1-1)
6. **Withdrawn.** The Arabic on the member pictures came from the test: the same browser context had been set to Arabic earlier in that test (team/20–23). The English member pictures (team/30-*) are English. (T3-1, corrected)
7. **MISLEADING, medium.** "Your access was just updated. Reload and try again." is the server's `stale_revision` answer. It is correct when the owner changed access while the app was open; it does not say what to do if access is gone (see the T3 section for the request and answer).
8. **MISLEADING** "Sign-in is managed by your business" title on a no-membership or service-down screen. (A1-1)
9. **MISLEADING** Network failure shows the same text as an invalid invitation. (A2-1)
10. **MISSING** Signed out during work: typed changes are lost with no warning. (S3-1)
11. **MISSING** Owner has no unlock for a cashier locked by wrong PINs. (L5-1)
12. **MISLEADING** Lesson says "Tap the free item boxes" after the stamps box is wrong. (H6-1)
13. **Withdrawn** Closing a lesson after a failed save closes the page: not reproduced by the coordinator (page stays open).
14. **CROWDED** Staff phone picker with many businesses has no search. (L4-1)

Medium and low items are in each section above.

---

## Missing screens

Method: a real day for each person in this area, first day to lost phone. Each moment is checked in code (routes, screens) or browser. "Frequency" is an estimate, not measured.

| # | Who | When | What happens today (checked) | Frequency (estimate) |
|---|---|---|---|---|
| M-1 | Owner | A cashier leaves | Only "Turn off". Cashier stays in the list. No delete or rename route. Owner must know that turn-off stops sign-in (not tested). | Every few months |
| M-2 | Owner | Cashier forgot PIN | Owner can set a New PIN (tested). If the cashier is locked by wrong PINs, the owner has no unlock; the cashier waits for the time shown (code only). | Weekly |
| M-3 | Owner | Cashier's phone lost or stolen | Turn off counter phone exists (code). No screen says which phone is which beyond the label typed. | Rare |
| M-4 | Owner | Guest changed number | Only Remove (deletes all stamps and history) or Fix count on the old number. No move or merge. | Weekly |
| M-5 | Owner | Guest says a free item or stamp is wrong (disputed gift) | Fix count (owner, tested). Free items: list of dates only; no give or take back for a free item. Undo only for an order in the time window (cashier). | Weekly |
| M-6 | Owner | Checks whether loyalty works overall | Last 14 days only (tested). No all-time view, no free-item totals over time. | Monthly |
| M-7 | Owner | Changes email or phone, or lost phone | No owner account screen. Sign-in is by email code only. Sign out is in the top-right Actions menu (business-switcher-menu.tsx line 82) and signs out this browser only. No "sign out other devices" (code: `revokeOwnerSession` current cookie only). | Rare |
| M-8 | Owner | New employee | Team invite (tested). If the email is never received, the only signal is "We couldn't confirm the email was sent. Try Resend." No bounce or delivery view. | Monthly |
| M-9 | Owner | Invitation expired | Still shows Resend and Revoke with "Expires" (tested). No "Expired" label. | Monthly |
| M-10 | New team member | Invitation link fails (network or invalid) | Same message for network failure and invalid link (tested). No retry button for the network case. | Monthly |
| M-11 | New team member | Signed in but no business membership | Screen says "ask NexTap support". No button on the screen to contact support (tested). | Monthly |
| M-12 | Team member | Permission removed while using the app | "Reload" message only; reload does not fix it; no way to ask the owner from the screen (tested). | Monthly |
| M-13 | Owner | Signed out during work | Typed changes lost on 401, no warning (tested). | Daily for some |
| M-14 | Owner | Busy hour, cashier stamps | Cashier's own screen (out of area). Owner has no live view of stamps during the rush; the 14-day table updates by day only. | Daily |
| M-15 | Owner | Help search finds nothing | "Nothing found" + Contact NexTap (tested). No other path. | Weekly |
| M-16 | Owner | Lesson left or page reloaded mid-lesson | Reload at step 2: no resume offer (browser). Leave at step 1 then return: the test navigation hung for 200 s; not diagnosed. | Unknown |
| M-17 | Owner | Lesson shows wrong box after failed save | Lesson says "Tap the free item boxes." after stamps was wrong (tested). | Weekly |

---

## Not seen

- Cashier PIN lock and unlock (wrong PIN, locked message, owner unlock): code only.
- Turn off anyway (last manager turned off, confirm path): text only in code, not tapped.
- Counter phone list and "Turn off" for a counter phone: code only.
- Cashier "turn off" stops sign-in on the counter phone: not tested.
- Lesson save step (Save program at the end of the lesson): not reached in browser.
- Lesson resume after leaving: not verified (test navigation hung after closing the lesson at step 1; reload mid-lesson gives no resume).
- Watch video (YouTube): not tested.
- Contact NexTap (WhatsApp, email): not tested; the WhatsApp host is blocked in this sandbox (proxy log shows 403). Do not treat as a product fault.
- Counter-phone help topics (`screens/help/counter.tsx`): not run.
- Expired pending invitation redeemed on the invitation page (server answer): code only.
- Sign-out button on the cashier phone: code only (cashier-app.tsx line 448).
- Arabic pictures for: invitation page, no-business page, service off, team member view, help topic page, staff picker.
- Tablet and 1280 pictures for help (help/10 is actually 390 px wide, so it does not count).

---

## Screenshot gaps (what to add, and what is unclear)

Needed, not in the folder:
1. Cashier lock and unlock flow (wrong PIN, "Too many wrong PINs", owner unlock state): none.
2. Counter phone list with a phone in it, and "Turn off" for it: none.
3. "Turn off anyway" confirm for the last manager: none (only "This is your only manager…" with asks picture loyalty/49).
4. Lesson save step and the success message after the lesson: none.
5. Lesson resume card: none (page closed).
6. Arabic pictures listed in "Not seen": none.
7. A clean single-business staff picker (current picture has 30+ test businesses, 38 screens tall): loyalty/51 is not usable as a sample.
8. Help at 1280 px desktop: the file help/10-home-en-1280-desktop.png is 390 px wide, so it is wrong and must be re-taken.
9. Invitation page for an expired invitation (real server answer): none.
10. Member's view for each permission (only "See this page" and "nothing" were tested).

Shaded or dimmed or unclear:
- help/20 to help/25 and help/28: the lesson dims the page under the step. These pictures are not clean examples of the normal screen. Use a picture with no lesson open for the normal state.
- help/28 (tour offer) and help/29a: shown at full brightness; the offer card covers the top of the page.
- team/21-member-loyalty: the member's loyalty page has only a heading and one message. It is accurate but nearly empty; a picture with the message and the English chrome side by side is needed to show the language mix.
- loyalty/01-off and team/10: the floating "+" button covers text. Not shading, but unclear in the picture.
- signin pictures are 390×844 viewport only (no full page). The layout is clear; they are not dimmed.

Mislabelled file: help/10-home-en-1280-desktop.png (390 px wide). Team has a valid 1280 picture: team/01-none-en-1280-desktop.png, team/16-many-people-en-1280-desktop.png. Loyalty: loyalty/53-tier4-1280-desktop.png (800 px tall, viewport).

---

## Round 2 additions (coordinator corrections and gaps)

Corrections applied above: A) close-after-failed-save is not a bug; B) member Arabic was a test artifact, `stale_revision` explained; C) cashier rename exists on the server (PATCH name, role, pin, active, tables), only the screen has no field, and there is no delete route. Also: role list is Cashier or Manager only; a cashier with Tables set shows as "Waiter".

### L1 additions (browser, `shots/loyalty/*`, `shots/loyalty/log.txt`)

**Page height (tier 4, English, measured picture height at 390 px wide):** program off 3156 px (about 3.7 phone screens); 12 cashiers 4420 px (about 5.2 screens); staff picker with 30+ test businesses 32348 px (about 38 screens).

**Save messages, wrong values (per field, text from `shots/loyalty/75-wrong-*.txt`):**
| Field tried | Red message under the box |
|---|---|
| Stamps 1 or 21 | "Use 2 to 20 stamps." |
| Wait 99999 min | "Use 0 to 43200 minutes (30 days)." |
| Daily cap 0 or 10000 | "Use 1 to 9999." |
| Undo 0 or 121 | "Use 1 to 120 minutes." |
| Minimum typed as "abc" | "Write an amount, such as 150 or 150.50." |
| Minimum 1000001 (over the maximum) | no per-field message; only "Fix the boxes marked in red above." (FEEDBACK, medium) |
| Free item (English) empty | "Write the free item." under both boxes |
All wrong-value cases also show "Fix the boxes marked in red above." under the Save button area.

**Server and network failures on Save:**
- Server answers 500: "Something went wrong. Try again." The form keeps the typed values (text in `shots/loyalty/76-save-server-fails-en.txt`).
- Request never reaches the server: "Couldn't reach NexTap. Check your internet connection and try again." (`shots/loyalty/77-save-offline-en.txt`).

**Turning the program off (MISLEADING, high):** after unticking "Stamps are on" and saving, the page says "Saved. Stamping uses it now. Your page changes when you publish." plus "Go to Pages". Stamping is now off, so this is untrue. Cause: `screens/loyalty.tsx` lines 185–188 choose this text whenever the guest-page output changes, and turning off changes it too. The "Fix a guest's stamps" card is then hidden (probe: 0 fix sections, checkbox unticked). Only the Remove card remains.

**Cashier counts:**
- One cashier: list shows the name; add form below (60-one-cashier).
- Twelve cashiers, English and Arabic (61, 63): page 4420 px tall. Arabic page is fully Arabic with the English toggle button in the header.
- Waiter: a cashier with "Tables (waiter)" set. The list shows the label "Waiter" (`loyalty.tsx` line 328). The "Tables" button opens an editor on the list row (62 is cropped before the list; not verified in the picture).
- Adding a waiter via the API with role "waiter" returns 400 invalid_request: the role enum is cashier or manager only.

**PIN lock and owner unlock (verified in browser, `loy-capture.spec.ts`):**
- Wrong PIN tries 1–5 → `403 {"error":"wrong_pin"}` each. Try 6 → `429 {"error":"pin_locked","lockedUntil":…}` (15 minutes; `domain/counter.ts` lines 16–18 and 167–195: the try that reaches 5 locks the cashier but still answers wrong_pin).
- Counter phone shows "Too many wrong PINs. Try again at 14:30." on the PIN pad (text from the phone page).
- Owner unlock: "New PIN" on the cashier row (PATCH with a PIN) answers 200 and clears the lock (`domain/counter.ts` updateCashier clears `locked_until` and `failed_attempts`). The cashier then signs in with the new PIN (200).
- FINDING, high, MISSING: the owner screen never shows that a cashier is locked, and nothing says that "New PIN" is also the way to unlock. The lock is not visible on the owner screen at all.

**Last manager (verified):** the confirm text is "…only manager. Without one, no PIN can take a phone out of cashier mode." with "Turn off anyway" and "Keep". After "Turn off anyway", the manager's row stays on the list with a crossed-out name (`shots/loyalty/66-after-turn-off-anyway`, text "Solo Manager · Manager"). Rendering not confirmed by picture (crop).

**Counter phone list (verified):** the owner page lists counter phones with a Turn off button; Turn off removes the phone from the list (text after reload: "phone no longer listed").

**Guest card share:** not on the owner Loyalty screen. The WhatsApp share of a guest card is on the cashier phone (`screens/counter/share-card.tsx`). Correction to earlier scope notes.

**Turning loyalty off with guests who hold stamps:** no warning is shown before Save (no extra confirm). The only in-form hint is "Still on. Press 'Save program' below to turn stamps off." The success message is the misleading one above. Guests keep their stamps and free items (no code path removes them on turn-off; not verified by a guest check).

### T1/T2 additions (browser, `shots/team/team-capture.txt`)
- Invite: first send returns `503 delivery_unavailable` in this environment, but the invitation is saved and its id is returned. The UI shows "The invitation was made, but the email couldn't be sent. Try Resend later." (local environment has no email).
- Invite the same email again, malformed email, and an email that is already an active member: the API test returned `stale_revision` because my fixed fence header was out of date after the first invite. The UI test showed no visible error message for the malformed email or the already-member email (FEEDBACK/BUG, unresolved: could be the browser's own email check blocking submit; not confirmed).
- Expired pending invitation (expiry set 1 day in the past in the local database): row still shows "Expires 23 Dec 2026, 14:21" with Resend and Revoke. Resend then shows "The invitation was made, but the email couldn't be sent. Try Resend later." in the Invite card at the top. (MISLEADING, high, confirmed.)
- Invite limit: none found in code (no cap on invitations).

### Help additions (browser, `shots/help/*`)
- Resume after reload mid-lesson (step 2): no bubble, no bar, no resume offer (`help/80`, log `R-A`).
- Leave at step 1 then return: the test's navigation after closing hung for 200 s. Not diagnosed; not a confirmed product fault.
- Lesson in Arabic opened with `#lesson=loyalty-setup`: no start card appeared (Arabic text not found in the body). The English start card did appear. Not diagnosed.
- Arabic "How to do this" opens the Arabic help home (`help/85`). Screen chips: الولاء, المنتجات, الصفحات, الطلبات, الواي فاي. "عايز..." (I want to…) list: أضيف كاشير, أخلي الموبايل ده للكاشير, تغيير الرقم السري, إيقاف كاشير أو ويتر أو تشغيله, طاولات الويتر, إيقاف موبايل الكاشير, … WORDS, medium: the help text is Egyptian dialect ("عايز", "أضيف", "أخلي", "كلّم") while the rest of the Arabic app is formal ("تسجيل الخروج", "حفظ البرنامج"). Keep one style.
- Arabic search with no result: "ملقيناش حاجة" and "كلّم NexTap" (`help/84`). Same dialect issue.

### Sign-in and session (browser)
- Signed out during save: sign-in screen replaces the page; the typed form values are gone (`signin/40`). Standing finding.

### Lesson and tour table (generated from `dump/lessons_compact.txt`; markers are the `data-help` values each step uses)
93 items: 76 lessons and 17 page tours. "COUNTER" = runs only on the cashier phone. Steps = number of steps.

| Lesson / tour | Steps | Screen | Kind | Markers used |
|---|---|---|---|---|
| change-price | 5 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.save catalog.publish |
| add-product | 7 | catalog | - | nav.catalog catalog.add-product catalog.add-product.code catalog.add-product.price catalog.add-product.en catalog.add-product.ar catalog.add-product.save catalog.publish |
| copy-product | 4 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.duplicate catalog.publish |
| delete-product | 5 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.delete catalog.product.delete.confirm catalog.publish |
| hide-product | 5 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.hidden catalog.product.save catalog.publish |
| move-product | 5 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.category catalog.product.save catalog.publish |
| order-products | 4 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.actions catalog.publish |
| product-photo | 5 | catalog | - | nav.catalog catalog.list catalog.product.price photo.catalog catalog.product.save catalog.publish |
| product-words | 5 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.words catalog.product.save catalog.publish |
| sold-out | 3 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.sold-out |
| product-choices | 5 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.options catalog.product.save catalog.publish |
| product-details | 5 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.details catalog.product.save catalog.publish |
| sold-out-choice | 5 | catalog | - | nav.catalog catalog.list catalog.product.price catalog.product.options catalog.product.save catalog.publish |
| add-category | 6 | catalog | - | nav.catalog catalog.categories catalog.category.new.en catalog.category.new.ar catalog.category.new.add catalog.category catalog.categories.save catalog.publish |
| delete-category | 5 | catalog | - | nav.catalog catalog.categories catalog.category.delete.dialog catalog.categories.save catalog.publish |
| move-category | 4 | catalog | - | nav.catalog catalog.categories catalog.categories.save catalog.publish |
| publish-products | 2 | catalog | - | nav.catalog catalog.publish |
| rename-category | 4 | catalog | - | nav.catalog catalog.categories catalog.categories.save catalog.publish |
| change-offer | 5 | pages | - | nav.pages pages.publish offers.list field.bundle-title offers.form editor.done |
| end-offer | 3 | pages | - | nav.pages pages.publish offers.list offers.end.confirm |
| make-offer | 7 | pages | - | nav.pages pages.publish offers.add field.bundle-title offers.products field.bundle-price editor.done |
| plan-offer | 7 | schedules | - | nav.schedules schedules.new schedules.kind schedules.offer schedules.times schedules.form schedules.publish |
| page-button-messages | 5 | pages | - | nav.pages pages.publish pages.messages editor.fields editor.done |
| page-button-texts | 5 | pages | - | nav.pages pages.publish pages.labels editor.fields editor.done |
| page-contact | 5 | pages | - | nav.pages pages.publish page.contact-actions editor.fields editor.done |
| page-cover | 5 | pages | - | nav.pages pages.publish page.profile-hero editor.fields photo.cover editor.done |
| page-hours | 5 | pages | - | nav.pages pages.publish page.opening-hours editor.fields editor.done |
| page-links | 5 | pages | - | nav.pages pages.publish page.contact-actions editor.fields editor.done |
| page-logo | 5 | pages | - | nav.pages pages.publish page.profile-hero editor.fields photo.logo editor.done |
| page-name | 5 | pages | - | nav.pages pages.publish page.profile-hero editor.fields editor.done |
| page-payments | 5 | pages | - | nav.pages pages.publish page.payment-options editor.fields editor.done |
| page-special-day | 5 | pages | - | nav.pages pages.publish page.opening-hours editor.fields hours.special editor.done |
| page-branch | 7 | pages | - | nav.pages pages.publish page.branches editor.add editor.fields editor.done editor.close |
| page-gallery | 7 | pages | - | nav.pages pages.publish page.gallery editor.add editor.fields editor.done editor.close |
| page-question | 7 | pages | - | nav.pages pages.publish page.faq editor.add editor.fields editor.done editor.close |
| page-service | 7 | pages | - | nav.pages pages.publish page.services editor.add editor.fields editor.done editor.close |
| page-delete-photo | 2 | media | - | nav.media media.screen |
| page-guest-view | 3 | pages | - | nav.pages pages.publish pages.view.customer pages.view.edit |
| page-move-section | 5 | pages | - | nav.pages pages.publish pages.preview editor.close page.toolbar |
| page-publish | 2 | pages | - | nav.pages pages.publish |
| page-style | 4 | pages | - | nav.pages pages.publish template.choices template.use |
| order-charges | 6 | pages | - | nav.pages pages.publish page.order-charges field.page-currency order.charges editor.done |
| order-types | 5 | pages | - | nav.pages pages.publish page.order-modes order.types editor.done |
| add-cashier | 5 | loyalty | - | nav.loyalty loyalty.new-name loyalty.new-role loyalty.new-pin loyalty.add-cashier |
| add-manager | 5 | loyalty | - | nav.loyalty loyalty.new-name loyalty.new-role loyalty.new-pin loyalty.add-cashier |
| cashier-mode | 2 | loyalty | - | nav.loyalty loyalty.counter-mode |
| cashier-off | 2 | loyalty | - | nav.loyalty loyalty.cashiers loyalty.staff |
| change-pin | 4 | loyalty | - | nav.loyalty loyalty.cashiers loyalty.staff loyalty.pin-input loyalty.pin-save |
| counter-phone-off | 2 | loyalty | COUNTER | nav.loyalty loyalty.cashiers loyalty.phones |
| waiter-tables | 4 | loyalty | - | nav.loyalty loyalty.cashiers loyalty.staff loyalty.tables-input loyalty.tables-save |
| fix-stamps | 5 | loyalty | - | nav.loyalty loyalty.program loyalty.fix-phone loyalty.fix-find loyalty.fix-card loyalty.fix-confirm |
| free-item | 5 | loyalty, pages | - | nav.loyalty loyalty.program loyalty.reward loyalty.save nav.pages pages.publish |
| group-stamps | 5 | loyalty, pages | - | nav.loyalty loyalty.program loyalty.group loyalty.save nav.pages pages.publish |
| loyalty-setup | 7 | loyalty, pages | - | nav.loyalty loyalty.program loyalty.on loyalty.is-on loyalty.stamps loyalty.reward loyalty.save nav.pages pages.publish |
| minimum-order | 3 | loyalty | - | nav.loyalty loyalty.program loyalty.minimum loyalty.save |
| remove-guest | 4 | loyalty | - | nav.loyalty loyalty.program loyalty.remove-phone loyalty.remove loyalty.remove-confirm |
| stamp-limits | 4 | loyalty | - | nav.loyalty loyalty.program loyalty.wait loyalty.cap loyalty.save |
| stamps-off | 5 | loyalty, pages | - | nav.loyalty loyalty.program loyalty.on loyalty.is-off loyalty.save nav.pages pages.publish |
| invite-again | 2 | collaborators | - | nav.collaborators collaborators.invite collaborators.invites |
| invite-member | 3 | collaborators | - | nav.collaborators collaborators.invite collaborators.email |
| member-access | 4 | collaborators | - | nav.collaborators collaborators.invite collaborators.people collaborators.access collaborators.access-save |
| pager | 3 | pager-devices | - | nav.pager-devices pager.test pager.connect pager.connected |
| counter-mode | 2 | pager-devices | COUNTER | nav.pager-devices pager.test pager.counter pager.counter-on |
| table-count | 3 | pager-devices | - | nav.pager-devices pager.limits pager.tables pager.tables-save |
| planned-cancel | 3 | schedules | - | nav.schedules schedules.new schedules.list schedules.confirm |
| planned-edit | 5 | schedules | - | nav.schedules schedules.new schedules.list schedules.form schedules.publish |
| planned-changes | 5 | schedules | - | nav.schedules schedules.new schedules.form schedules.publish |
| page-link | 4 | requests | - | nav.requests requests.send requests.slug requests.reason |
| share-link | 2 | share | - | nav.share share.actions share.share |
| share | 2 | share | - | nav.share share.actions |
| signup-delete | 3 | leads | - | nav.leads leads.export leads.list leads.confirm |
| signups | 3 | leads | - | nav.leads leads.export leads.list |
| wifi-details | 6 | wifi, pages | - | nav.wifi wifi.network wifi.ask wifi.form editor.done nav.pages pages.publish |
| wifi | 5 | wifi, pages | - | nav.wifi wifi.network wifi.section editor.done nav.pages pages.publish |
| counter-name | 5 | (cashier phone) | COUNTER | counter.phone counter.find counter.card counter.name counter.name-field counter.name-save |
| counter-ring | 2 | (cashier phone) | COUNTER | counter.alerts counter.ring counter.ring-on |
| counter-stamp | 2 | (cashier phone) | COUNTER | counter.phone counter.stamp |
| tour-overview | 5 | overview | TOUR | nav.menu tour.home.edit tour.home.copy tour.home.jobs tour.quick |
| tour-order-history | 6 | order-history | TOUR | tour.how tour.orders.save tour.orders.clear tour.orders.kept tour.orders.range tour.orders.list |
| tour-loyalty | 7 | loyalty | TOUR | tour.how loyalty.on loyalty.save loyalty.cashiers loyalty.counter-mode tour.loyalty.summary tour.loyalty.fix |
| tour-pager-devices | 7 | pager-devices | TOUR | tour.how pager.connect tour.pager.counter pager.limits tour.pager.tables pager.test tour.pager.devices |
| tour-share | 7 | share | TOUR | tour.how tour.share.branches share.qr tour.share.link share.share share.print share.png |
| tour-help | 5 | help | TOUR | tour.help.search tour.help.screens tour.help.jobs tour.help.questions tour.help.contact |
| tour-pages | 6 | pages | TOUR | pages.view pages.publish template.choices pages.labels pages.messages pages.preview |
| tour-catalog | 4 | catalog | TOUR | catalog.publish catalog.list catalog.add-product catalog.categories |
| tour-schedules | 3 | schedules | TOUR | tour.schedules.about schedules.new tour.schedules.list |
| tour-media | 3 | media | TOUR | tour.media.about tour.media.library tour.media.delete |
| tour-analytics | 4 | analytics | TOUR | tour.stats.locked tour.stats.about tour.stats.taps tour.stats.hours |
| tour-leads | 3 | leads | TOUR | leads.export tour.leads.filters tour.leads.list |
| tour-wifi | 4 | wifi | TOUR | wifi.section wifi.ask tour.wifi.keep editor.done |
| tour-requests | 3 | requests | TOUR | tour.requests.name requests.send tour.requests.status |
| tour-collaborators | 4 | collaborators | TOUR | collaborators.email collaborators.invite tour.team.people tour.team.invites |
| tour-usage | 4 | usage | TOUR | tour.usage.contact tour.usage.plan tour.usage.features template.choices |

Note on the table: `page.*`, `field.*`, `photo.*` and `nav.*` markers are generated from data (PAGE_SECTIONS, Field ids, photo slots, nav items), so they change when the layout changes. The `loyalty.*`, `collaborators.*`, `pager.*`, `counter.*` and `tour.*` markers are literal strings in code (checked in round 1). Source: `apps/owner/help/topics/*.ts` and `apps/owner/help/anchors.ts`.

### Screenshot status (round 2)
- Contact sheets built with PIL, six per sheet, in `audit/loyaltyteam/sheets/` (loyalty-01…09, team-01…08, signin-01…04, help-01…04). Tall pages are cropped to 1300 px on the sheets; the full pictures are in `shots/`.
- Opened and checked on sheets: loyalty-01 (program states and wrong values), loyalty-06 (tiers 1–3, twelve cashiers), loyalty-07 (tables, counter phone, last manager), team-03 (member views). Several earlier descriptions were corrected from these (tier 3 layout, the floating "+" overlap, member Arabic cause).
- Not visible in the cropped sheets (need a bottom-crop or a full view): the cashier list rows on 60/61/62, the save success message on 05, the phone list on 64, the last-manager confirm on 65, the team invite notices.
- Still needed: Arabic pictures for the invitation page, no-business page, service-off page, team member view (EN and AR), help topic page, staff picker (clean account), the resume state (not reached), the lesson in Arabic (start card did not appear), 1280 help picture (`help/10` is 390 px wide and must be re-taken).

## Specs written (all in `audit/loyaltyteam/`)

- `loy-off-on.spec.ts`, `loy-cards.spec.ts`, `loy-staff.spec.ts`: loyalty (passed).
- `signin.spec.ts`: sign-in and invitation outcomes (passed).
- `team.spec.ts`, `member.spec.ts`: team and member view (passed).
- `help-home.spec.ts`: help home, search, jobs, screens, topic (passed).
- `help-lesson.spec.ts`: lesson start, steps, failed save, close, tour offer, no-staff card. Steps 1–4 and failed save pass; resume not verified (page closes after close).
- `session.spec.ts`: signed out during save (passed).
- `tiers.spec.ts`: loyalty tiers 3, 2, 1 and 320 px (passed).
- `close-check.spec.ts`: close at step 1 (passed); failed save without close (passed). The close-after-failed-save result was withdrawn after the coordinator's check.
- Round 2: `member-capture.spec.ts` (member requests and answers), `loy-capture.spec.ts` (cashier counts, PIN lock and owner unlock, last manager, counter phone, wrong and failed saves, turn-off), `team-capture.spec.ts` (invites, expired row), `help-capture.spec.ts` and `help-ar.spec.ts` (resume, Arabic search, Arabic how-to; the Arabic lesson start and the leave-then-return test did not complete), `session.spec.ts` (signed out during save), `tiers.spec.ts` (tiers 1–3, 320 px).
- Contact sheets: PIL script output in `sheets/`.

Environment notes (not product findings): the WhatsApp host returned 403 from the sandbox proxy. Some runs waited for shared run slots held by other agents.

## Reviewer notes
- Accepted. "Saved. Stamping uses it now." when loyalty is turned OFF: confirmed in code (`screens/loyalty.tsx:186-187`, one text for every save).
- Invite errors do have a message in code (`collaborators.tsx` catch → notice at the top of the page), so "no message" was not proven; what stands is that it is far from the field.
