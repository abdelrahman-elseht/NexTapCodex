# C · Cashier phone (counter mode) · audit report

Scope: the owner app used as a cashier phone (`/owner/` with counter mode on). Read-only audit of code under `uiux` and of the running local app (iPhone 13 viewport 390×844, EN and AR). Demo data only. No code was changed.

Evidence key: **[B]** seen in the browser this run, with picture or result record. **[C]** code only, not run. **unsure** = not verified.
Results log: `audit/cashier/shots/results.jsonl`. Pictures: `audit/cashier/shots/cashier/`. Specs: `audit/cashier/c01…c06*.spec.ts`.

Labels used: PURPOSE, COMPETING, CROWDED, SPEED, FEEDBACK, MOTION, WORDS, LAYOUT, DUPLICATE, BUG, MISLEADING, MISSING.

---

## Screen list (26 screens and states)

| ID | Screen or state | Seen |
|---|---|---|
| C1 | Sign-in list "Who is at the counter?" | B |
| C2 | PIN pad (EN, AR) and wrong PIN / locked PIN | B |
| C3 | No cashiers yet | B |
| C4 | Cashier home: stamp screen, with "Orders now" and phone form | B |
| C5 | Alerts bar "Get order alerts on this phone" (on / off / blocked) | B |
| C6 | Ring tap gate "Tap anywhere to turn the ring on" | B |
| C7 | Ring alert, one order (red full screen) | B |
| C8 | Ring list, N new orders | B |
| C9 | Queue sheet "N waiting" (One by one / See all / Bigger / Hide) and hidden pill | B |
| C10 | Order card (confirm, ignore, open) | B |
| C11 | Ready step and "Cancel this confirmed order?" | B (Ready) / B (cancel question) / result not run |
| C12 | "Not confirmed (n)" sheet with swipe rows | B (pill only) / rows C |
| C13 | "Being made" list (made orders) | B |
| C14 | Scan a guest's order (camera) | B (camera refused) / preview C |
| C15 | Scan free-item code (camera) | B (camera refused) / preview C |
| C16 | "Orders now" and "Stop orders" sheet | B |
| C17 | Stamp by number: add, too soon, undo, find card | B |
| C18 | New guest and "Give" free item | B |
| C19 | Loyalty switched off | B |
| C20 | Plan without loyalty (tier 3) | B |
| C21 | Minimum order checkbox | B (unticked, ticked) / rejection C |
| C22 | Leave cashier mode (manager PIN) | B |
| C23 | Help list, search, topic | B |
| C24 | Staff setup page `/owner/staff` (chooser, confirm, failure) | B |
| C25 | Offline stamp | B |
| C26 | Order arriving while Help is open; ring in Arabic | B |

---

### C1 · Sign-in list
**For:** choose which cashier is working before the PIN.
**Everything on it:** heading "Who is at the counter?"; one button per active cashier (name); "Leave cashier mode"; header (café name · phone label, truncated), "Turn on ring", "العربية/English".
**States:** with cashiers [B c01-01-signin-list-en]; no cashiers [B c01-05-no-cashiers-en, text "No cashiers yet. The owner adds them in Loyalty stamps."]; Arabic [B c01-07-signin-list-ar].
**By itself:** nothing (no timer).
**Findings:**
- C1-a · WORDS · low · "No cashiers yet. The owner adds them in Loyalty stamps." Shown in [B c01-05]. Unsure whether the same copy shows on a plan without loyalty.
- C1-b · FEEDBACK · low · Header subtitle is cut to one line ("Morning Bun … · Front…") [B c01-01]. The label is needed to tell phones apart and is cut.

### C2 · PIN pad and sign-in errors
**For:** a cashier types a 4–6 digit PIN.
**Everything on it:** the cashier's name in the title; "4 to 6 digits" subtitle (AR "٤ إلى ٦ أرقام"); dot row; keys 1–9, 0; delete key; OK (disabled under 4 digits); Back. AR: "دخول", "رجوع".
**States:** typing one digit [B c01-09 AR]; wrong PIN: alert "Wrong PIN." [B c01-02]; after 5 wrong: "Too many wrong PINs. Try again at HH:MM." for 15 minutes [B c01-03-pin-locked-en]; correct PIN during lock refused [B].
**By itself:** after 5 wrong PINs the cashier is locked for 15 minutes (code `domain/counter.ts`, `CASHIER_PIN_TRIES 5`, `PIN_LOCK_MINUTES 15`).
**Findings:**
- C2-a · BUG · low · `apps/owner/screens/counter/pin-pad.tsx:11`: `submit` clears the PIN after `await onSubmit(pin)`. Digits typed while the server answers are wiped when it answers. [B: the spec hung on this until it waited for "4 to 6 digits".]
- C2-b · FEEDBACK · low · No attempts-left count before the lock; the first wrong-PIN alert says only "Wrong PIN." [B c01-02].

### C3 · Cashier home (stamp screen)
**For:** the working screen for the cashier: orders, stamps, scan, stop orders, sign out.
**Everything on it (signed in, 390 px, page height 925 px ≈ 1.1 screens) [B c02-01]:** header (café · label, "Turn on ring", "العربية"); alerts bar ("Get order alerts on this phone." + "Turn on"); "Scan a guest's order"; "Orders now" card (On-site / Delivery / Pickup, "Open" badges, "Stop orders"); "Guest's phone number" field; "Add stamp" (disabled until 7 digits); "Find card"; "Scan free-item code"; "How stamps work"; footer "Sign out · Help · Leave cashier mode".
**States:** signed in [B c02-01]; after sign-out [B c02-03]; after leave [B c02-06 → owner app]; loyalty off [B c05-13]; tier 3 [B c05-15 record: no stamp section]; offline [B c05-22].
**Findings:**
- C3-a · COMPETING · medium · Two "Turn on" controls on the same screen: the alerts bar "Turn on" and the header "Turn on ring" [B c02-01; text in actions list]. Help text refers to "Tap Turn on ring" (`help/topics/docs-cashiers.ts:86`) and lesson step "Tap Turn on ring" (`help/topics/counter.ts:56`), while the alerts bar button says "Turn on". Labels read the same at a glance.
- C3-b · CROWDED · low · Stamp, scan, stop and sign-out all sit in one column; the phone form is below the stop card at about 1.1 screens [B c02-01].
- C3-c · LAYOUT · medium · The "Not confirmed (n)" pill overlaps the "Find card" button at the bottom left [B c06-06-card-after-help-en; also c03-03].

### C4 (part of C3) · "Orders now" card
**Everything on it:** three types with "Open" or "Stopped until …", "Turn on" per stopped type, "Stop orders" button, "On-site: stopped." status line.
**States:** all open [B c05-16]; on-site stopped until 3:56 PM [B c05-20 text record]; turned on [B c05-21 record: "On-site: turned on.").
**Findings:** none beyond C3-a (the "Turn on" button inside this card is a third "Turn on" on screen when the header and alerts bar show the same word, [B c05-20 actions list]).

### C5 · Alerts bar
**For:** turn on order alerts (OS notifications) for this phone.
**Everything on it:** "Get order alerts on this phone." + "Turn on". Blocked: "Order alerts are off on this phone." + "Turn on" [B c02-11]. After tapping while blocked, the same text remains with no explanation [B c02-12].
**States:** shown after sign-in when push is possible and alerts not on [B]; blocked [B c02-11/12, Notification.permission simulated as denied]; iPhone not installed: [C] `cashier-app.tsx` alerts branch, not run.
**By itself:** the bar is removed once alerts are on [C].
**Findings:**
- C5-a · MISSING · high · When alerts are blocked, the bar says they are off and offers "Turn on" again, with no text on how to allow them in the browser or phone settings [B c02-11, c02-12; code `cashier-app.tsx:167`]. A tap after a block changes nothing visible.
- C5-b · MISSING · high · Alerts off while the app is closed: the bar shows only after sign-in [C]. Whether a cashier who never sees the bar knows alerts are off is unsure.

### C6 · Ring tap gate
**For:** the phone needs one tap before the ring can sound.
**Everything on it:** "Tap anywhere to turn the ring on" over the whole screen; a second line says that after the app opens, one tap is needed before it can ring [B c03-00 before sign-in; text in `counter-ring/copy.ts:16`, `help/topics/docs-cashiers.ts:86`].
**States:** shown on load before sign-in [B]; shown again after reload when ring is armed [B c03 record].
**Findings:**
- C6-a · FEEDBACK · medium · The gate covers the whole screen; the cashier can't see the list or the sign-in until they tap. The text says the ring needs a tap; it does not say why it stops when the page reloads. Recorded, not solved.

### C7 · Ring alert, one order
**For:** a new order arrives and has to be seen.
**Everything on it [B c03-02-ring-one-order-en]:** full red screen; heading "New order"; the card: table tag, guest name, items with quantities; one button "Got it".
**States:** on-site [B c03-02]; delivery [B c03-07-ring-delivery-en: "New order / Delivery / 1× Espresso / Got it"]; late [B c03-12-ring-late-en, "Late" badge]; Arabic [B c06-07-ring-ar: "طلب جديد", button "تم"]. The Arabic card is mostly empty red space under a single line [B c06-07].
**By itself:** one sound for any number of orders (code `ringer.ts`); the ring stays until "Got it" [C].
**Findings:**
- C7-a · MISSING · high · Guest cancels while ringing: the ring disappears with no message on the phone [B c03-10-after-guest-cancel-while-ring-en; the text record has no cancel message]. The only signal is the operating-system notification from `public/pager-sw.js` ("guest cancelled", [C]).
- C7-b · SPEED · low · "Got it" only opens the card; Confirm is a second tap [B c03-02 → c03-03].
- C7-c · LAYOUT · low · On the Arabic ring the name, table and items sit at the top of a card about 660 px tall [B c06-07].

### C8 · Ring list, N new orders
**For:** when several orders are waiting at once.
**Everything on it [B c04-01-ring-twelve-en]:** heading "12 new orders"; a scroll list of red cards (number badge, table tag, name, time, items); bottom button "Show them one by one". Only one main action.
**States:** 12 orders [B c04-01; list scrollHeight 1448 px in a 663 px box]; before answering the list is the first screen.
**Findings:**
- C8-a · SPEED · medium · Answering a set of N orders starts from this list through one button, "Show them one by one" [B c04-01]; the list itself has no per-order action.
- C8-b · MISSING · medium · The newest order is the last item at the bottom of the list (order 12, Leo) and it sits below the fold. The list is oldest first [B c04-01/c04-02 record: last visible item at the bottom].

### C9 · Queue sheet "N waiting" and hidden pill
**For:** work through orders one at a time.
**Everything on it [B c04-03-queue-one-by-one-en]:** bottom sheet at y 577–836 (259 px tall); heading "12 waiting"; buttons "See all", "Bigger", "Hide"; current order (table, name, "1 of 12 · 13:04"), items, "Open" button.
**States:** one by one [B c04-03]; See all [B c04-04; list scrollHeight 1908 px in 435 px box; 12 "Open" buttons]; bigger [B c04-05]; hidden [B c04-06: pill "12 waiting" bottom left].
**By itself:** the sheet stays until "Hide" [B].
**Findings:**
- C9-a · CROWDED · medium · The sheet is about 259 px tall. It covers the stamp controls and the "Orders now" card [B c04-03]. Its size is the only control over the list between "Bigger" and "Hide".
- C9-b · MISSING · medium · In "See all" the newest order is last (Leo, the 12th); the 12 orders are oldest first and need about 4.4 screens of scrolling inside the box [B c04-04 record].
- C9-c · COMPETING · low · The sheet's "Open" and the card's "Open" are the same word [B c04-03].

### C10 · Order card
**For:** confirm, ignore or open one order.
**Everything on it [B c03-04, c06-06, c03-08-card-delivery-en]:** table and name; "Received at HH:MM"; items with quantity and options; "Confirm order" (dark, primary); "Ignore (fake order)"; "Close"; delivery phone and address when delivery [B c03-08]. After confirm: "Cancel order" link appears only on the confirmed card [B c03-05].
**States:** new [B c03-02/c03-03]; confirmed [B c03-04]; ready [B c03-05]; already confirmed by another phone: "Already confirmed by Counter Sara." shown with Ready and Cancel still visible [B c03-11-answered-by-other-phone-en]; guest got it [B c03-06]; ignored → card closes [B c03-09]; late [B c03-13].
**Measured:** Confirm at y 185–229 in the 844 px viewport; the card is at the top of the page; scroll offset 91 px (the page scrolls to bring the card up) [B c04b record].
**Findings:**
- C10-a · DUPLICATE · high · Opening an order from the "Being made" list while the card is showing gives two copies of the same order: the card and the list row, both with "Ready, tell the guest" [B c03-07-card-from-list-en].
- C10-b · MISSING · medium · "Confirm order" acts at once with no undo and no confirmation; "Ignore (fake order)" also acts at once [B c03-04; code `pager-order.tsx`]. Confirm after a mistake has no path here except "Cancel order" on the confirmed card (C11-a).
- C10-c · SPEED · medium · Answering one order needs two taps: "Open" (from the queue or the list) and "Confirm order". Answering twelve took 25 taps: 1 "Show them one by one" + 12 × (Open + Confirm) [B c04b-answer-twelve, totalTaps 25]. No scrolling was needed to answer any of them.
- C10-d · MISLEADING · low · After confirm the card closes and the order moves to "Being made"; the card gives no sign it moved [B c03-04].

### C11 · Ready step, and the cancel question
**For:** tell the guest the order is ready; cancel a confirmed order.
**Everything on it:** "Ready, tell the guest"; after ready: "Ready, but the guest's page is closed, so no alert reached them…" when the guest's page is closed [code `order-made.tsx:46`, B c03-05]; "Send 'your order is ready' on WhatsApp" when a phone exists [C]; "Cancel order" → "Cancel this confirmed order?" with "Yes, cancel order" and "Keep order" [B c03-08-cancel-question-en].
**Results:** "Order cancelled and its stamp taken back." / "The stamp stays, because the guest's card changed after it…" [code `order-made.tsx:108`]. The cancel was not run in this audit [Not seen].
**By itself:** "Cancel order" is only offered within 24 hours (code `pager-order.tsx`) [C].
**Findings:**
- C11-a · MISSING · high · After Ready, the row in "Being made" shows "Close" instead of "Open" [B c03-05/c03-06; `made-orders.tsx:67`], and Cancel is not reachable from the list. The "Close" action drops the row, and the order has not been collected [B c03-06 record]. Whether "Close" is also "Received" is unsure.
- C11-b · MISLEADING · medium · "Ready, but the guest's page is closed, so no alert reached them" is the text when the guest's page is closed [code `order-made.tsx:46`]. The cashier's screen does not show the guest's page state in any other place [B].

### C12 · "Not confirmed (n)" sheet and pill
**For:** orders that were never confirmed.
**Everything on it:** pill "Not confirmed (n)" bottom left [B c06-06]; sheet with rows, each with Confirm, Ignore, Open; swipe right = confirm and swipe left = ignore in English [C `counter-ring/` EarlierRow; the rows were not run].
**States:** pill only [B]; sheet [C].
**Findings:**
- C12-a · LAYOUT · medium · The pill overlaps "Find card" [B c06-06] (see C3-c).
- C12-b · COMPETING · low · Swipe is a second way to confirm or ignore, with the same button words [C].
- C12-c · MISSING · low · Swipe actions are not shown on the row, so a cashier who does not know the gesture sees only the buttons [C].

### C13 · "Being made" list
**For:** orders confirmed and not yet collected.
**Everything on it [B c03-04]:** heading "Being made (n)" (or "Ready, not collected (n)" or "Received (n)"); per row: table, name, items, status text, button "Open" → "Close" after ready; "Ready, tell the guest"; folded state stored in localStorage `nextap.owner.madeOrdersFolded` [C].
**Findings:**
- C13-a · see C11-a (Close drops the row).
- C13-b · MISSING · medium · The order of rows in this list is not measured; unsure what order it shows.
- C13-c · Folded and Arabic: not seen.

### C14 · Scan a guest's order
**For:** take an order from the guest's phone code.
**Everything on it [B c05-16-scan-order-camera-refused-en]:** "Point the camera at the code on the guest's phone."; red error line; "Cancel". There is no typed-code field.
**States:** camera refused [B: "The camera could not open. Allow the camera for this site, or take the order from the guest's screen."]; preview with priced lines, "Send to the kitchen" / "Send anyway" [C]; too old, ahead, >40 lines, prices changed, unknown code [C].
**Findings:**
- C14-a · MISSING · high · When the camera is refused there is no way to type the guest's code; the only other route is "take the order from the guest's screen" [B c05-16; `order-code-scan.tsx:146`]. Whether a guest's code can be typed is unsure.

### C15 · Scan free-item code
**For:** a guest's free item is redeemed by code.
**Everything on it [B c05-17]:** "Point the camera at the code on the guest's phone."; refusal text "…or find the card by phone number."; "Cancel".
**States:** refused [B]; wrong or used code, too old: [C].
**Findings:**
- C15-a · MISSING · medium · When the camera is refused the only other route named is the phone-number card search [B c05-17; `free-code-scan.tsx:29`]. A used or wrong code shows no result that was run [Not seen].

### C16 · Stop orders sheet
**For:** stop one type or all orders for a while.
**Everything on it [B c05-18-stop-sheet-en]:** heading; radio types (On-site, Delivery, Pickup) when more than one type; durations "30 minutes", "Rest of today", "Until I turn it on"; button "Choose what to stop" / "Stop on-site orders" [B].
**States:** sheet [B c05-18; mid-animation capture, text ghosted]; chosen 30 minutes [B c05-19 picture]; stopped [B c05-20 "Stopped until 3:56 PM"]; turned on [B c05-21 "On-site: turned on."].
**Findings:**
- C16-a · SHADED · low · c05-18 was captured while the sheet was fading in: overlapping ghost text. Retake before using it.
- C16-b · FEEDBACK · low · After stop the card shows "Stopped until 3:56 PM" in clock time only [B c05-20]; the duration choice is not repeated.
- C16-c · unsure · "Rest of today" and "Until I turn it on" not run [Not seen].

### C17 · Stamp by number: add, too soon, undo, find card
**For:** give a loyalty stamp, undo the last one, or find a card.
**Everything on it [B c05-02, c05-03, c05-04]:** field "Guest's phone number"; "Add stamp"; "Find card"; "Scan free-item code"; after a stamp: "Next stamp from HH:MM", "Undo last stamp", "Add name", "Send on WhatsApp <number>" with the message preview, "Next guest".
**States:** added ["Stamp added."]; too soon ["Already stamped. Next stamp from 13:26."] [B c05-03]; undone ["Last stamp undone."] [B c05-04]; new guest [B c05-05]; minimum order checkbox [B c05-11/12].
**Measured:** with a cap of 3, the 5th attempt of the day was refused with "You reached today's limit of 3 stamps." Three stamps stood at that time (phone 2, phone 3, phone 4); the stamp that was undone did not keep a slot [B c05 record "daily-cap-run"].
**Findings:**
- C17-a · MISLEADING · medium · A guest who has stamps but no name is shown under the heading "New guest" [B free-item test snapshot: heading "New guest", "0 of 2 stamps · 1 Free coffee ready"; code `cashier-app.tsx:373`: `card?.firstName ?? "New guest"`]. The same label is used for a new guest and for a known guest without a name.
- C17-b · MISLEADING · medium · Offline stamp shows "No connection, or your sign-in expired. Try again." [B c05-22; `cashier-app.tsx:60`]. Both causes share one sentence, and the cashier cannot tell which one applies.
- C17-c · FEEDBACK · low · "Add stamp" is disabled until 7 digits; the field has no hint text beyond the placeholder "01x xxxx xxxx" [B c05-01].
- C17-d · PURPOSE · unsure · "Undo last stamp" window: the test ran with a 2-minute window. The "too late" result was not run [Not seen].
- C17-e · MISSING · low · Share card (WhatsApp message preview) is visible on the card [B c05-02 record]. The message text was not checked against the owner's copy.

### C18 · New guest and "Give" a free item
**For:** start a card; give a free item when earned.
**Everything on it [B c05-05, c05-08, c05-09, c05-10]:** heading "New guest" [B]; "Add first stamp"; "Add name"; "0 of 2 stamps · 1 Free coffee ready"; "Give Free coffee" (named by item); "Give 1 Free coffee to this guest?" with "Give it" [B c05-09].
**States:** new guest [B c05-05]; ready [B c05-08]; confirm [B c05-09]; given ["Free coffee given."] [B c05-10]. After giving, the "Give" button is no longer shown [B c05-10 record: give-again-visible false].
**Findings:**
- C18-a · MISLEADING · medium · Same as C17-a: the heading of a guest who already holds a card reads "New guest" [B c05-08].
- C18-b · MISSING · low · After the card is given the screen does not say how many free items are left, only that none is visible [B c05-10]. Unsure whether the count is elsewhere.

### C19 · Loyalty switched off
**For:** the cashier sees that stamps are off.
**Everything on it [B c05-13-loyalty-off-en]:** status "Loyalty stamps are off. The owner can turn them on."; stamp controls still shown; "Add stamp" attempt → alert "Loyalty stamps are off. The owner can turn them on." [B c05-14 record].
**Findings:**
- C19-a · MISSING · low · The cashier is told the owner can turn stamps on. The cashier has no way to see whether the owner will be reached [B c05-13].

### C20 · Plan without loyalty (tier 3)
**For:** a plan that has no loyalty.
**Everything on it [B c05-15-tier3-no-loyalty-en record]:** "Turn on ring", "العربية", alerts bar, "Scan a guest's order", "Stop orders", sign out, help, leave. No stamp section.
**Findings:** none recorded beyond the design; the stamp section disappears completely [B]. Whether the cashier is told why is unsure.

### C21 · Minimum order checkbox
**For:** a stamp only when the bill is at least the minimum.
**Everything on it [B c05-11/c05-12]:** checkbox "The bill is 50 or more"; "Add stamp" disabled until a number is typed.
**States:** unticked [B c05-11]; ticked [B c05-12]. The refused case (bill below minimum) was not run [Not seen].
**Findings:**
- C21-a · WORDS · low · "The bill is 50 or more" shows the value without the currency [B c05-12]; the currency is not on the label.

### C22 · Leave cashier mode
**For:** a manager takes the phone out of cashier mode.
**Everything on it [B c02-04]:** manager picker (single manager auto-picked: "Manager PIN for Manager Omar"); PIN pad; wrong PIN "Wrong PIN." [B c02-05]; after the right PIN the owner app opens at `/owner/` ("Choose business / Choose page / Open workspace") [B c02-06].
**Findings:**
- C22-a · MISSING · low · No cashier-side way to leave is shown without a manager PIN; this is by design. Whether a cashier who forgets the manager PIN has a path is unsure (the help topic "forgot manager pin" exists, `help/topics/docs-cashiers.ts:54`).

### C23 · Help (cashier)
**For:** learn the cashier steps on the phone.
**Everything on it [B c02-07]:** 16 rows: "Cashier mode and your PIN", "A new order arrives", "Ignore a fake order", "Tell the guest the order is ready", "Cancel a confirmed order", "Stop orders for a while", "Give a loyalty stamp", "Stamp by the guest's number", "Scan a guest's free-item code", "Undo a stamp", "Stamp a new guest", "Change a guest's name", "Keep the ring on, on the cashier phone", "Sign out on the cashier phone", "Put the app on the Home Screen", "Allow notifications on a phone". Search field.
**States:** list [B c02-07]; search "ring" → 3 rows [B c02-08]; search with no match [B c02-09]; topic "Step 1 of 2", "Next step", "Show me in the app", back arrow [B c02-10].
**Findings:**
- C23-a · COMPETING · low · The lesson step "Tap Turn on ring" is on a screen that also has "Turn on" (C3-a).
- C23-b · MISSING · low · The Help text says "Find it under Being made and tap Open" (`help/topics/docs-counter.ts:30`). The "Being made" list has no way to cancel after Ready (C11-a), and the help does not say so [C].

### C24 · Staff setup page `/owner/staff`
**For:** make a phone a staff phone (cashier mode).
**Everything on it [B c06-00, c06-01, c06-02]:** chooser "Which business is this staff phone for?" with one button per business (the local data showed many businesses); after pick: "Make this phone a staff phone for <business>? It will show orders and ring for them, and give loyalty stamps on tier 4. You can remove it later in Loyalty." with "Make it a staff phone" and "Back".
**States:** chooser [B]; confirm [B]; no manager [B c06-02: "Sign in as the owner on this phone first, then open this link again." + "Sign in"]; with a manager [B c06-03: `nextap-counter-mode` set to "1", URL `/owner/`].
**Findings:**
- C24-a · MISLEADING · high · With no manager the page says "Sign in as the owner on this phone first" [B c06-02], although the owner is already signed in on that phone (the business list loaded). Code: `staff-setup.tsx:13–15` sends every failure except `feature_not_entitled` to the same "signIn" message; the 409 `manager_pin_required` from `domain/counter.ts` lands there [code]. A discovery failure (no page) uses the same text [code].
- C24-b · MISSING · low · The confirm text says "give loyalty stamps on tier 4"; the page does not say what happens to a plan below tier 3 [unsure; tier 2 page not captured; c06-04 was removed from the spec].
- C24-c · CROWDED · low · The chooser lists every business the person can reach; with many, the list is long [B c06-00].

### C25 · Offline stamp
**For:** what the cashier sees when the connection is gone.
**Everything on it [B c05-22]:** alert "No connection, or your sign-in expired. Try again."; the form stays filled; "Add stamp" enabled.
**States:** offline [B]; back online and the stamp is added ["Stamp added."] [B c05-23 record].
**Findings:** C17-b (two causes share one sentence). Orders arriving while offline: [Not seen].

### C26 · Order arriving while Help is open, and the ring in Arabic
**For:** an order during Help; Arabic ring.
**Everything on it [B c06-05 record]:** the ring covers the Help page: "New order", "Table 2 · Rami", "1× Flat white", "Got it".
**After "Got it" [B c06-06]:** the card is shown on the stamp screen, and the address bar reads `/owner/businesses/.../pager-devices#order=…` [B record `after-got-it-from-help`]. Unsure what a reload shows.
**Arabic [B c06-07]:** "طلب جديد", "طاولة 3", "تم", "تشغيل".
**Findings:**
- C26-a · MISLEADING · low · After "Got it" from the Help page the address bar changes to the owner's pager-devices route while the cashier card is shown [B record; unsure what a reload shows].
- C26-b · BUG · low · Not confirmed: the Help page is left and the card opens on the stamp screen. The Help topic the cashier was reading is not kept [B c06-06].

---

## Findings, ordered by severity

| ID | Label | Severity | Where | Evidence |
|---|---|---|---|---|
| C10-a | DUPLICATE | high | order card + "Being made" row | B c03-07 |
| C7-a | MISSING (and MISLEADING) | high | ring on guest cancel | B c03-10 |
| C11-a | MISSING | high | "Close" after Ready; no cancel from list; drops row | B c03-05/06; `made-orders.tsx:67` |
| C5-a | MISSING | high | alerts blocked, no way to allow | B c02-11/12; `cashier-app.tsx:167` |
| C5-b | MISSING | high | alerts off while app closed | C |
| C14-a | MISSING | high | camera refused, no typed code | B c05-16; `order-code-scan.tsx:146` |
| C24-a | MISLEADING | high | staff setup, no manager: "Sign in as the owner" | B c06-02; `staff-setup.tsx:13–15` |
| C3-a | COMPETING | medium | two "Turn on" controls, and help says "Turn on ring" | B c02-01; `docs-cashiers.ts:86` |
| C3-c / C12-a | LAYOUT | medium | "Not confirmed" pill over "Find card" | B c06-06 |
| C17-a / C18-a | MISLEADING | medium | guest with stamps shown as "New guest" | B c05-08 snapshot; `cashier-app.tsx:373` |
| C17-b | MISLEADING | medium | offline and expired sign-in share one message | B c05-22; `cashier-app.tsx:60` |
| C10-b | MISSING | medium | Confirm and Ignore act at once, no undo | B c03-04; C |
| C10-c | SPEED | medium | 2 taps per order; 25 for 12 | B c04b |
| C8-b / C9-b | MISSING | medium | newest order last, below the fold | B c04-01, c04-04 |
| C9-a | CROWDED | medium | queue sheet 259 px over stamp controls | B c04-03 |
| C15-a | MISSING | medium | free-item camera refused, only phone search | B c05-17 |
| C2-a | BUG | low | PIN digits lost while the server answers | `pin-pad.tsx:11`; spec hang |
| C26-a | MISLEADING | low | URL changes to owner route after Got it from Help | B record |

---

## Walk-through: what answering takes (measured)

- **One order from the ring:** "Got it" (1 tap, opens the card) + "Confirm order" (1 tap) = **2 taps**. No scrolling: Confirm sits at y 185–229 on the 844 px screen, after a 91 px page scroll.
- **One order from the queue:** "Open" + "Confirm order" = **2 taps**.
- **Twelve orders:** "Show them one by one" (1) + 12 × (Open + Confirm) = **25 taps** [B c04b measured]. Scrolling to answer: **0**, because the card and its Confirm stay in the same place each time. The page after all twelve: 2.93 screens (2471 px).
- **Reading the whole list:** the ring list is 1448 px inside 663 px (about 2.2 screens of list); "See all" is 1908 px inside 435 px (about 4.4 screens of list).
- **Where the newest order appears:** at the **bottom** of the ring list and of "See all" (order 12 of 12, oldest first). In one-by-one the newest is the last to come up. The order of rows in "Being made" was not measured: **unsure**.

---

## Missing screens

Each moment is one the person actually meets. For each: who, when, what happens today (checked in code or browser), how often. "Search" means the whole owner app was searched for the moment.

1. **New cashier's first day.** Who: new cashier. When: first shift. Today: the owner adds the cashier in Loyalty stamps and gives a PIN; the sign-in list shows the name [B C1]; after the first sign-in the alerts bar asks to turn on alerts [B C5], but no step on the phone walks the cashier through the first order, the ring tap, or the PIN rules; the Help has "Cashier mode and your PIN" [B C23]. How often: each hire. **Need only:** a first-order walkthrough does not exist on this phone.
2. **Shift change between two cashiers on one phone.** Who: outgoing and incoming cashier. When: every shift on a shared phone. Today: "Sign out" returns to the list [B C3 → C1]. Unsure whether unanswered orders and "Not confirmed" rows stay visible to the next cashier. How often: daily on shared phones. **Need only:** the handover of open orders is not shown anywhere on the phone (unsure).
3. **Phone battery runs out or the phone sleeps during a shift.** Who: cashier. When: busy shift. Today: a wake lock is requested [C `wake-lock.ts`]; what happens when the battery dies is unsure; the Help says the ring needs a tap after the app is reopened [B C6 copy]. How often: unsure. **Need only:** no on-phone signal that the ring has stopped was found.
4. **Lost or stolen phone.** Who: owner or manager. When: any time. Today: the owner turns the device off on the owner's Pager devices screen (`screens/pager-devices.tsx`, Remove device) and Help topic "turn off counter phone … lost phone" exists (`help/topics/docs-cashiers.ts:54`) [C]. The cashier phone itself has no "lost" action. How often: rare. **Need only:** the cashier who notices a lost phone has no action on the phone; the owner must act elsewhere.
5. **Alerts silently off.** Who: cashier. When: any shift after the OS or browser blocks alerts or the app is closed. Today: the bar shows "Order alerts are off" only while the app is open and after a sign-in [B C5]; no warning appears when the app is closed [C]. How often: unsure. **Need only:** no way to see that alerts stopped while the app was closed was found.
6. **A wrong confirm.** Who: cashier. When: busy hour. Today: Confirm acts at once, with no undo (C10-b). The fix path is "Cancel order" on the confirmed card, only within 24 hours [C], and not reachable from "Being made" after Ready (C11-a). How often: unsure. **Need only:** a confirmed order that was confirmed by mistake has no reachable undo after it is ready.
7. **An item ran out.** Who: cashier and kitchen. When: mid-shift. Today: no sold-out control was found on the cashier screens [B C3 actions list]; whether the owner catalog has one was not checked (unsure). How often: unsure. **Need only:** the cashier has no way on this phone to say an item is out.
8. **An angry guest asks where the order is.** Who: cashier. When: busy hour. Today: the cashier sees the order in "Being made" with its status text [B C13]; the guest's page status and the time since ready are not shown on the phone [B C11-b]; the cashier must find the row by table or name. How often: unsure, likely each busy hour. **Need only:** the cashier cannot see what the guest sees about the order.
9. **Camera refused at a scan.** Who: cashier. When: any scan. Today: the scanner offers "Cancel" only, plus a text pointing to the guest's screen or the phone search [B C14, C15]. How often: unsure. **Need only:** no typed-code route for an order or a free item.
10. **Phone not set up, or the link is used up.** Who: owner setting up a cashier phone. Today: the page says to sign in as the owner first, even when signed in [B C24-a]. How often: each new phone. **Need only:** a manager-missing case has no accurate message.
11. **Offline during a rush.** Who: cashier. Today: a stamp fails with a joined "no connection or expired sign-in" message [B C17-b]; orders arriving while offline were not tested [Not seen]. How often: unsure. **Need only:** the offline state for orders is not known.

---

## Not seen

- Order-code scan preview and its errors (too old, ahead, >40 lines, prices changed, flagged, unknown code, staff unavailable): code only.
- Cancel of a confirmed order (the confirm step after "Cancel order" was not run; the stamp-taken-back text is code only).
- Made-orders folded state, Arabic made-orders list, row order in "Being made".
- Confirm of a "Not confirmed" row, swipe gestures.
- Stop durations "Rest of today" and "Until I turn it on"; stop of Delivery or Pickup alone; "Stop all orders".
- Stamp: "Undo" after the time limit ("too late"); the minimum-order rejection; share card WhatsApp preview checked against copy; free item with a wrong or used code (no typed-code route exists, see C15).
- Daily cap reset at midnight; cooldown ends.
- Link used up / phone not set up beyond the staff page.
- iPhone not installed (alerts), blocked-with-instructions text, the OS-level notification of a guest cancel.
- Guest cancel after confirm (only while ringing was run).
- Group orders, late minutes setting changes, order during the sign-in list.
- Screens at 320 px width; the 1280×800 desktop view of the cashier screen.
- Tier 2 setup copy (the spec for it was removed when the page's flow changed).

---

## Pictures: missing, shaded, or misleading

**Missing (no picture in the folder for these states):**
- Order-code scan preview; scan errors.
- Cancel-confirm result ("Order cancelled and its stamp taken back.").
- Made-orders folded state; Arabic made-orders list.
- "Not confirmed" sheet with rows (only the pill is pictured).
- Minimum-order rejection; undo "too late"; share card message.
- Stop durations "Rest of today" and "Until I turn it on".
- 320 px width and 1280×800 views.
- Alerts blocked, with the instruction text (only the blocked text is pictured).
- Offline order arrival; orders arriving while the phone is offline.

**Shaded or misleading:**
- `c05-18-stop-sheet-en.png`: captured mid-fade; the sheet's labels are ghosted behind the card. Retake.
- `c06-06-card-after-help-en.png`: the "Not confirmed (1)" pill covers the left of "Find card". This is a real layout finding (C3-c), but it may read as a picture defect; keep and label.
- `c03-07-card-from-list-en.png`: shows the duplicate (C10-a), not a fault in the picture.
- `c06-07-ring-ar.png`: the Arabic card is mostly empty red space under one line, which is what the screen shows; no defect in the picture.
- Screens for "New guest" (`c05-05-new-guest-en.png`, `c05-08`): show a known guest under "New guest" (C17-a); the picture is correct, the label is misleading.

---

## Summary of checks

- Browser runs: 6 spec files (c01–c06), all passing except where noted in Not seen. Tests written to find screens, not to pass; the failing lines were fixed in the spec, not the app.
- No app code was changed. No git state change. No servers started or stopped.

---

## Follow-up (coordinator items 1–11): what was run and what it shows

Runs: `c07-blank-cancel`, `c07b-stale-card`, `c08-notconfirmed-made`, `c08b-handled-reload`, `c09-interrupts-guest`, `c10-scan-stop-offline`, `c10b-stop-offline-check`, `c11-shift-sizes-ar` (all in `audit/cashier/`). Every number below is a measured value from `shots/results.jsonl` unless marked "code" or "unsure".

### Item 1 · The blank "6 waiting" sheet
- Not an empty sheet. While the sixth order's card is open, the queue sheet is not in the page at all. A 25 ms sampler from just before the sixth Confirm: 102 samples; 82 had no sheet; the sheet is back at 2.08 s after Confirm, with its six rows (height 219 px).
- Blank duration: **2.08 s** (from the sixth Confirm). Pictures: `shots/cashier/c07-blank-frame-1-en.png` … `-5-en.png` (taken 0 to ~1.2 s after Confirm).
- Unsure why the card takes about 2 s to close (it may wait for the server's answer; not checked on a slow network).

### Item 2 · Cancel a confirmed order
- **No stamp (no phone on the order):** Confirm closes the card; the row is in "Being made". Open from the row → card shows "Cancel order" → "Cancel this confirmed order?" → "Yes, cancel order" → status "Order cancelled." The card stays with "Close".
- **With a stamp:** an order with a phone is stamped at Confirm ("Stamped: 1 of 5", "Undo stamp", "The order is confirmed."). Cancel → "Order cancelled and its stamp taken back."
- **After Ready:** the list row becomes "Close" and does not open the card again. The card that is still open shows "Ready, not collected yet." and "Cancel order", and cancel works there → "Order cancelled." (A second Confirm tap in the same test said "Already confirmed by Counter Sara.")
- Pictures: `c07-a-*`, `c07-b-*`, `c07-c-after-ready-en.png`, `c07b-05-cancel-after-ready-en.png`.

### Item 3 · "Not confirmed" (one row, six rows, confirming from the sheet, what Got it leaves)
- **One order:** "Got it" → pill "Not confirmed (1)" (bottom left). The sheet heading "Not confirmed yet", a hint "Swipe right to confirm, left to ignore.", rows with "Confirm", "Ignore", "Open". Confirm on the row moves the order to "Being made" with no message.
- **Six orders:** "Show them one by one", then Open + Close for each (Close is the card's button; it sends the order to Not confirmed). Pill "Not confirmed (6)". The sheet lists six rows with the same three buttons.
- **Confirm from the sheet:** works; no status line.
- **Swipe-left on a row:** run, but the pill and sheet were covered when it was read; the result is not measured.
- **What Got it leaves behind:** the order stays in "Not confirmed" (pill) until someone answers it. Tested with the page clock: after 16 minutes, reload, the three orders were still in "Not confirmed (3)" (run c08b, both with and without the jump). 12-hour expiry: not measured validly (the first run's reload was blocked by the tap gate, see corrections).

### Item 4 · "Being made" with 12 confirmed
- **Row order:** oldest first (Table 1 Ana at the top … Table 4 Leo at the bottom). The newest is last.
- **Items visible without opening:** no. Each row shows table, name, time left, "Open" and "Ready, tell the guest". Items appear only on the card.
- **Folded state:** the heading "Being made (12)" is a toggle (it sets the list's open state); folded was measured (picture `c08-11-being-made-folded-en.png`).
- **Swipe on Being made rows:** not run.
- **Late ones:** at 15 minutes the rows say "15 min left"; after 20 minutes they say "**Due now**". No "Late" badge on the rows (count 0). The "Late" badge is on the ring card (c03-12).
- **Two ready:** the two orders stay in the same list, moved to the bottom under the same heading, with "Ready, but the guest's page is closed…" (or "Ready, not collected yet.") and "Close". The heading still reads "Being made (10)" (picture `c08-13-late-20-min-en.png`). A separate "Ready, not collected" heading does not appear in this case.
- **"Table 7 asks where the order is":** Table 7's row is at y 884, below the 844 px screen, so it needs one scroll. The row's "15 min left" is then readable with **0 taps**. "Open" is **1 tap** → the card. The card shows "Confirm order" and "Ignore (fake order)" beside "Ready, tell the guest" and "Cancel order" (stale, see corrections). "Ready, tell the guest" is **2 taps** in total.
- **Arabic:** captured (`c08-14-being-made-12-ar.png`): heading, rows and the card in Arabic.

### Item 5 · A new order while the cashier is busy
| State | Covered? | What is lost |
|---|---|---|
| Typing a phone number | Yes: the ring shows over the form | Nothing: the typed digits "0105551" were still there after Got it |
| A card is open | Yes: the ring shows over the card; Got it opens the new order's card | **The open card is replaced with no message, and its order (Open-card) moves to "Not confirmed (2)" unanswered** |
| Scanning (camera screen open) | Yes: the ring shows over the scanner; the scanner stays in the page | Unsure what the cashier sees after Got it (the card and scanner both in the page) |
| Stop sheet open | The ring shows (text "New order … Got it") but is **not** announced as an alert dialog while the sheet is open (count 0); after Got it the sheet stays open | Nothing lost; the ring's role is unsure |
| Sign-in list (signed out) | Yes: ring over the list; Got it returns to the list | Nothing: after sign-in "Not confirmed (1)" is still there |

### Item 6 · Guest cancels after confirm; group; flagged and repeat; priced
- **Guest cancels after confirm** (real guest route, same device): `POST /api/pager/:slug/cancel` → **409 `{"state":"confirmed"}`**. The cashier phone shows nothing; the order stays in "Being made" with no message. (Cancel while ringing: C7-a, unchanged.)
- **Group order** (host plus two guests' numbers, page set to "members"): push `g = 1`. The card says "Group order: 1 other guest added a number.", shows a stepper "0 more cards" (− / +), and the WhatsApp prompt for the loyalty card. Why only one of the two numbers counts: unsure.
- **Repeat:** the second identical order from the same table within 10 minutes: push `r = 1`. The card says "Possible repeat: the same items came from this table in the last 10 minutes. Check before making it."
- **Flagged:** after the phone's order was ignored ("Ignore (fake order)"), a new device's order: push `f = 1`. The card says "Check before you make it: staff ignored an order from **this phone**, or it kept hitting the order limit, today." The rule in code (`pager-order-guard.ts`) is by the address, not by the phone, so "this phone" may mislead (MISLEADING, low; how often a cashier notices: unsure).
- **Priced (constructed push, not a real checkout):** the card shows "2× Espresso EGP 60.00", delivery address and building, "Offers: Discount 10% −EGP 12.00 · Free delivery −EGP 15.00", Subtotal EGP 120.00, Tax EGP 12.00, Delivery fee EGP 15.00, Total **EGP 147.00**. (An earlier note that offers had no amounts was my input: I sent negative amounts, which the worker never sends.)
- **Guest device limit (guest side):** a second order from the same guest device within about 2 minutes → 429 `order_limit`, reason `device`, "You can send another in {n} min."

### Item 7 · Scan preview and its errors
The scanner's camera path could not be driven: the fake detector did not feed the screen, so the screen stayed on "Point the camera…". The answers below come from the same scan route the screen calls (`/counter/orders/scan`), sent from the cashier's own session. Wording is from `order-code-scan.tsx` (code).
- Good code (Flat white ×2, Croissant ×1): **200**. The Croissant line has `problem: not_on_menu` (this café has no Croissant), totals returned (subtotal 13 000 minor).
- Too old (3 hours): **422 `order_code_too_old`** → "old" wording.
- Ahead (30 minutes in the future): **422 `order_code_ahead`**.
- Unknown item ("Dragonfruit tea"): **200**, line `not_on_menu`, totals zero.
- Table 99: **422 `table_out_of_range`**, `tableCount: 8` → "That table number is not on this page."
- 41 lines: **422 `too_many_items`**, max 40.
- Prices changed (`expectTotalMinor` on an unpriced order): 200. The price check only applies to priced orders (not reached in this audit).
- Send (good code with the `not_on_menu` line): **409 `order_flagged`** → the button becomes "Send anyway" (`confirmFlagged`), per code.
- Preview picture: not captured (scanner not driven).

### Item 8 · Stop, and Offline
- **Sheet:** "What stops?" (All orders, On-site, Delivery, Pickup — radios) and "Until when?" (30 minutes, Rest of today, Until I turn it on). The button reads "Choose what to stop" until a choice is made, then "Stop on-site orders", "Stop delivery", "Stop pickup", "Stop all orders" (`order-stops/texts.ts`).
- **Results:** On-site, 30 min → "Stopped until 3:56 PM". Delivery, Rest of today → "Stopped until 4:00 AM". Pickup, Until I turn it on → "Stopped until you turn it on". All orders, 30 min → all three "Stopped until 4:44 PM" and "All orders: stopped." Each "Turn on" → "…: turned on."
- **Ring while stopped:** a guest table order → **429 `order_limit`, reason `stopped`**, "Table orders are paused until 4:44 PM". A guest **delivery** order while "All orders" was stopped → **202 accepted**, and the cashier phone rang ("New order · Delivery · 1× Espresso · Delivery address: Street 6 · Got it") while the card said "Delivery: stopped" (checked twice). **BUG candidate (high):** a stopped delivery is accepted and rings. Not checked: what the guest page shows.
- **Offline (the phone's counter requests aborted):** the ring still shows (local). Got it → the card shows "Try again" in place of "Confirm order". A tap on the failed Confirm → "No connection, or your sign-in expired. Try again." The server's answer to a plain Confirm afterwards was **204** (not confirmed): the offline attempt never reached it. Back online: nothing changes until the cashier taps again. (A first attempt with `context.setOffline` was invalid: the harness answers those requests from Node, so the Confirm reached the server.)

### Item 9 · Shift change
- Before sign-out: "Not confirmed (3)" and "Being made (3)".
- Sign out → the list shows "Counter Nour", "Counter Sara", "Manager Omar", "Leave cashier mode".
- The next cashier (Nour) signs in: "Not confirmed (3)" and "Being made (3)" are still there, and the Not confirmed sheet lists the three orders with Confirm / Ignore / Open. **Everything is per phone, not per cashier.** Pictures: `c11-01` to `c11-04`.

### Item 10 · Arabic states and sizes
- **Arabic captured:** sign-in list and PIN (c01), home (daily-cap AR, c05-07), ring (c06-07), Being made with 12 (c08-14), card (text), Not confirmed sheet (text: "3 في الانتظار … فتح"), scanner refused (text), Help list (actions).
- **Arabic not captured:** Stop sheet (the click did not open the sheet in the record), Leave cashier panel, staff chooser.
- **320 × 568:** home (ring-12) page height 925 px; queue sheet 304 × 231 px at y 329; home with 12 being made: page height 2471 px.
- **1280 × 800:** the same single column: home and 12-being-made page height 2471 px, queue sheet **1264 × 219 px at y 573** (full width, stretched). Pictures: `c11-size-320x568-ring-12-en.png`, `-queue-en.png`, `-home-12-being-made-en.png`, and the 1280 × 800 set.

### Item 11 · Every element on the cashier home, top to bottom
Words: from the English and Arabic lists measured in the browser and the `tr(...)` strings in `cashier-app.tsx` (code). "How often" is my estimate from the screen's purpose, not a measured count.

| # | Element | EN | AR | When it shows | How often a cashier needs it (estimate, reason) |
|---|---|---|---|---|---|
| 1 | Header: café · phone label | text | same | signed in | rarely: only to tell phones apart |
| 2 | Header ring button | "Turn on ring" / "Ring on" | "تشغيل الرنين" / "الرنين يعمل" | always on the counter phone | rarely: once per open (gate after reload) |
| 3 | Language switch | "العربية" / "English" | same | always | rarely |
| 4 | Alerts bar text | "Get order alerts on this phone." | "استلم تنبيهات الطلبات على هذا الهاتف." | signed in, alerts not on | rarely (once); every visit when blocked |
| 5 | Alerts bar button | "Turn on" | "تشغيل" | as row 4 | rarely (once) |
| 6 | Alerts blocked text | "Order alerts are off on this phone." | "تنبيهات الطلبات متوقفة على هذا الهاتف." | alerts blocked | rarely, but every visit while blocked |
| 7 | Not confirmed pill | "Not confirmed (n)" | "n في الانتظار" (sheet heading) | any order waiting unanswered | every order |
| 8 | Orders now heading | "Orders now" | "الطلبات دلوقتي" | always | every order (its rows) |
| 9 | On-site / Delivery / Pickup rows | "On-site", "Delivery", "Pickup" + "Open" | "الطلب داخل المكان", "التوصيل", "الاستلام" + "مفتوح" | always | rarely: only when a type stops |
| 10 | Stop orders | "Stop orders" | "وقف الطلبات" | always | rarely (a rush, or ran out) |
| 11 | Scan a guest's order | "Scan a guest's order" | "امسح طلب عميل" | always | few times a shift (a guest's order did not send) |
| 12 | Guest's phone number | "Guest's phone number", placeholder "01x xxxx xxxx" | "رقم هاتف العميل" | always | every stamp |
| 13 | Add stamp | "Add stamp" | "أضف ختمًا" | always (disabled until 7 digits) | every stamp |
| 14 | Find card | "Find card" | "ابحث عن البطاقة" | always | few times a shift |
| 15 | Scan free-item code | "Scan free-item code" | "امسح كود الهدية" | always | few times a shift |
| 16 | How stamps work | "How stamps work" | Arabic not seen | always | rarely |
| 17 | Sign out | "Sign out" | "تسجيل الخروج" | always | once per shift |
| 18 | Help | "Help" | "مساعدة" | always | rarely |
| 19 | Leave cashier mode | "Leave cashier mode" | "الخروج من وضع الكاشير" | always | rarely (manager) |

After a guest card is found: "Next stamp from HH:MM", "Undo last stamp" / "إلغاء آخر ختم", "Add name" / "إضافة اسم", "Send on WhatsApp", "Next guest" / "العميل التالي", "Give Free coffee" / "Give it" / "سلّم", and the heading "New guest" / "عميل جديد" (which a known guest without a name also gets, C17-a).

### Corrections to the first version
- **C26-a (URL changes after "Got it" from Help) is not a defect.** The ring's link is the order's own owner-app link (`pager-devices#order=…`) by design; retract it.
- **C11-a is restated.** After Ready, the list row shows "Close" and does not reopen the order. "Cancel order" still works on the card that is open (measured, item 2). The statement "Cancel not reachable after Ready" was too broad.
- **C10-a (duplicate) is wider.** Opening a confirmed order from "Being made" shows "Confirm order" and "Ignore (fake order)" beside "Ready, tell the guest" and "Cancel order" (measured in c07b, c08 Table 7 and c09). A second Confirm only says "Already confirmed by Counter Sara." (no harm, but the card is out of date).
- **Blank sheet (item 1):** the sheet is absent (not empty) for 2.08 s, not a blank sheet.
- **Reload and the pill:** after a reload the tap gate covers the page until one tap, so a read in that moment shows no pill. That was a measurement artefact, not a loss of orders (c08b shows the pill after the tap).
- **Priced offers:** the amounts display correctly with positive values (item 6).

### Still not checked
- Scanner preview on screen (camera path not driven); the staff chooser and Leave panel in Arabic; the Stop sheet in Arabic; Being made swipe; the swipe-left result on Not confirmed rows; 12-hour expiry of handled orders; what a guest sees for a stopped delivery; group orders with both numbers counted.


## Reviewer corrections (these win over the text above)
- **"A stopped delivery is accepted and rings" is NOT a bug.** `domain/order-closed.ts`: the test helper posts without `?t=1`, so the server read it as an OLD guest page, whose delivery goes to WhatsApp anyway and is never refused. The real page sends `t=1` (`site/pager-request.js:30`) and is refused with "Your order did not reach the shop…". Also by design: a delivery or pickup order is still taken for 2 minutes after the stop (`BEGUN_BEFORE_MS`), because its receipt may already be open.
- What stands as a design need: after "Stop all orders" a delivery can still ring for 2 minutes and nothing tells the cashier why.
- Tests that need the real answer must add `?t=1&l=en` or order through the guest page.
