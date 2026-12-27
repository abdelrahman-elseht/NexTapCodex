# Page editor ("Your page"): what the owner chose (2026-12-25)

Parent: [specs index](INDEX.md). Step 6 in [TASKS.md](TASKS.md). Today's editor: [inventory/editor.md](inventory/editor.md).

Map: [State](#state-of-each-choice) · [Built](#built-step-1) · [Why](#why) · [First screen](#first-screen) · [Opening hours](#opening-hours) · [Numbers and links](#numbers-links-contact-footer-payments) · [Lists](#services-reviews-locations-and-questions) · [Card button](#the-button-on-a-service-card) · [Style and words](#page-style-and-words) · [Last rows](#ordering-about-wi-fi-and-parts) · [Today and new](#today-and-new) · [Where everything goes](#where-everything-goes) · [Build rules](#build-rules) · [Build order](#proposed-build-order) · [For the build](#for-the-build)

## State of each choice

| What | State |
|---|---|
| First screen "What do you want to change?" | Chosen. The owner answered "ok" to two drawings; read as the recommended one (the second) |
| One time for several days at once | Asked for by the owner |
| As many numbers, links and payment numbers as wanted, more icons, saved contact with notes, announcement, footer text and links, more quick buttons | Asked for by the owner |
| Quick buttons: 5 to a row; each row, the last one too, fills the full width | Chosen by the owner |
| All icons listed in groups under the add box | Asked for by the owner |
| Orange Cash: `*7115*7*number*amount#`, same window as Vodafone Cash | Chosen by the owner; **must be tried on a real Orange line before going live** |
| Arabic digits turn into English digits as they are typed | Asked for by the owner |
| Adding should be easier still | Asked for by the owner; the one box below answers it |
| First screen with "Phone and links", "Everything else", saved contact, bottom of the page, payments, the add box and the button rows, as drawn | Approved by the owner |
| Name, logo and cover: the real page picture with a list under it, made quicker, showing what is being done, with feedback | Chosen by the owner |
| How that quicker list works (below), saving by itself and Undo included | Approved by the owner |
| Photos: every photo in view with its extra photos (drawing A), several photos picked at once, saving by itself with Undo | Chosen by the owner |
| Services, reviews, locations, questions: one list under the live part of the page, a card opens in place (drawing A) | Chosen by the owner |
| The card turns to its back while its back is edited; the button is named by the owner (never "Book now button" in the editor), with its place and a ready message that can be changed | Asked for by the owner |
| How those two changes are drawn (pictures 24 and 25) | Approved by the owner |
| A switch "Use your page's number", on to begin with; off opens a box for another number | Asked for by the owner |
| Page style and words: the five-row screen, language, words in one list (drawing A), the order message changed on the message itself, time zone search | Approved by the owner |
| Ordering, fees and tax, About, Wi-Fi, move or hide parts, first drawing (pictures 32 to 35) | **Turned down** by the owner: they had to stop to work out what a screen wanted |
| Ordering and fees drawn again, one question at a time (picture 40) | **Approved** by the owner, with the two changes below |
| Order icons are the customer page's own (knife, moped, bag) | Asked for by the owner |
| Tax is 14% and can be changed, with a note about the law; the same for service | Asked for by the owner |
| The wording of the two notes (pictures 41 and 42) | Approved by the owner |
| About, on its own (pictures 43 and 44) | **Approved** by the owner: the place to change the title must be obvious, and an empty About stays on the picture |
| Wi-Fi drawn again (pictures 45 and 46) | **Approved** by the owner |
| Move or hide parts as a list (picture 47) | The owner asked for an easier way that shows the real final page |
| Move or hide parts on the real page (pictures 48 and 49) | **Approved** by the owner: it must look exactly like the real page |
| How the owner switches pages there (picture 50) | The owner asked; drawn with the guest's own bottom bar |
| Offers at checkout (pictures 51 to 53) | **Approved** by the owner, with the additions below. Drawn again the same day with the details that were not drawn, and **approved** with them; whole menu and category choices include items added later |
| "Make your own" offer, the add up question and an example on every choice (pictures 56 to 58), asked for by the owner | **Approved** by the owner |
| Picking the page style once setup is left behind, from the first screen (pictures 54 and 55) | **Approved** by the owner |
| Today's news redrawn (pictures 59 and 60) | The owner liked it, but the "today's hours" part was not clear; asked whether it clashes with other screens and is logically right |
| Today's news, clearer (pictures 61 and 62) | **Chosen** 2026-12-25, with "how long should guests see it"; built the same day |

Turned down first: the real page with Edit marks, a list of all parts, and the page above its fields. Reason: hard to use, buttons compete, nothing to focus on.

## Built: step 1

First screen, hours and publish states, on 2026-12-25; not live. Code: [live editor](../../../apps/owner/screens/live-editor/INDEX.md), [first screen](../../../apps/owner/screens/live-editor/home/INDEX.md). No customer page change and no migration.

- The other parts keep today's windows, opened from the lists behind "Phone and links", "Photos" and "Everything else". "Move, hide or edit on the page" opens today's page view.
- Publish shows on the first screen and its lists only while customers are behind (`unpublishedChanges` in the draft read: page content, menu, style, stamps program, Wi-Fi form). "See my page" has the way back, the page and the same bottom bar, so Publish shows there only after a change, and only to someone who may publish (others read "Someone who can publish has to publish it.") (built this way 2026-12-26; it had kept an Edit / Customer view switch and a Publish button at the top).
- The parts not redrawn yet save as today: the window's one button. Name, logo and cover, Photos and the four lists save by themselves with Undo.

Closing an editor window by X, its edge or Escape, or leaving with Back, asks "Leave without saving?" when typed changes are not saved (added 2026-12-25). Cancel does not ask. A reload or closing the tab also warns while a save failed, is on its way, a photo is uploading, or a name is still in its box.

Differences from the drawings, to confirm with the owner:

- Rows show the first photo or a plain icon, not a small piece of the page.
- The hours window had a "Time zone" line. Removed 2026-12-26: the zone is under Page style and words.
- Days picked together get one time. A day that already has two times keeps both unless it is picked; the window cannot add a second time.

## Why

The person is the shop owner, on a phone, changing one thing between customers. Today the style picker stays above the preview after a style is chosen (the preview is 149 px high at 390×844), many controls compete, and hours are set one day at a time.

## First screen

- Title "What do you want to change?" and big rows: Today's news, Opening hours, Photos, then **Phone and links**.
- One quiet row "Everything else". One button "See my page".
- Publish shows only after something changed.
- Every screen has one focus and one main button.

## Opening hours

- "Which days?" day chips and "All days". Then one "Opens" and one "Closes" time, and "Closed these days".
- "Your week" shows the result. "Holiday or special day" sits below.
- One button: "Save for N days".
- Built: if the picked days include a closed day, the window says so before saving opens it (task E-10).

## Numbers, links, contact, footer, payments

- **Phone and links** is one list. "+ Add" opens one box: "Type or paste a number or a link". A link is recognised and gets its icon by itself. A number is typed once, then ticked for what it is used for: calls, WhatsApp, Vodafone Cash, Orange Cash, InstaPay (more than one at once). Under the box, every icon is listed in groups, one under another, so someone who prefers to pick can scroll to it: call and message (mobile, landline, WhatsApp, Telegram, Messenger, SMS, email); social (Instagram, Facebook, TikTok, YouTube, Snapchat, X, LinkedIn, Threads, Pinterest); work (website, GitHub, Behance, Dribbble); places (location, Google reviews, menu, other link); payment (InstaPay, Vodafone Cash, Orange Cash, bank, PayPal).
- Each entry has a value, an optional name ("Delivery", "Branch 2") and three switches: buttons on your page, saved contact, bottom of your page. A new entry shows on the buttons and in the saved contact without asking; the switches are one press away.
- **Saved contact** shows what the customer's phone will save. Notes hold the opening hours, the description and the owner's own note, each optional.
- **Bottom of your page:** the big word, the owner's own text and the chosen links.
- **How customers pay:** several Vodafone Cash, Orange Cash and InstaPay entries, each with a name.
- **Announcement:** stays as "Today's news" on the first screen.
- **Quick buttons on the customer page** (chosen): one row holds up to 5. Rows fill with 5, and whatever is left in the last row shares its full width: 1 takes all of it, 2 take half each. So 6 is 5 and 1 wide, 7 is 5 and 2 halves, 9 is 5 and 4, 12 is 5, 5 and 2. This changes how today's 1 to 4 buttons look.

Where one value is needed: orders go to the first WhatsApp number (told to the owner). Proposed: the cart shows the first Vodafone Cash number.

Built on 2026-12-25, not live ([contact](../../../apps/owner/screens/live-editor/contact/INDEX.md)), with the quick button rows. It replaces today's phone, social links and payment windows. No database change: the list is new fields in the page's saved profile. To confirm with the owner:
- A page that never used the new screens shows and saves what it did before: the older fields are read as the list, and the saved contact keeps the phone only until the owner turns others on.
- A social link with its own button is not shown again under Social links.
- "Footer logo" stays as a row under Bottom of your page.
- A new wallet number that starts with 012 is ticked for Orange Cash, any other for Vodafone Cash.
- InstaPay: a link opens, a number or name is copied by a tap.
- The cart still shows the first Vodafone Cash number.

## Name, logo and cover

The owner picked "a picture and a list" over a form, and asked for it to be better and faster, to see what they are doing, and to get feedback. Approved:

- The real top of the page sits on top and changes while the owner types or picks a photo. The part being changed is marked.
- Rows: Cover photo and Logo (small pictures), Name, Location, Rating. Pressing a row, or that part of the picture, opens it in place. No second screen.
- "Done" on the keyboard saves. No Save button. The row says "Saved", a line says customers do not see it yet, with "Undo" for that last change.
- A photo row opens "Take or upload a photo" and the owner's earlier photos. The new photo shows on the picture at once, with an upload bar; then the crop step as today.
- "Publish changes" appears only after a change. Then "Your page is live" and "Open my page".
- Rating is one typed number from 1 to 5, not stars plus ten buttons. Empty hides it.
- Open or closed comes from the hours. The manual choices show only when no hours are set.
- Guest page language moves to "Page style and words".

Built on 2026-12-25, not live ([identity](../../../apps/owner/screens/live-editor/identity/INDEX.md)). No customer page change. Differences from the drawings, to confirm with the owner:

- The upload bar moves but shows no percentage: the app cannot measure how much has been sent.
- The button says "Publish", as on the first screen, not "Publish changes".
- The "Page language" row moved to [Page style and words](#page-style-and-words). When guests see two languages, an "English | العربية" switch changes which one the name, location and status rows write; no second window.
- While a box or a photo row is open there is no Publish button, so only one main button shows. A picked photo closes its row.
- The picture includes the page's top bar with the name.

## Photos

- On top: the gallery as customers see it. Under it: a "Cover photo" row, then "N of 30 photos".
- Each gallery photo is a row: the photo, the photos a customer sees after pressing it, and "+" (14 extra photos at most).
- "+ Add photos" takes several at once, with an upload bar. New: today one photo is added at a time. Each is centred by itself; "Fit the picture" changes that.
- Pressing a photo opens it in place: move, change, fit, remove, and its extra photos.
- Remove, add and move save by themselves, with "Undo" for the last one. Then "Publish changes".
- Photos of services and locations, products, the logo and the bottom logo stay with their own part.

Built on 2026-12-25, not live ([photos](../../../apps/owner/screens/live-editor/photos/INDEX.md)). It replaces today's gallery window. No customer page change. Differences from the drawings, to confirm with the owner:

- A quiet line, "Use a photo you added before", keeps the photo library that today's gallery window had.
- "Fit the picture" on a photo added on an earlier visit starts from the saved picture, so it can only zoom in.
- "Add photos" is the main button only while nothing waits to be published. After a change it sits beside the count and "Publish" is the main button.
- The button says "Publish", as on the other screens. The line beside "Undo" is grey text, not a green box.
- A photo after the first also has "Move earlier".
- While a photo is open the main button is "Done". The publish bar shows there only if a save failed or another phone changed the page.

## Services, reviews, locations and questions

One pattern for the four lists.

- The customer's part of the page sits on top and changes while the owner types.
- Under it, one row per card: its photo or mark, its name, and one line (price and text, the quote, the address, the answer). One button: "+ Add a service" (review, location, question).
- Pressing a row opens the card in place, under the picture. "+ Add" opens the same, empty. No second window.
- "Move up", "Move down" and "Remove" are inside the open card. Moving takes one press more than today's arrows; told to the owner.
- Changes save by themselves, with "Undo" for the last one, then "Publish changes". Today's required fields stay; proposed: a new card is saved once it has them.
- An empty list keeps today's note that the cards shown are examples.

| Card | When open |
|---|---|
| Service | Photo, name, price, short description. Folded: "Back of the card" (points 1 to 3) and "Button on the card" |
| Review | Stars (press one), what the customer said, name, note under the name (optional) |
| Location | Photo (**new**), name, address, map link, what a press opens: the map or another link |
| Question | Question, answer |

- **Location photo:** the page can show one, but today's editor has no way to choose it, so such a location shows the cover photo. Check the upload path before building.
- **Back title box:** today's editor has it, but the service card on the customer page never shows it (the back shows the service name). It leaves the editor; a stored value stays. Told to the owner.
- **The card turns:** opening "Back of the card" or "Button on the card" turns that card in the picture to its back, with the customer page's own flip and timing (and no motion when the phone asks for less). Closing it turns it back.

Built on 2026-12-25, not live ([lists](../../../apps/owner/screens/live-editor/lists/INDEX.md)), with the card button and the number switch below. It replaces today's four list windows. No customer page change. Differences from the drawings, to confirm with the owner:

- Both service screens are titled "Services", as drawn; the other cards are titled "Review", "Location" and "Question".
- The button says "Publish", as on the other screens. "Add" is the main button only while nothing waits to be published.
- A new card has no "Move up", "Move down" or "Remove" until it is saved. Back leaves it, and nothing is added.
- "Saved" with "Undo" shows on the card only for a save that worked. A failed or clashing save shows why, with its buttons, above "Done".
- A location with its own photo also has "Use the cover photo instead".
- The phone's own Back leaves the list, not only the open card; what was typed is saved first.
- A hidden part is still drawn, with a line saying customers do not see it.
- The number switch also shows for the page's own button (Button messages). Off with an empty box says under it that the page's number is used.
- "Keep my change" after a clash keeps what the other phone changed, and this phone wins only where both changed the same thing.

## The button on a service card

The owner: do not call it "Book now button", since the owner can change its name, where it goes and, for WhatsApp, the message.

- The folded row is "Button on the card" and shows its name and place, such as "Book now · WhatsApp". The button is always on the back of the card; there is no off switch.
- "Words on the button": up to 18 characters. Empty means the page's own words ("Book now").
- "It opens": WhatsApp, Call, SMS, Email or Link, and "Use the same as your other cards" (today's "Same as page").
- **The number:** a switch "Use your page's number", with that number shown, **on to begin with** (the owner). Off opens a box for another number. Email and link have their own box, which must be filled.
- WhatsApp, SMS and Email have a message. The box **starts filled** with the ready words, which the owner can change, with "+ Business name", "+ Service", "+ Price", "+ Branch", "+ Page link", "Use the first words again", and the message the guest will send shown under it. Today's ready messages stay, folded. Email also has a subject. Call and Link send no message.
- If the message is left as the ready words, store nothing, so the card keeps following the page's message.

Read in the code, not run: the button's words, the five places, the number or link, the message with those words and the live example all exist today (`editors/cta-fields.tsx`). New: the card turns, the box starts filled instead of showing grey text, and the name of the section.

## The number switch

The owner: by default use the number already in use; elsewhere it is a switch, on to begin with, and turning it off opens the number.

- Read as: every place that would ask for a phone or WhatsApp number again shows the switch instead. Today those are the card button and the page's own button (WhatsApp, Call, SMS). A new place that asks for one does the same.
- The page's number is today's rule: for WhatsApp the page's WhatsApp number, else its phone; for Call and SMS its phone. With several numbers, the first of that kind.
- On: the number box stays in view, with the page's number in grey, not editable, so the owner can check it (the owner). Off: the same box opens for another number. A page with no number yet: the switch is off and the box is open (proposed).
- On: store no number, so a later change to the page's number follows. Off and left empty: the same as on.
- Payments are not switched by this: there the number is typed once and ticked for each use, so money never goes to a number the owner did not tick.

## Page style and words

Who and when: the owner, mostly while setting up, later to change a word or the language. Pictures 27 to 31.

- One screen with the page on top and five rows: Page style, Language, Words on your page, WhatsApp messages, Time zone. Button: "See my page".
- **Language:** Arabic, English or both, which comes first, and the note about texts missing in the other language with a way to write them.
- **Words on your page:** one list under the live part of the page, in four tabs (Buttons, Titles, Menu, Cart). Each row shows the current word and where it is. A press opens one box, with "Use the first words again". All 29 words of today's long form stay. A word on the home page is marked in the picture; how menu and cart words are shown was not drawn.
- **Order message:** the message is shown as it arrives. A press on a line opens its box. Grey parts come from the order. All 15 parts of today's form must stay reachable: the lines a delivery example does not show (on-site and pick-up lines, service charge, tax) still need their place, not drawn.
- **Card button message:** one row, the same screen as [the card button](#the-button-on-a-service-card), for all cards.
- **Time zone:** type a city (today: one list of about 400 names, no search).
- The picked zone is the café's one clock: after the next publish the hours, offers, order times, sold-out reset, loyalty days and sales follow it. A page whose owner never picked keeps the zones it has.

**Picking the page style (approved, pictures 54 and 55).** Read in the code: the owner picks once, only staff change it after that, the setup step can be skipped, and setup does not open by itself once the page is published.

- No picker of its own in the editor. While no style is picked, the first screen's row "Choose your page style" opens setup's style screen (own name, logo and cover; colour circles; "See the full page"; search), without setup's steps bar.
- "Use this style" asks once more, with today's words, then comes back to the first screen. The row is gone. On a published page, guests see the style after the next publish.
- Afterwards the "Page style" row under Page style and words shows its name; a press shows that style, locked, with "To change it, contact NexTap". Not drawn.
- Arabic: setup's own words on that screen are Egyptian speech; the pictures use formal Arabic. The build should use formal Arabic when the screen is opened from the page.
- Not picked: sending the owner back into setup at that step.

Built on 2026-12-25, not live ([look](../../../apps/owner/screens/live-editor/look/INDEX.md)). No customer page change and no migration. Differences and choices, to confirm with the owner:

- Words and messages show in the language guests see first. With both languages, each box has a second box for the other language, and the picture stays in the first one.
- "Words on your page" leads with the app's own language when guests can read it (the tester, 2026-12-25): each row names the other language's word, the two boxes are named, and the picture follows the first box.
- The order message shows one delivery example. The seven parts it does not use are under "Lines for other orders", closed.
- The card button message has a second box for the other language instead of the translate button.
- "Everything else" has one row, "Page style and words".
- The help lessons for these parts say the new steps. Their pictures are not remade yet.

## Today's news

**Chosen 2026-12-25 (pictures 61 and 62, which replace 59 and 60; redrawn as the project's `design/page-editor/todays-news-en.png`).** Chosen: with "How long should guests see it?". Not chosen: only write and publish. "Change opening hours" opens the built Opening hours, which already has "Closed today" and "Different hours today" under "Holiday or special day"; no new screen for today. Who and when: the owner, often daily, to tell guests something. Today: a window with "Label", "When", "Message" and the question "Does this change today's hours?". Read in the code: guests see only the message, moving across the bar; the label and "When" are never shown to them.

- The real news bar on top, changing while typing; "What is new today?" and one box with a pencil.
- **"How long should guests see it?"** Until I remove it; until we close today (with the time); until a day I pick.
- **Until I remove it** is today's news on the page: saved with the page, shown to guests on "Publish".
- **The other two** are a planned announcement (already in Planned changes): starts now and is shown by "Show it to guests" without publishing the page. No server change is planned. It ends at today's closing time (the next morning for a place open past midnight; midnight when closed today or without hours), or at the end of the picked day. An earlier standing news comes back afterwards, and the sentence must say so.
- **No hours question here.** A box says what guests see today ("Open, 8:00 AM to 6:00 PM") with "Change opening hours", which opens today's part of Opening hours (closed today, different hours today: the same special date the old question wrote). Hours have one place.
- **Why:** the old question changed the same thing as Opening hours. In the first redraw it could also show a news at once while its hours change still waited for "Publish", and "gone at midnight" was wrong for a place open late.
- The box must tell the truth: with a planned open or closed change running, it says that and when it ends; with no hours, it says so.
- "Remove the news" when there is news. With none, the bar stays in the picture, empty.
- "Label" and "When" leave the screen; stored values stay.
- Not drawn: the second language's text (a closed line on a two-language page), and a timed news already running (show when it ends, with "Stop it now").

Built on 2026-12-25, not live ([news](../../../apps/owner/screens/live-editor/news/INDEX.md)). No server change, no migration, no customer page change. The list of planned changes is read once when the screen opens. Differences and choices, to confirm with the owner:

- Choosing an end keeps the words in the box and puts the page's own news back to what it was, so they never stay in the page. Leaving before "Show it to guests" asks first.
- An end needs "Planned changes" and "Publish changes"; without both the two cards are greyed and the screen says who can.
- A news with an end has one language (the one in the first box) and everyone sees it, on both pages of a two-language page. The screen says so.
- The main button says "Done" when there is nothing to publish.
- **One news at a time (2026-12-26, after testing).** The newest news replaces the one on show. A news with an end that guests see is put in the box with its "how long", so changing its words keeps the end. Publishing changed words with "Until I remove it" ends the news that had an end (from any Publish in the editor), and showing a new one with an end ends the older ones. Only the page's own news comes back afterwards, never an older one with an end. Someone without "Planned changes" can publish their own words, but the news with an end stays until it ends, and the screen says so.
- **What comes back, and a lost connection (2026-12-26, after testing).** The screen names the news that returns after a news with an end: the page's own news as last published. If the owner changed or removed it and did not publish, it says beside the main button that the old words would come back and offers "Publish my page first". A publish that loses the connection says so, and never blames the products. Removing the news and then choosing an end never brings the removed news back into the page. A save, publish or cancel that gets no answer says "Couldn't reach NexTap" with "Try again", keeps the typed words, and the next try first reads the planned change as it is by then.
- The first screen's "Today's news" row still shows the page's own news while a news with an end is on show.

## Offers at checkout

**Approved by the owner (pictures 51 to 53 and 56 to 58), and again on 2026-12-25 as redrawn in `design/page-editor/offers-1` to `offers-4` (English and Arabic)**, which settle the details the first pictures left open. Who and when: the owner, now and then, to start or stop an offer. Today: one long form of boxes, ticks and dates under the order charges, with eleven ready-made buttons under it. The new screens follow the same rules as the approved Make an offer card: pick, type one number, save.

1. **Your offers.** "What do guests get when they order?" Each offer is a row with its on switch, then "+ New offer" and a closed line for two money-off offers on one order ("Guest gets both" or only the biggest one).
2. **"What do you want to give?"** Money off the order, free delivery, free or cheaper items, and [make your own](#make-your-own-and-examples-pictures-56-to-58).
3. **Money off:** the guest's bill on top, a big number with % or the currency, "On orders from", then closed lines When, Order types, Name guests see. "Save offer".
4. **When:** all the time, or only some days or hours (days from Saturday, hours, first and last day).
5. **Free or cheaper items:** "Which one?" with the five ready-made ones, then the bill, "They buy" and "They get free", and the items.

### Make your own, and examples (pictures 56 to 58)

- **"Make your own"** is the fourth card under "What do you want to give?". Every card there, and every ready-made item offer, carries a one-line example with numbers.
- **Question 1, "What must the guest do?"** Nothing; spend an amount; buy some items.
- **Question 2, "What do they get?"** Money off, free delivery, or a free or cheaper item, under the sentence built so far.
- **Only offers the cart can run today.** After "buy some items" the reward is an item (the next one free, a different item free, or the next one cheaper). After "nothing", an item reward is a percent off only, never every item free.
- **"Is this what you want?"** One sentence that says the whole offer, the guest's bill as an example, closed lines, "Save offer".
- **Add up or not** is asked only when the new offer and another money-off offer can meet on one order, with both totals worked out. It stays one setting for all money-off offers; free delivery and item offers always come on top.
- **Examples must use the cart's own rules** (`cart-order.js` `amounts`): money-off offers apply one after another in list order, each on what is left (10% then 50 off 400 is 310; 50 first is 315), and free delivery counts the order after discounts.

| Today | New place |
| --- | --- |
| Ready-made: percent off the order, amount off, happy hour, pick-up discount | One "Money off" card (% or currency, When, Order types) |
| Ready-made: free delivery | The "Free delivery" card |
| Ready-made: buy 2 get 1, buy one get another, second half price, percent off some items, free gift | "Which one?" |
| Start from scratch | "Make your own" |
| Items picker, "all of a category" | Box "On which items": [whole menu, categories or items](#on-which-items) |
| Get other items; free or percent off; "count the total after other discounts" | Same card, only for the kinds that use them |
| Minimum order | "On orders from" |
| Order types, days, hours, first and last day, name | Closed lines |
| On switch; state (on now, not on now, ended) | Offer row, the state under the name: "On now", "Not on now" with when, "Off", "Ended on" with the date |
| Delete | "Delete this offer" at the bottom of the opened offer, then "Offer deleted" with Undo |
| Two item offers share items | The same warning on the later offer's row |
| Up to 20 offers | Unchanged; at 20 the list says to delete one |
| Opened from Sales with a day or a deal | Opens that offer's card, filled in |

Reached from Everything else → Ordering, as a closed line "Offers at checkout" with how many are on. Combos and item discounts stay under Offers, made from Sales.

- **Cards not in the first pictures** (`offers-3`): free delivery, buy one get another, second half price, percent off some items and free gift use the money-off layout (the bill, then only the boxes that offer needs, then closed lines). "When" says "Right away" and "No end" for no first or last day.
- **Name guests see:** the card fills it in. The cart's own default differs (for example "Discount 10%"), so save the filled name.
- **No offers yet:** one example and "+ New offer". At 20 offers the button is off and the line says to delete one.

### On which items

Approved 2026-12-25 (`offers-4`), for every offer about items, "Make your own" included. Three tabs: **Whole menu** (items added later join), **Categories** (one or more; their new items join) and **Items** (search, grouped by category; up to 50, as today).

Whole menu and categories need one small server change, approved with the screens. No migration and no change to the guest's scripts.

- The offer saves the choice (the whole menu, or category ids), not the item list. Items picked one by one are saved as today.
- The server fills in the item ids when it renders the guest page (and previews) and when it prices an order, from the menu it already has in both places. The filled list is never stored in D1, so the 50-item check on saved offers stays. Every menu publish already rebuilds the page.
- Deploy the Worker before an app that saves the new fields. Test that the cart's total equals the server's.
- Cost estimate (500 cafés × 600 orders a day; timed outside Cloudflare, not built): no new requests or D1 reads or writes, $0.001 to $0.02 a month of CPU, about 0.3 to 2 KB more compressed page for a 100-item menu.

**Built 2026-12-25** (`apps/owner/screens/live-editor/checkout-offers/`). The saved choice is `allItems` or `categoryIds` (bought items) and `freeAllItems` or `freeCategoryIds` (given items); `resolveDealItems` in `domain/order-deals.ts` fills in the ids. No database change, no new request, guest scripts unchanged. The guest's total equals the server's in a 2,000 cart test and in one order on a locally published page. Choices made while building, where the pictures did not say:

- When the items bought and the items given meet (buy any coffee, get one cookie out of the whole menu), the narrower choice keeps the shared items.
- The free delivery card has no "Order types" line, as it only works on delivery.
- "Buy one, get another" also shows the "They buy" and "They get free" numbers.
- Item offers keep "On orders from" as a closed line.
- An old offer with no name gets the filled name when it is opened and saved. Offers that are not opened stay exactly as saved.
- Deploy the Worker before the app, so the new fields are accepted.
- The Ordering screen's "Offers at checkout" line opens these screens, and the old long form is removed.

**What "On orders from" counts**, as the guest's cart does it:

- Money off: the total after free or cheaper items come off.
- Free delivery: the total after all discounts. A new card starts at 200; an empty box makes every delivery free.
- Offers about items: the total before any offer, unless "Count the total after other discounts" is on.

## Ordering, About, Wi-Fi and parts

**Ordering, About, Wi-Fi and moving parts on the real page are approved.** The first drawing was turned down as not easy. The rule from that: **each screen asks one everyday question in its title, shows today's answer in plain words, and has one thing to do; rare things are closed lines that show their value.** Pictures 40 to 50.

- **Ordering:** "How do people get their order?" Three big cards to press: delivery, at a table, pick up, with the customer page's own icons (`cart-order.js` `ICONS`: `site-icon-moped`, `site-icon-knife`, `site-icon-bag`); the build uses those symbols, not new ones. Under them one line each, with the value: "Delivery price: 20 EGP", "Tax: 14%", "Table service: None", "Order times: While you are open". Today's rules stay: at least one way on, only the ways the business type offers, the warnings about hours.
- **A money line, pressed:** the guest's bill of a 100 order on top, with that line lit, then one question ("How much is delivery?" with a big number and "Free delivery"; "Do you add tax?" with No or Yes). Which orders are taxed is a closed line. Percent or flat table service, and currency, still need their place; not drawn.
- **Order times, pressed (not sent yet):** "When do you take orders?" While we are open, day and night, or chosen times; "Stop a bit before closing" closed. Off is the card on the first screen.
- **About:** the real About part on top, changing while typing; "What do you want guests to know about you?"; a labelled **Title** box with a pencil (filled with "About {business}"), then a labelled **Your words** box. With nothing written, the part stays on the picture with its title and a dashed "Your words will show here"; guests still do not see an empty About, as today. Picture 44.
- **Wi-Fi:** the guest's own Wi-Fi window on top (name, password, code), changing while typing; "What is your Wi-Fi?"; Network name and Password boxes with pencils, "It has no password"; "Ask guests for their details first" as a switch, and when on a box "You ask: ..." that opens the questions under the guest's form (each must fill or can skip, add one, days kept, 1 to 7). Nothing written yet: the window stays, with empty places.
- **Move or hide parts:** the real page, as guests see it, with one line: "Press a part to move or hide it". A pressed part is framed, the others fade, and three big buttons take the bottom: "Move up", "Move down", "Hide"; a move shows at once with "Undo". A hidden part leaves a strip "... is hidden from guests" with "Show", seen by the owner only. Today's page view already sends move and hide from the page, so this mostly restyles it. Pictures 48 and 49.
- **Switching pages there:** the guest's own bottom bar stays (home, menu, cart), as in today's page view, so "Done" sits at the top. Moving and hiding is for home parts; on menu and cart a press changes the thing pressed. Picture 50.
- Not picked: one list of all 14 movable parts with ≡ to drag and a switch (picture 47).
- **Built (2026-12-25)**, in `apps/owner/screens/live-editor/arrange/` and the preview's editor bridge. Where it says more than the choice above:
  - Only the parts under the contact buttons can move or be hidden, because only those do so on the guest page. A press on the top of the page or the footer opens its editor.
  - The bar also has "Change" (opens the pressed part) and ✕ (lets the part go, which brings the guest's bottom bar back).
  - The page is drawn as guests see it: no "+ Add" cards and no examples. Empty parts are added from Everything else.
  - Publish and the language button are not on this screen; "Done" returns to where they are.

Built on 2026-12-25, not live: ordering with tax, service and order times ([ordering](../../../apps/owner/screens/live-editor/ordering/INDEX.md)), About ([about](../../../apps/owner/screens/live-editor/about/INDEX.md)) and Wi-Fi ([Wi-Fi](../../../apps/owner/screens/live-editor/wifi/INDEX.md)). No customer page change and no database change. Choices made while building, to confirm with the owner:

- One "Ordering" row on the first screen replaces "Order types and times" and "Charges and offers". "Offers at checkout" is a closed line on the ordering screen that opens today's window until its own screens are built.
- These screens have no Publish button: Done saves what is left and goes back, where Publish is. A press saves at once, a typed box when it is left. There is no Undo here.
- Currency is a closed line on the delivery, tax and service screens. Percent or one amount is a two-way choice under table service.
- 14% and 12% are filled in only for pages priced in Egyptian pounds, and only when the owner presses Yes. A page set up with different tax per order type keeps them until the owner types a new number.
- About in two languages (asked by the owner): one screen with a switch, العربية and English, each with its own title and words, and the picture in the language being written. A language left empty hides About for guests reading it (the one-language-per-view rule). A closed line shows the page's language and opens that choice. The same switch is on name and location and on each open list card (services, reviews, locations, questions); word suggestions stay as a button under the second language's boxes.
- The Wi-Fi password is shown as typed, as on the guest's window.

### Tax and service

- **Start values:** tax 14% on, as setup already does (`DEFAULT_TAX`); table service off, 12 filled in when turned on. Both can be changed. Proposed: these and the notes show only for a page priced in Egyptian pounds, and saved values are never overwritten.
- **Notes (approved wording).** Tax: "14% is Egypt's VAT rate. Add it only if your business is registered for VAT. Ask your accountant." / «14% هي ضريبة القيمة المضافة في مصر. أضفها فقط إذا كان نشاطك مسجلًا في الضريبة، واسأل محاسبك.» Service: "12% is common, not a legal rate. Only licensed tourist places are clearly allowed to charge it." / «12% نسبة شائعة وليست محددة بقانون. المسموح له بوضوح هو المنشآت السياحية المرخصة فقط.» Never write that either number is required by law.
- **What the sources say (read 2026-12-25; not legal advice):** the Tax Authority's [May 2025 statement](https://www.eta.gov.eg/ar/news/twdh-khdw-almtam-walkafyhat-almhddt-bqrarat-wzyr-almalyt-ldrybt-alqymt-almdaft): licensed tourist restaurants pay 14% VAT; others only if they reach the registration threshold and are in a mall, compound, tourist site or airport, are a chain or known brand, serve through apps or websites, or take a service charge or give tourist-style service. The threshold is reported as 500,000 EGP a year ([2022 report](https://www.youm7.com/story/2022/4/13/%D8%A7%D9%84%D8%B6%D8%B1%D8%A7%D8%A6%D8%A8-%D8%AD%D8%AF-%D8%A7%D9%84%D8%AA%D8%B3%D8%AC%D9%8A%D9%84-%D8%A8%D8%A7%D9%84%D8%B6%D8%B1%D9%8A%D8%A8%D8%A9-%D8%B9%D9%84%D9%89-%D8%A7%D9%84%D9%82%D9%8A%D9%85%D8%A9-%D8%A7%D9%84%D9%85%D8%B6%D8%A7%D9%81%D8%A9-500-%D8%A3%D9%84%D9%81-%D8%AC%D9%86%D9%8A%D9%87/5726582)). No law found that sets a service rate. A tourism chamber officer says only licensed tourist places may charge it ([2025](https://www.elbalad.news/6689186)); the restaurants' trade division has disputed a consumer protection warning against it ([report](https://www.cairo24.com/1638480)). Advertised prices are expected to include tax and service ([2022](https://almalnews.com/1335818/%C2%AB%D8%AD%D9%85%D8%A7%D9%8A%D8%A9-%D8%A7%D9%84%D9%85%D8%B3%D8%AA%D9%87%D9%84%D9%83%C2%BB-%D9%8A%D8%B7%D8%A7%D9%84%D8%A8-%D8%A7%D9%84%D9%85%D8%B7%D8%A7%D8%B9%D9%85-%D9%88%D8%A7%D9%84%D9%83%D8%A7%D9%81%D9%8A%D9%87%D8%A7%D8%AA-%D8%A8%D8%A7%D9%84%D8%A5%D8%B9%D9%84%D8%A7%D9%86-%D8%B9%D9%86/)).
- **The bill, unchanged:** tax is counted on items plus service; the delivery price is not taxed (`domain/order-charges.ts`). No official text was found either way on those two points.

## Orange Cash

Build the same window as Vodafone Cash, with the full code `*7115*7*<wallet number>*<amount>#`.

**It must be tried on a real Orange line before going live.** The `7` is copied from Vodafone's menu and may be another number at Orange. Fallback: `#7115#`, from Orange's [own page](https://www.orange.eg/en/services/orange-financial-services) (read 2026-12-25), which opens a menu; the window then gives the wallet number to copy and a button that dials the code.

Keep the whole code in one place that is easy to change. Never ask for a PIN. Try "Open dialer" on an iPhone and an Android.

Built on 2026-12-25 with the full code, in `profile-ui/site/site-wallet-window.ts`. **Not yet tried on a real Orange line.**

## Today and new

Read in the code, not run.

| Thing | Today | New |
|---|---|---|
| Phone | One phone and one WhatsApp, Egyptian mobiles only | Many, landline too |
| Quick buttons | Call, WhatsApp, Directions, Reviews, Wi-Fi; one of each, 5 at most | Any entry, any number |
| Saved contact | Name, one number, address | All chosen numbers and links, notes |
| Bottom of page | Big word (12 letters at most), share, save, directions, a few social icons | Own text and chosen links |
| Social icons | Instagram, Facebook, TikTok (the footer also X) | The groups above |
| Payments | InstaPay on or off, one Vodafone Cash number | Several, with names |
| Announcement | One | Same |

## Where everything goes

| Today | New place |
|---|---|
| Business name, العربية / English | App header |
| Saving, saved privately, not saved | A short line above the bottom button |
| Edit / Customer view switch | Pick from the list to edit; "See my page" shows the customer view |
| Publish, publishing, slow publish | Bottom button, only after a change |
| Published, open the live page, refused with links to missing parts | First screen, above the button |
| "Orders will follow your hours" question | Same window |
| Save failed, changed on another phone (keep mine / use the other) | Same, on the screen being edited |
| Loading, failed to load | Same |
| Name, location, open state, rating, logo, cover | Everything else → Name, logo and cover (cover also under Photos) |
| Today's news, closed today or other hours | Today's news; closed today or other hours move to Opening hours |
| Opening hours, same every day, special dates | Opening hours ("same every day" becomes "All days") |
| Time zone | Everything else → Page style and words |
| Gallery | Photos |
| Call, WhatsApp, directions, reviews link, social links | Phone and links |
| Save contact button | Everything else → Saved contact |
| Footer logo | Everything else → Bottom of your page |
| About, payment options, Wi-Fi button | Everything else → About, Payments, Wi-Fi |
| Services, reviews, locations, questions: add, change, delete, reorder | Everything else → that part |
| Top picks and offers | Everything else → Top picks and offers (they are the offers, edited on the approved Make an offer card) |
| Move up, move down, hide, show | Everything else → Move or hide parts |
| "Example" marks on sample parts | On the part's row and screen |
| Done, cancel, delete, wait for photo, Arabic and English text | Same, inside each screen |
| Page style picker, guest page language, button and title text, button messages | Everything else → Page style and words |
| Order types and times, charges and checkout offers (today behind the cart) | Everything else → Ordering (row not in the drawing) |
| Wi-Fi setup and visitor form | Everything else → Wi-Fi |
| "Show me this page", first-visit tour | Help ("?") |
| Menu categories, products, sold out, menu import | Products page; menu import is under Everything else (built in step 1) |

Not in today's editor and not added: older versions, taking the page offline. Undo is approved on the name, logo and cover screen, on Photos and on the four lists, for the last change.

## Build rules

- Older published pages keep working: keep today's `phone`, `whatsapp` and `vodafoneCash` fields as the first of each.
- No database migration is expected (page content is stored as JSON). Confirm before building; ask if one is needed.
- An icon file loads only when the page shows that icon.
- Raising any customer script or stylesheet size limit needs the owner's own OK. Quick button rows, more icons and longer saved contacts may need it.
- Numbers typed in the editor: Arabic and Persian digits become 0-9 as typed, with the rule in `apps/owner/number-text.ts`. Read in the code: most amount boxes use it already; the phone and WhatsApp boxes do not, so an Arabic-typed number is refused. On the customer page, the Vodafone Cash amount box deletes Arabic digits; fix it with the payment work.
- Publishing still needs a mobile or WhatsApp number (today's rule). Whether a landline alone is enough was not asked.
- Never drop or re-time a customer page animation.
- English and Arabic are equal. Lessons and Help change with the screens.

## Build order

1. Built, not live: first screen, opening hours, publish states; name, logo and cover.
2. Built, not live: Photos; services, reviews, locations and questions.
3. Built, not live: phone and links, saved contact, bottom of page, payments.
4. Built, not live: quick button rows on the customer page.
5. Built, not live: page style and words, with picking the style.
6. Built, not live: ordering, About, Wi-Fi. Then offers at checkout, move or hide parts.
7. Today's news (chosen 2026-12-25).

## For the build

Every screen above is chosen. The pictures are in the project files, `design/page-editor/`, by number.

| Screen | Pictures |
| --- | --- |
| First screen, hours | 2 to 6 |
| Numbers and links, contact, bottom of page, payments, button rows | 7, 8, 11 to 13 |
| Name, logo and cover; Photos | 14 to 19 |
| Services, reviews, locations, questions; number switch | 20 to 26 |
| Page style and words | 27 to 31 |
| Ordering, tax and service | 40 to 42 |
| About, Wi-Fi, move or hide | 43 to 46, 48 to 50 |
| Offers at checkout | 51 to 53, 56 to 58; redrawn as `offers-1` to `offers-4` |
| Picking the page style | 54, 55 |
| Today's news | 61, 62 |

Where the pictures and this file differ, this file wins. Other numbers are earlier or turned-down drawings.

**What the pictures do not settle.** Each has a proposed way, not approved; follow the screen's own pattern and tell the owner what was chosen.

| Point | Proposed |
| --- | --- |
| Words shown on the menu and the cart | The picture on top follows the tab, using the page's own bottom bar |
| Order message lines a delivery example does not show | A closed line "Lines for other orders" under the message, same box |
| Table service as percent or flat; currency | A % or currency switch beside the number; currency as a closed line on the prices screen |
| The locked page style | The style's preview, its name, a lock and "To change it, contact NexTap" |
| "Ordering" and "Menu and offers" rows | Stay in Everything else as built in step 1; today's two ordering rows become one |

The app can tell that unpublished changes wait: see [Built](#built-step-1).
