# Start here: carry on the NexTap UI/UX refactor

Parent: [INDEX.md](INDEX.md). Written 2026-12-26, about 22:00 Cairo time. Branch head then: `5b813252`.

This page is enough to carry on with only the repository. Where it differs from [the earlier prompt](../handoff-2026-12-26/PROMPT.md), this page is newer. **Trust `git log` over any status written here.**

- [Prompt to paste to a new agent](#prompt-to-paste-to-a-new-agent)
- [Status](#status-keep-this-part-up-to-date)
- [The goal](#the-goal)
- [How the owner wants the work run](#how-the-owner-wants-the-work-run)
- [Design taste](#design-taste)
- [Hard limits](#hard-limits)
- [New café setup](#new-café-setup)
- [Lessons and Help](#lessons-and-help)
- [Final full test](#final-full-test)
- [Real phone checks](#real-phone-checks)
- [Going live](#going-live)
- [Smaller open items](#smaller-open-items)

## Prompt to paste to a new agent

```
Continue the NexTap UI/UX refactor from where it stopped.
Repository: github.com/abdelrahman-elseht/NexTapCodex, branch claude/uiux-refactoring.
First read docs/runbooks/handoff-2026-12-26-evening/START_HERE.md, then run git log
and compare it with the Status part.
My design method: github.com/abdelrahman-elseht/ui-ux-refactoring-skill (read only, use it
for every screen). Animated parts to reuse: github.com/abdelrahman-elseht/components.
Answer me in simple, short English, even when I write in Arabic.
Before you change anything, tell me in a few lines what is done, what is next and what you
need from me, then wait for my OK.
```

## Status (keep this part up to date)

**Every session that finishes a piece updates this part, in the same commit as its work.** The setup pieces have their own status table in [ONBOARDING.md](../../specs/ui-refactor/ONBOARDING.md#build-plan-and-status).

Nothing on the branch is live. "Tested" means in a local copy, never on a real phone.

### Done

| What | State |
|---|---|
| Guest, staff and owner screens | Built and tested (screens head `a4673a42`) |
| Out-of-date browser tests | Updated (`d059189f`); the ones still failing are listed under [Final full test](#final-full-test) |
| Lessons and Help | All written and tested. Last fixes `81139bbc` and `ccc1ab09` **not retested** (builder's own local walk, English and Arabic, at 390 px; Help tests pass) |
| Cut Arabic word at the bottom of guest pages (`6ca511af`) | Tested, passes. Not on iPhone |
| Five small leftovers (`892e84f8`) | Built: Wi-Fi on a plan without guest Wi-Fi shows its own notice; a planned new price or bundle shows its items and price and lets the dates change; Arabic product names in the staff app's planned offer (its list also shows money in pounds, not piastres); the sign-ups lesson says only the last 7 days can be picked; the page editor's opening hours line names every open day. Walked locally by the builder, English and Arabic, at 390 px. Tested separately: all pass but one (old sign-ups dates), fixed in the row below |
| Three test finds after those | Sign-ups dates: the boxes allow only the last 7 days and say so, like the server. `page-move-section`: after Back it stayed stuck on an earlier step (English and Arabic); it now waits for Publish. Help home cashier phone picture remade (the script opens the Staff tab first). Walked locally by the builder at 390 px. **Short retest not done** |
| Photo fix on staging | Merged and deployed. The "known staging bug" in the earlier prompt is gone |
| Help pictures | Remade once (`dba89b70`). Five lesson steps could not be retaken and keep earlier versions, one step each of `product-choices`, `page-button-texts`, `page-button-messages`, `page-move-section` and `order-types` (the script found no marker; not checked whether the lesson itself works there). The Help home cashier phone picture, a sixth, was remade later |
| New design to staging | [Pull request 52](https://github.com/abdelrahman-elseht/NexTapCodex/pull/52) from `claude/project-thread-4zyfur`, a frozen copy the owner allowed for this: `3054975b` plus the pictures. All 4447 tests, the static checks and the build pass on it. **The owner merges it.** Later work is not in it. Do not push to that branch without a reason |
| New café setup: drawings and choices | All three parts approved |
| New café setup: build plan | Written, pieces 0 and A to P |
| Setup piece 0 (the shared frame and the Home card) | Built and pushed (`3fcb2929`). Walked locally by the builder, English and Arabic, at 390 and 320 px. Its Home card is switched off until piece P, so staging does not show it. Tested separately; what it found is fixed (old open page writing over newer work, the position lost after today's setup, typed text lost on leaving a screen), **fixes not retested** |
| Setup piece A (`send`, and reading the photos) | Built (`06c7a689`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with made-up reader answers. Not tried with a real photo reading, a real menu PDF or a real phone. Photo files are not kept after a reload (names and results are, in that browser only; a reload now says which photos to pick again). Separately tested at `578f216e`; its four finds are fixed (`b920666d`) and retested. The retest's three small finds are fixed (`6c51f86e`), and the two left after that (`05908705`); a later page's new choice for a dish already read is now offered on the choices screen (`d361882b`). Those were retested except one case; a later page's other price for a dish is now marked to check on the prices screen (`37be1594`), **not yet retested** |
| Setup piece C (`hours` and `reach`) | Built (`58a84a70`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with nothing read and with read values put in by hand. Not tried with a real photo reading or a real phone. Tested separately; what it found is fixed in `de294458` (short numbers, a second number's buttons, what unticked days keep, very long days, the add window's order, typed numbers kept), **fixes not retested**. Then `dd4311e4`: a half-typed or half-emptied branch, a short number and a short Wi-Fi password are kept in that browser, off the page, and say what is missing (walked by the builder, not retested; another device does not see them). The half-typed branch then passed its retest; a short Wi-Fi password (lost, network shown as open) and a short number ("123", publishable) failed it and are fixed in `6085c5aa`: the checkpoint now stops on a short number (walked by the builder to the published page, English and Arabic, not retested). |
| Setup piece E (`services` and `questions`) | Built (`2998cde7`). Walked locally by the builder, English and Arabic, at 390 px (the services list also at 320 px), with nothing read and with read services put in by hand. Not tried with a real photo reading, the wording call, a photo upload or a real phone. Separate test done; its three findings (card back picture, no picture with nothing read, one-language question note) are fixed in `8951ef70`, **fixes not retested** |
| Setup piece G (`sections` and `flavours`) | Built (`7e945603`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with nothing read (type, paste, ready sections) and with a reading put in by hand; the "reading" view with the reading call held, never sent. Not tried with a real photo reading or a real phone. The menu it saves is described in the setup folder's `INDEX.md`. Separate test done; its three bugs and five other points are fixed, **fixes not retested** |
| Setup piece D (`voice` and `words`) | Built (`0a0e7ad7`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with nothing read and with a reading put in by hand. The picked voice now goes with the existing service wording call (two new optional fields, same call; no extra cost). Own way is one Arabic and one English box, with no preview. The pick is kept in that browser; the words it wrote are saved in the draft. Then `f8d143fe`: the service card wording always asks for Arabic and English, with or without a reading (same call). Not tried with a real photo reading, a real wording call or a real phone. Separate test done; fixed in `0d5c12ef`: a third tick no longer unticks a voice and the pencil ticks nothing; an About the owner has in one language is kept and the other left empty (with one press to use the voice in both); own lines are the About when ticked; reason under the grey button; Arabic ready lines reordered. The bottom line follows the same one-language rule since `f04ef4bb`. Retest passed. After it: an Undo brings the owner's About or line back after "use the voice's ... for both", and the two button hints are grey, not red (walked by the builder only; the final full test covers it) |
| Setup piece B (`cafe` and `look`) | Built (`7ac7d927`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with nothing read and with made-up reader answers. A look has its own colours, so a pressed colour shows the five looks closest to it (a repaint in any colour would need a new saved field). Colours are read on the phone, no model call. Not tried with a real photo reading, real social screenshots, a real phone or Safari. Separate test done; its findings (no way to remove a logo or cover, the "welcome" opening in the previews, typed text after a browser quit) are fixed in `7d680b94`. The typed text is kept on the same phone; the test had opened an empty new browser. Retest passed; a photo reading was not tested |
| Setup piece H (`prices`) | Built (`2962669a`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with a menu saved through the Worker and unclear prices put in by hand. Differs from the drawings: a row "As guests see it" on the item (the drawings show no way in); "Choose several" covers the whole screen; a dot on other sections with something to check, and "Prices are right" shows them first; items with no price pointed out once before going on; Undo after doing something to several; the tags, photo and group windows are the Products screen's own. Separate test done; fixed after it: a price above 1,000,000 is shown as not saved, a group window left before "Done" opens again after a reload, fast typing no longer replaces a digit, a price of 0 says what guests see, Arabic owner screens here write "جنيه" (other setup screens still write "ج.م"). Not tried with a real photo reading or a real phone. **Retest asked, not done.** The whole-menu save on the server still takes a price above 1,000,000 (only the screen stops it) |
| Setup piece I (`choices`) | Built (`97acc5be`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with a menu saved through the Worker, a reading put in by hand and the writer's answer faked. Differs from the drawings: the "which items" row moves only the groups the owner places (the menu's extras, suggested ones, their own), never choices printed on particular items; a choice left without a price costs nothing extra. Add-on groups the menu photos printed with no item (also from a page added later) are now offered, unticked (walked with the reading put in by hand). Separate test done; its five finds are fixed in `8a9db461` (the owner is asked once before a choice with no price goes free, at the main button and at Skip, not on Back or the step list; a typed price is kept when the page closes; a removed group has Undo; a name missing in the screen's language is said on the card; partial groups show their count), **fixes not retested**. Not tried with a real photo reading, a real writer call, a real phone or Safari |
| Setup piece J (`photos`, item photos) | Built (`19546a53`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with a menu saved through the Worker and made-up reader answers, and without the reader. Differs from the drawings: a big section is in parts named from their own items ("Eggs and plates" and "Sandwiches"; for one dish, "Chicken and meat" or "Hot drinks"; else "Koshary and more"), never after the section, from fixed word lists on the phone; turning the switch on shows both names, filled, to keep or change; each part says which items it still waits for; photos added to a part try its items first (the Worker still asks about the whole section, same two calls; not measured with the real reader); pressing a tile opens its items to check or change; lines for what was left out and for photos still to check. Adding service card and gallery photos, which today's photo step also does, is not on this screen: check it before piece P. Not tried with a real photo reading, a real phone or Safari; flavoured items and naming numbered groups not walked in the browser. Separately tested at `19546a53`; fixed in `aa118c84`: a reload says how many photos to pick again and for which section, moving and removing a photo have Undo, a photo picked twice in one go is added once, and the item list no longer says "Press +" when there is none. **The fixes and the new parts not yet retested** |
| Setup piece K (`times` and `menu-ready`) | Built (`38be1325`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with a menu saved through the Worker, through publishing to the live screen; the published page holds the "Ready in" lines. Groups come from the section names by fixed word lists (no reader call; today's wizard asks a model about a section no word names): drinks 10, bakery and sweets 10, kitchen 20, big dishes 25 minutes. A group lists its section names under it. Separate test done; its four finds fixed (an item timed by hand keeps its time; a moved section is saved with the setup's progress, at the same moments as the position, so a browser killed outright before that loses it; the checkpoint says how many items have no price and lists them; big dishes 25), **retest asked**. Not tried with a real photo reading or a real phone |
| Setup piece F (`place` and `page-ready`, the end of part 1) | Built (`029e44bc`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with the About words, reviews and café details put in by hand, to the published page. Differs from the drawings: "Move or hide parts" also has the page editor's "Change" button, which opens the setup screen for that part; the stars are the page editor's amber ones; today's news stays until removed (a time limit is set in the app). The "Change anything again" row of every checkpoint now looks like the other rows. "Move or hide parts" draws the page in the setup's language (the editing preview takes `viewer`; the page editor passes none and is unchanged). Not tried with a real photo reading, a real phone or Safari. Separate test done (`setup-tests/about-photos/RESULTS.md`); fixed in `816f1de7`: the About box no longer goes blank in an Arabic setup on an English page (the words were saved, only the picture was drawn in a language without them; the page pictures at this checkpoint and in "Move or hide parts" now use a language guests read), a gallery photo over 20 MB is refused also on "Change", every refused file says why, and About words are saved as they are typed. **Retest asked.** The look screen's full page is normally the demo business (its own sample About, in the setup's language); when the demo cannot be drawn it shows the owner's page, now in a language guests read, so About is on it. Left: a long About is cut in the small picture. |
| Setup piece M (`arrive` and `ready-time`) | Built. Walked locally by the builder, English and Arabic, at 390 and 320 px, on a big plan, a smaller plan and an empty café; the WhatsApp number and minutes typed but not yet saved stay after the browser closes. Uses the Pager devices, ready time, late order and order limit calls as they are (no new one, no AI call). Differs from the drawings: the pencil opens a small window for the number; one line under the extra minutes says 5 are already added; a smaller plan sees each item's time instead of the countdown; the waiter page window shows its code only once the page and menu are published. The ways to order come from the page, so they follow piece L once it saves them. Not tried with a real phone: connecting it, the test ring and notifications. Separate test done; fixed after it: a number of only zeros is refused (arrive, contact and the add window), "Do it later" sends a typed number to the server at once, and the extra minutes line follows what is picked. Retest passed. The two points left then (a typed "Other" value reaching the line only on leaving the box, and no reason for a number of zeros in the add window) are fixed with piece P. The countdown after a waiter accepts was not tried |
| Setup piece L (`ways` and `bill`) | Built (`0b21c4bb`). Walked locally by the builder, English and Arabic, at 390 and 320 px, with a menu saved through the Worker; what was typed stayed after the page was closed without leaving the screen. Differs from the drawings: tax starts off (as agreed); the number of tables starts empty ("Any") and is asked only on plans that ring a phone; a warning shows when delivery or pick up is on with no WhatsApp number; the tax row has its own change button. The bill picture is the guest page's own summary with a made-up order. Not tried with a real phone or Safari. Separate test done; fixed in `942fbdc4`: a refused number no longer saves part of itself (numbers go on the page when the box is left), tax off reads "Not added", a warning at 100% tax, and the pick up card says guests choose a time. The stop before closing does cover delivery and pick up on a page with its version file; the tester's local address had none. Retested; a later report of a delivery price not kept came from the test harness (`page.route` never sees the save sent while a page unloads). Delivery price, tables, tax and service are covered end to end by `tests/e2e/owner-setup-numbers.spec.ts`. The draft reaches the server when a part ends, on "Finish later" and when the page is left, not between the screens of a part |
| Setup piece N (`offers` and `stamps`) | Built (the commit "build the new setup's offers and stamp card screens"). Walked locally by the builder, English and Arabic, at 390 and 320 px, with a menu saved through the Worker; what was typed in an offer window stayed after a reload, and the stamp card was turned on. Offers are the page's checkout offers (ids `setup-…`), proposed by fixed patterns, no AI call; the stamp card is the Loyalty program. Differs from the drawings: "Give both or only the bigger one" shows only when two ticked offers take money off the bill, because free items and free delivery are always given on top (the drawing shows the switch for "3 coffees, pay for 2" with "10% off"); the pairing idea (an item at half price with a coffee) shows only when free delivery is not offered, so there are never more than three ideas; offers say "from 200", not "over 200". Not tried with a real photo reading, a real phone or Safari. Separate test done; fixed in `003aeaa0`: Undo after removing an offer, an offer that repeats another cannot be saved, a line with what two stacked discounts take (the second comes off what is left, as on live pages), the stamp chip names the picked item, and its picker shows no cup where an item has no picture. **Fixes not retested.** Open: a saved offer holds one name, so ready-made names stay in the page's language on the Arabic page After the separate test: ready-made offers are saved with their name in both languages (no AI call, no database or guest script change); not yet retested. Retest: one more find (Undo of an offer already on the page did not reach the page if the removal had been saved) fixed; not yet retested. |
| Setup piece O (`people`, `orders-ready` and `live-lessons`) | Built (the commit "build the new setup's team screen, last checkpoint and first lessons"). Walked locally by the builder, English and Arabic, at 390 and 320 px: adding, changing and turning off staff with Undo, an invitation and cancelling it, a helper's role and stopping access, publishing, and the three lesson rows. Differs from the drawings: a helper's role is chosen after they join, because an invitation holds no role; "Just me for now" is hidden once someone is added; the change windows were not drawn and follow the Team screens. Not tried with a real invitation email, a real phone or Safari. Separate test done; its finds are fixed (one invitation per email whatever the capitals, also on the Team screen; the 40-character name limit is said; table buttons with no table count; the lesson row is now "A new order arrives", as its lesson; no bare count on the page picture of a café with no name), **fixes not retested**. Cashier and waiter sign-in on a counter phone not tried yet |
| Setup piece P (the switch) | Built (the commit "make the new café setup the only one"): `/setup` is the new setup and the old wizard is gone. Walked locally by the builder, English at 390 px and Arabic at 320 px: a new owner, cafés part way through the old setup (published and not), a finished one, "Publish without the marked details", and the three leftovers (the choices box after a typed 0, zeros in the add window, a typed ready time). All unit and owner UI tests and the build pass; the browser (end to end) set was not run. What differs from the old setup is listed under "The switch" in ONBOARDING.md. **Separate test not done** Separate test done once; fixed after it: a finished café's setup address leads Home, and an empty menu says guests will see no items (publishing still works). A half-way unpublished café still opens setup straight away, as today's app does. Zeros as the only number could not be published when walked again, now pinned by a test. Short retest asked. |
| Full test, guest page finds | One real bug, fixed: a page first published by staff (or an AI check trial page) took orders while closed; a page's first publish now turns ordering times on, whoever makes it. A page already live without them stays as it was until its owner publishes (on purpose). Not bugs, left as they were: the hint under Confirm is hidden once all is filled (the testers read the hidden text); a missing building is named under its field on a tap of Confirm or on leaving it; an unsent table order's "Not sent", "Show this to your waiter" and order code are the planned way to order without internet; the gold circle is the open tab's own button, and the bar has no words. Walked by the builder, English and Arabic, at 390 and 320 px. Separate retest not done |
| Setup and lesson finds of the full test | Fixed and walked locally by the builder, English at 390 px and Arabic at 320 px; 649 owner UI and Help tests and the static checks pass. A café with no manager is told so on the team screen and in the counter phone window, with a button that adds one there (the server rule is unchanged); a pasted line with no price and nothing under it is named and can be added as an item; the publish line asks only for what is missing (a number typed but not valid already said "Check this number" in the same browser); Sold out today, Change a price and Set how long an item takes carry on from an item's own page; the café screen asks for the place in both languages (left empty, guests of that language see the other one). **Separate retest not done.** Browser (end to end) set not run |
| Final full test: changes lost without internet | Fixed. A change on Your page that the server has not taken stays on the phone (`apps/owner/unsent-page.ts`), says "Not saved yet", and is sent when the connection is back, on "Try again" or after a reload; a page changed elsewhere meanwhile asks which to keep; Publish and Home's Publish say nothing was published; Products says "Not published"; the Wi-Fi screen asks before leaving after a failed save and sends it again on reconnect (the password is not kept on the phone); the help card no longer covers Publish. Two finds were not real (an unsaved product photo stays on the list and leaving Products asks; a failed product save already says so). Tests: `tests/e2e/owner-unsent-changes.spec.ts`, English and Arabic, 390 and 320 px. Separate retest passed; its 5 spec failures were the spec, not the app: the spec was written before a page's first publish turned ordering times on, so it waited for the "Orders will follow your hours" window, which a café made today never gets. The spec now checks both cases (no window; and a page live without order times, which is asked first), in both languages and widths; it and `owner-offer-waiting` passed four times over (100 of 100). Not tried on a real phone or Safari |
| Final full test: an item offer lost its Publish button | Fixed (server only). An offer saved in the page editor waits for a Publish, but `domain/page-behind.ts` did not count it, so on a later visit "Your page" and Home said nothing waited while guests still saw the old price (Products did show "Publish changes"). A running schedule the live page does not have now counts. Tests: `tests/integration/phase1-schedule-publish-scope.test.ts`, `tests/e2e/owner-offer-waiting.spec.ts` (saving to the guest's cart). Staging (`release/staging`) has the old rule. **Separate retest not done** |
| Final full test: cashier finds | Fixed. Ignore on an order that another phone already confirmed changes nothing and says who confirmed it (nothing needed the old rule; Confirm after Ignore still wins, on purpose). A turned off cashier's open phone is refused at its next press and says why, with no extra database read or request. A send with no reply says "Checking this order", then shows the real state from one existing read-only check (no timer). No database change; the order rule ships with the staff Worker. Walked by the builder with two phones, English and Arabic; all order unit, UI and integration tests pass (1,211); order browser tests pass (30, camera and sound ones skipped). Still so: a phone where nobody signed in can answer orders; the owner's own phone still says "Not saved" on a lost reply. **Separate retest not done** |
| Retest find: a lost reply never settled | Fixed. A reply can be lost without the phone going offline, so the one check was lost too and nothing asked again. The cashier phone now asks again after 5 s, 30 s and 2 minutes (at most 3 more read-only requests for each lost reply, only while unsure), then says "Connection lost. Press Try again."; it still asks when the connection is back, the app is looked at or an order rings. This replaces "no timer" in the row above. No server change. Tests: `tests/unit/cashier-answers.test.ts` and a browser test in `journey-j6b-cashier-orders.spec.ts` (all 11 pass). **Separate retest not done**; not tried on a real phone or Safari |
| Retest of that: too many checks, and Cancel | Fixed: the open order card and the cashier's own checks asked about the same order at the same moment. One check for an order is now on its way at a time, so a lost reply costs 1 read while the connection works (was 2), and 4 if every reply is lost (at once, 5 s, 30 s, 2 minutes; was 5). A tester on the development server saw 3 and 6, because React asks a card's question twice there only. The 2 at once came before the spaced tries; the card's own check is older than all of this. Recovery and its timing are unchanged. Cancel order whose request never arrived was not a bug: pressing Cancel order and Yes again cancels it once (the tester clicked the error words). With only the reply lost, the phone still says "Not cancelled" although the guest already sees it cancelled, until Cancel is pressed again (unchanged). No server change. Tests: `tests/unit/cashier-answers.test.ts` and `journey-j6b-cashier-orders.spec.ts`. **Separate retest not done**; not tried on a real phone or Safari |
| Final full test: choices, planned offers, phones | Fixed: a new group of menu items shows the title guests will see above its button, with both languages (it was under the whole menu); planned offers are told apart by name or items and what they take off; the phones page says a cashier phone shows there once its alerts are on and links to the list in Loyalty, Staff. Not a bug: a guest cart with no amounts (the digits are drawn where reading the page's text does not see them; every amount shows) and a picked item's price (Menu price, Free and Other price are under the ticked item). Walked by the builder, English and Arabic, at 390 and 320 px. **Separate retest not done**; not tried on a real phone or Safari |
| Lesson finds of retest 1 | One real, fixed: a Products lesson that starts while an item's own page is open (from "Add choices first" in "One choice is sold out") lit nothing; it now lights Products (`help/tour/engine.ts`, unit test added). Not real: the Sold out and Change a price ring is round the whole list, not the word "Sold out"; the tester's script tapped the middle of the ring, which fell on that word. Sold out, Change a price and Set how long an item takes finish from the list and from an item's page, English 390 px and Arabic 320 px (builder's local walk). **Separate retest not done** |
| Final full test: sections and photos | Two real, fixed: deleting a category now says where its items went (no Undo, on purpose: not the product Undo); a photo over the plan's limit is refused as it is added on Products, with the reason, not at Save (no new request). Two were tester mistakes: the sold-out line is hidden while the switch is off, and a helper with page editing does see "Your page" (a link, not a button). Walked by the builder, English at 390 px, Arabic at 320 px. **Separate retest not done**. Then: a helper without publish access now gets "Someone who can publish has to publish it." in place of "Publish changes" on Products (and on Home for a page that is not live), no access changed. The coordinator chose this, not the owner; the owner can undo it |
| Final full test: lessons a helper cannot open, "Counter mode" words | Fixed. Help, search, links, lesson addresses, tours and a half-done lesson now give a helper only what their access lets them finish, by the menu's own rule plus the server grants each lesson's saving step needs (`apps/owner/help/access.ts`; a new lesson that saves or publishes needs its grant there). The phones page row says "This phone: On/Off" and the lines under it name this phone, English and Arabic; its Help pictures are remade. Walked by the builder as a helper with page view only, English at 390 px and Arabic at 320 px; all unit and owner UI tests pass. **Separate retest not done**; browser (end to end) set not run; not tried on a real phone or Safari. Then: **Wi-Fi setup is offered to the owner only** (More, side menu, quick actions, Home, Your page, sign-ups screen link, Help), because the screen refused every team member: the Worker gives the guest form (GET /wifi-form) to the owner alone, even with page editing and sign-up access (server not changed). A press on the Wi-Fi part inside "Move, hide or edit on the page" now does nothing for a team member. Left: a team member who types its address still gets the refusal |
| Final full test: last café setup finds | Two real, fixed. An item with no price is left off the guest page (unchanged), but the setup said guests see it without one: setup, Products, the old item editor and two Help documents now say guests do not see it until it has a price, Products marks it "Not shown: no price", and after deleting or publishing such items Products no longer says guests still see them. Clearing both café name boxes on a page made with only a Latin name brought the name back and kept it on the page: it is now cleared, and the checkpoint asks for it. Not bugs: the unread screenshot (the test's fake missed the calls the app sends in one batch; with them faked the reading fills the page; that held for one screenshot only, see "Screenshot reading with several screenshots") and the "Sent" stamp over the receipt's guest details (the design: thin ink, the print reads through it). Walked by the builder, English at 390 px, Arabic at 320 px; unit and UI tests, static checks, build and size budgets pass; browser (end to end) set not run. **Separate retest not done** |
| Owner app's first download, Wi-Fi press by a helper | Fixed. The first file had grown from 169,816 to 177,401 bytes (gzip) at the sections and photos fix, because the workspace re-exported two helpers from the Products screen and so tied its parts to the start. The unused re-export is gone: 168,633 bytes now (a little under the earlier size, since three other small files had come in the same way). A test keeps on-demand screens out. A helper's press on the Wi-Fi part does nothing. All unit and owner UI tests pass. Not walked in a browser; **separate retest not done** |
| Final full test: cards in one language only | Four real, fixed. A service named only in the page's own language is left off the other language's page: on purpose (owner, 2026-12-21), so it stays, and the open card now says it where the name is typed. A review that cannot be saved names the empty box (which boxes are required is unchanged: the page's own language needs the words and the name; an Arabic page already shows the English ones when its own are empty). A category's two name boxes are labelled by language, and its Help picture is remade. A menu card's one-line description ends in "…" instead of stopping mid-word (one CSS rule; live pages get it at their next publish). No request, server or database change. Walked by the builder, Arabic at 320 px, English at 390 px; unit and UI tests, static checks, size budgets and `owner-full-journey.spec.ts` pass. **Separate retest not done**; not tried on a real phone or Safari |
| Retest of sections and helpers: two finds | Both fixed. A team member's Wi-Fi card in Help holds only the sign-up jobs, so it is now named "Wi-Fi sign-ups" with the sign-ups list as its picture (the owner's card is unchanged). The photo-limit refusal (the early one on the screen and the Worker's after an upload) and the line after deleting a category now follow the app's language when it is switched. No request, server, access or budget change; the first download is the same size. New tests failed before the fixes and pass now; static checks, size budgets, owner UI and Help unit tests pass. The card was looked at by the builder (team member with every page access, English at 390 px, Arabic at 320 px; owner at 390 px); the two messages are covered by tests only. **Separate retest not done**; browser (end to end) set not run; not tried on a real phone or Safari |
| Screenshot reading with several screenshots, and sized items with no main price | Two real, fixed. Four or more ordinary phone screenshots were never read ("We could not read your photos"): the two readings that each carry the screenshots left in one `POST /owner/batch`, over the server's 2,000,000 limit (413); staging has the same code. Over that size they now go one by one, so two requests in place of one refused one; no limit changed. The testers' own fake was also at fault for one screenshot: its batch handler replaced the one that refused the batch, so the reads reached a local server with no AI. An item with sizes and no main price (an owner can get there by emptying the price box) is still hidden from guests; its words now say the main price is missing, English and Arabic. Walked by the builder in a browser with made-up answers, English at 390 px and Arabic at 320 px; owner UI tests, types, lint, build and size budgets pass; browser (end to end) set not run. **Separate retest not done** |

### Running

Wave 1 of the [build plan](../../specs/ui-refactor/ONBOARDING.md#build-plan-and-status) (pieces A, C, E and G) is built. Which of its pieces still wait for a separate test is in the table there.

Last lesson fixes: finished. A two-item bundle keeps both ticks (walked in English and Arabic, with and without the lesson; no change needed). Arabic product names in a planned offer are fixed in `ccc1ab09`.

### Left, in order

1. New setup: every piece is built, the switch included. The separate tests and retests still open are in the Status rows and in the [build plan](../../specs/ui-refactor/ONBOARDING.md#build-plan-and-status).
2. [Short lesson retest](#lessons-and-help).
3. Retake the six missed Help pictures and check those five lessons. Items 2 and 3 can run beside item 1.
4. [Final full test](#final-full-test).
5. [Real phone checks](#real-phone-checks), with the owner.
6. [Go live](#going-live), only when the owner says so.

### Waiting for the owner

| Question | Until answered |
|---|---|
| Read 25 menu photos in setup, not 20? About half a US cent more per new café, once | Stays 20 |
| "Another way" under "Write your own way" costs one reader call each press. Add it? | Left out |
| The old setup sorted several service photos onto services by itself; the new one takes one photo on each service's card. Add the sorting? | Left as drawn |
| Did "the background of the services" mean the back of a service card, or its colour? | The back is drawn |
| Three waiter features, yes or no: O-51 alert on a phone that only has the waiter page; O-55 a new or lost waiter phone starts empty; O-57 a table calls the waiter or asks for the bill | Not built |
| Warn when the loyalty free item leaves the menu? Needs a database change | Not built |
| On a phone, the bottom bar covers the lower edge of the big word at the end of a guest page. Fix it? | Not fixed |
| NFC card links on the live system (see [Going live](#going-live)) may need DNS or routing | Ask before building |

The landing page is paused until the owner asks. See section 14 of [the earlier prompt](../handoff-2026-12-26/PROMPT.md).

## The goal

Redo the whole UI/UX of NexTap (guest, staff and owner screens, Help, and new café setup) so an ordinary café owner or cashier gets it without help. **Nothing the product does today may get lost.**

## How the owner wants the work run

- They write in Egyptian Arabic, often by voice. Answer in **simple, short English**, with small tables where they help. Keep messages very short.
- The main session plans, hands out, checks and reports. It does not code. It guards against drift and regressions.
- One fresh session per job, none running very long. A long one writes where it stopped and a fresh one continues.
- A strong model at high effort for code and drawings. A small, fast model at high effort for tests and read-only work.
- At most 4 build sessions at once. Test sessions can run beside them.
- **The session that builds a screen never tests it.** Another one uses it like a café owner and a customer; bugs go back to the builder; then retest.
- Two sessions never edit the same files. Pull before you start and before every push.
- Show options as pictures of real screens, at phone size, in English and Arabic, with real café words (never "Line 1"). Send pictures early and often.
- With each choice, first say who sees the screen, when, and what is wrong today. At most two options, and your recommendation. Build a new design only after they pick. Record each pick in its spec the same day.
- Do not ask again for pictures of things already chosen.
- Check in the running app before you say what it does. Say what was checked, what failed and what was not checked.
- No work they did not ask for.

## Design taste

- One everyday question or goal per screen, one main button, nothing competing with it.
- Compact: related things close together, small tags, no wasted space, no big half-empty page, no long scrolling. Rare things are closed lines that show their current value.
- Plain words. A number example where a choice needs one. Ranges say what they cover ("45 days", not "All").
- Numbers: one big number and one everyday sentence. Ask "what will I do tomorrow, and what is it worth in pounds?"
- Show the real result while they edit. Changes save by themselves with "Saved" and Undo where that suits. Editable things look like boxes with a pencil.
- Suggestions can be ticked, several at once, edited, and there is always "add my own".
- White space, no cards inside cards, no coloured badges, one row open at a time, chosen items dark with white text, flat buttons that react. Existing tokens and shared parts only.
- Reuse the built screens' parts and ideas, shorter, so everything feels like one product. No new pattern where one exists.
- English and Arabic are equal, right to left included. Formal, simple Arabic in the app and Help: «النادل», «العميل / العملاء», «الكاشير», «أرني الطريقة». Only café voice samples and guest reviews may be Egyptian.
- Cashier screens: assume the cashier knows nothing about phones.
- Optimised micro-animations that give correct feedback. Never drop or re-time an animation of the guest page.

## Hard limits

- Work only on `claude/uiux-refactoring`. Never `main`, `staging` or `release/staging`. No pull request, merge or deploy unless the owner asks.
- No option that changes the architecture or adds cost. Get the most from data already saved and requests already made. An exception needs a calculation proving no added cost and low risk, and the owner still prefers to avoid it.
- No database migration, remote resource, DNS, real customer data, real invitation or live AI call without asking.
- Guest page script limits are nearly full (`scripts/customer-view-baseline.json`): `cart.js` 11,870 and `cart-order.js` 2,926 have no byte left, `group-cart.js` 8,910. Raising one needs the owner's own OK.
- The staff app's first file stays small: do not statically import `staff-api` or `staff-state` from `main.tsx` or `staff-rights.tsx`.
- The repository is public: no personal names, emails, secrets, customer data, AI names, co-author lines or session links in anything pushed. Do not rewrite history.
- Commit author and committer: `NexTap <dev@nextap.invalid>` (set `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL`). Check `git log --format=fuller` before every push.

## New café setup

The plan, the choices and the piece status are in **[ONBOARDING.md](../../specs/ui-refactor/ONBOARDING.md)**. The approved pictures, one per screen:

| Part | Pictures |
|---|---|
| 1. Your page | [SCREENS_PART1.md](SCREENS_PART1.md) |
| 2. Your menu | [SCREENS_PART2.md](SCREENS_PART2.md) |
| 3. Orders and people | [SCREENS_PART3.md](SCREENS_PART3.md) |
| Everything setup asks for, on one page | [EVERYTHING.md](EVERYTHING.md) |

**Tax starts switched off.** The drawings show it on; the drawings are wrong there.

What the owner said while planning it:

- An owner alone finishes in 15 to 20 minutes (a 10-hour job today by hand). The reader prepares everything; the owner checks, changes or skips, and can come back any time. Every step also works without it.
- Publishing is the owner's choice at each checkpoint.
- No menu language question: NexTap writes both Arabic and English, in the tone of the café's own posts.
- The first drawing got 3 out of 10: rushed, things missing, below the quality of the earlier screens. Check a screen against [Design taste](#design-taste) before showing it.
- Search and AI-search text (structured data, sitemap, `llms.txt`) is background work for later, not part of setup.

Drawing scripts, if a screen must be redrawn: [drawing/](drawing/README.md). The old wizard was removed with piece P; what stays in `apps/owner/screens/onboarding/` is in its `INDEX.md`.

## Lessons and Help

All lessons and Help documents are written. To write or fix one, read "A good lesson" in `apps/owner/help/topics/INDEX.md`, use the exact button words, and give every nothing-to-do state a `missing` entry.

**Retest `81139bbc`** (a separate session, English and Arabic):

- Special day: the last step names the button "Save".
- Contact numbers lesson with no number left.
- Delete an item: Publish during the 10-second Undo window.
- The "waiting order" Help document names the real button.
- Change a planned offer: Next stays on an unfinished form, and the buttons can be tapped.
- An Arabic planned offer lists the products by their Arabic names.

**Never tested yet:** in Arabic, planning an offer to the end, moving a section, empty numbers, empty sign-ups and choosing a page style; in both, empty planned changes and Wi-Fi not in the plan. "Sharing turned off" can only be set by NexTap staff.

Possibly still open, wording only: the tax message could say 0 to 100; the "leave cashier mode" document does not mention "Which manager?".

**Pictures:** all were remade on 2026-12-27 with `node scripts/help-shots.mjs` (75 minutes in a cloud container). Six are still the earlier versions (see [Status](#status-keep-this-part-up-to-date)). The full gate must stay green: staging's deploy runs it.

- `--topic <id>` does one lesson. It never deletes an unused picture: remove the two `.webp` files and the line in `record.ts` by hand. It can rewrite shared `overview_nav-*` pictures.

## Final full test

Before going live: everything together, compared with the start commit `24da8a90` (nothing lost). How to run it: sections 11 and 12 of [the earlier prompt](../handoff-2026-12-26/PROMPT.md).

- Full gate `npm run check:all` (20 to 30 minutes for the tests alone), then `npm run build:apps` and `npm run check:bundle-budget`.
- The whole browser set, one file per run for `site-templates-pick`. These fail the same way on `24da8a90`: `leads-inbox`, `media-real-compression`, `public-offline`, `staff-directory`, `journey-edge` F1. Flaky: `journey-j10` receipt contrast, `journey-j6b` "a send that fails" (run it alone), `journey-edge` E7 (depends on the clock).
- Sign out with a real cookie session; "Stop the ring" with a test order; move and hide by a helper without publish rights, a new empty business and an Arabic guest page; a timed run of the guest page animations.
- Loyalty when its data is slow or fails; a very long order message; "free item ready" after the last Confirm; a never-published page; helper views; Sales with real numbers in Arabic at 320 px; a long English business name in the Arabic header.
- Tasks not settled, no bug seen: O-9, O-16, O-23 (at 1280 px), O-33, O-34, O-35, O-39, O-60 (priced orders), O-61, O-64, O-66 in [TASKS.md](../../specs/ui-refactor/TASKS.md).

## Real phone checks

Never done: real phones, iPhone or Safari, screen readers, real emails, real WhatsApp, a deployed copy, live AI.

- Ring, and alerts with the ring off; the cashier camera on an iPhone and an Android; a photo of a code; scanning a printed pale gold QR code.
- On the red ring screen: Confirm with the total, a cancelled order, a repeated order (they need real orders).
- A real photo upload; the Arabic big footer word on a published page.
- The Orange Cash code once on an Orange line.

## Going live

Only when the owner says so.

1. Build the live NFC card link first. Cards are made with `<public address>/c/<token>`, but only `/local/live/c/:token` exists (`routes/domain.ts`), which works on a test computer only. No card may be handed out before this.
2. Database migration `0058_order_history`.
3. The staff Worker, then the owner Worker and app together (Worker before app).
4. Publish every live café page again: older published pages keep the old scripts and the old offer price rule, and ask for item choices only after their next publish.

`release/staging` changes only by a pull request the owner merges, and a push there starts a staging deploy. Merging it into the work branch conflicts in `apps/owner/screens/media.tsx` and `routes/owner-media.ts` (keep the work branch's item name column and the live-page column). The old pull request #46 to `main` must not be merged. The owner also needs to give real plan names, prices and the WhatsApp number (landing page).

## Smaller open items

- Missing-name message on an Arabic page: tried for a product only.
- A stale delivery or pickup page still sends a line that sold out meanwhile; staff see it flagged.
- Check that a real new café gets Cairo time in Opening hours (a test page showed UTC).
- "Publishes not finished" in the staff app is always empty: nothing writes `publication_candidates`.
- "Last downloaded" in Order history shows only on the 45-day view. Ask if that is wanted.
- Red ring screen: a checkout offer has no "Offer price" mark under the item; the "add the stamp later" line shows on an order with no number.
- Arabic Sales: the range and the weekday "All" both read «الكل», and short weekday names are hard to read.
- Asked of nobody yet: waiter card search (O-54); waiters seeing each other's work (O-53, adds server reads); telling the cashier when a guest tries to cancel after Confirm (O-8); which phone rang (O-41, stored change); taking a page offline.
- Left out on purpose: staff S-13, S-14 undo, S-15, N-8; branches shown together; a typed order code; who changed what.
