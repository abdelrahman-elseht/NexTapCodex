# New café setup (onboarding): the approved design and the build plan

Step 10 in [TASKS.md](TASKS.md). **All three parts of the drawings are approved (2026-12-26). The build has started.** This page is enough to carry on with only the repository: read "How to carry on", then your piece.

- [How to carry on](#how-to-carry-on)
- [Approved choices](#approved-choices)
- [Build plan and status](#build-plan-and-status)
- [The frame each screen sits in](#the-frame-each-screen-sits-in)
- [The pieces](#the-pieces)
- [Open for the owner](#open-for-the-owner)
- The screens: [part 1](#part-1-your-page-approved), [part 2](#part-2-your-menu-approved), [part 3](#part-3-orders-and-people-approved)

The approved drawings (phone screens in English and Arabic) are kept under `docs/runbooks/`. Where a drawing and this page differ, this page wins (tax is the known case).

## How to carry on

1. Read `AGENTS.md`, then this page, then "Rules for every page" in [TASKS.md](TASKS.md). Read the spec of the built screen you reuse (`*_SCREEN.md`).
2. Work only on the branch `claude/uiux-refactoring`. Never `main`, `staging` or `release/staging`. No pull request, merge or deploy unless the owner asks. Pull before you start and before every push.
3. No database migration, no live AI call and no added running cost (new requests, new model calls, more photos read) without the owner's OK. If a piece needs one, write here what and why, and leave it out.
4. The repository is public: no personal names, emails, secrets or AI model names in anything pushed, commit messages included.
5. The setup used today (`apps/owner/screens/onboarding/`) must keep working until piece P. Import from it; do not change what it does.
6. Each piece is its own fresh session, with small commits. The session that builds a screen never tests it: another one uses it like a café owner, then the builder fixes and it is tested again.
7. Build what the drawing shows, in English and Arabic (formal, simple Arabic), from parts the app already has. Do not ask the owner for new pictures of things already chosen.
8. Update the status table below in the same commit as the work.

## Approved choices

- Setup has three parts, each ending at a checkpoint with the real page: "Publish now" or "Keep going". 1 your page, 2 your menu, 3 orders and people.
- Aim: an owner alone finishes in 15 to 20 minutes. The reader of photos prepares; the owner checks, changes or skips. Every step also works without it.
- **Tax starts switched off**, with the note to ask the accountant, because only businesses registered for VAT should add it. Today's setup starts it at 14% (`onboarding/cart.ts`): the new setup must not take that default.
- Reuse the ideas and parts of the owner screens already built, shorter. No full screen pasted in, no new pattern where one exists.

## Build plan and status

Status is one of: not started, in progress, done (with its commit). "Done" means built, not tested; testing is noted beside it.

| Piece | What | Screens (`screens/setup/screens/`) | Wave | Status |
|---|---|---|---|---|
| 0 | The frame and the Home card | all, as empty screens | 0 | done (`3fcb2929`); tested separately, its three finds fixed by the builder, fixes not retested |
| A | Send your photos, and reading them | `send` | 1 | done (`06c7a689`); walked locally by the builder, English and Arabic, at 390 and 320 px, with made-up reader answers; separately tested at `578f216e`, its four finds fixed (`b920666d`) and retested; the retest's three small finds fixed (`6c51f86e`); two left after that fixed (`05908705`) and a later page's new choice kept for its dish (`d361882b`), retested except one case; a later page's other price is now marked to check (`37be1594`), not yet retested |
| C | Opening hours and how people reach you | `hours`, `reach` | 1 | done (`58a84a70`); tested separately, fixes in `de294458`; a half-typed branch is kept since `dd4311e4`, short numbers and a half-typed Wi-Fi password fixed in `6085c5aa`, not retested |
| E | Services and questions | `services`, `questions` | 1 | done (`2998cde7`); walked locally by the builder, English and Arabic at 390 px, the list at 320 px; separate test done, its three findings fixed (`8951ef70`), fixes not retested |
| G | Sections and flavours | `sections`, `flavours` | 1 | done (`7e945603`); walked locally by the builder, English and Arabic, at 390 and 320 px, with nothing read and with a reading put in by hand; separate test done, its findings fixed, fixes not retested |
| B | Your café and its look | `cafe`, `look` | 2 | done (`7ac7d927`); separate test done, its three findings fixed (`7d680b94`), retest passed. A look has its own colours, so a pressed colour shows the looks closest to it |
| D | Tone of voice, and checking the words | `voice`, `words` | 2 | done (`0a0e7ad7`); walked locally by the builder, English and Arabic, at 390 and 320 px, with nothing read and with a reading put in by hand; separate test done, what it found is fixed in `0d5c12ef`, retest passed; Undo and grey hints added after it, left for the final full test |
| H | Names and prices | `prices` | 2 | done (`2962669a`); separate test done, its three finds and four questions fixed, retest asked; walked locally by the builder, English and Arabic, at 390 and 320 px, with the menu and the unclear prices put in by hand |
| I | Choices and extras | `choices` | 2 | done (`97acc5be`); walked locally by the builder, English and Arabic, at 390 and 320 px, with a menu and a reading put in by hand and the writer's answer faked; separate test done (on `8262d056`), its five finds fixed in `8a9db461` (walked by the builder), fixes not retested |
| F | About and photos, and the end of part 1 | `place`, `page-ready` | 3 | done (`029e44bc`); walked locally by the builder, English and Arabic, at 390 and 320 px, with the About words, reviews and café details put in by hand; separate test done, its finds fixed (`816f1de7`), retest asked |
| J | Item photos | `photos` | 3 | done (`19546a53`); walked locally by the builder, English and Arabic, at 390 and 320 px, with the photo reader's answers faked, and without the reader; a big section's parts named from their items and tried first when matching (`ca1c53de`); separately tested at `19546a53`, its finds fixed (`aa118c84`); the retest passed those and found parts called "Group 1", now every part has a name; the names not yet retested |
| K | Time to make, and the end of part 2 | `times`, `menu-ready` | 3 | done (`38be1325`); walked locally by the builder, English and Arabic, at 390 and 320 px, with a menu saved through the Worker; separate test done and its finds fixed, retest asked |
| L | Ways to order and the bill | `ways`, `bill` | 3 | done (`0b21c4bb`); walked locally by the builder, English and Arabic, at 390 and 320 px, with a menu saved through the Worker; separate test done, its two bugs (a refused number saving part of itself, tax off not saying so) fixed in `942fbdc4`, retested. A later report of a delivery price not kept came from a test harness that drops the save sent on leaving the page; the typed numbers are now covered by `tests/e2e/owner-setup-numbers.spec.ts` |
| M | Where orders arrive, and ready time | `arrive`, `ready-time` | 4 | done (the commit "build the new setup's order arrival and ready time screens"); walked locally by the builder, English and Arabic, at 390 and 320 px; not tried on a real phone; separate test done, its four finds fixed and retested |
| N | Offers and the stamp card | `offers`, `stamps` | 4 | done (the commit "build the new setup's offers and stamp card screens"); walked locally by the builder, English and Arabic, at 390 and 320 px; separate test done, its findings fixed (`003aeaa0`), not yet retested. Ready-made offers are now saved with their name in both languages (an optional `i18n` name on the offer; walked by the builder on both guest pages and the WhatsApp message); a typed name has one language. Not yet retested |
| O | Your team, the last checkpoint and lessons after publishing | `people`, `orders-ready`, `live-lessons` | 4 | done (the commit "build the new setup's team screen, last checkpoint and first lessons"); walked locally by the builder, English and Arabic, at 390 and 320 px; a helper's role is chosen after they join (see "Open for the owner"); not tried on a real phone or with a real email; separate test done, its finds fixed (the same email in other capitals keeps one invitation, a full name box says its limit, table buttons with no table count, the lesson row named as its lesson, no opening count on the small page picture), fixes not retested |
| P | Switch over from today's setup | none | 5 | **built** ("make the new café setup the only one"), tested once by a separate session, its finds fixed, retest asked |

Pieces of one wave can run at the same time: each changes only its own screen files and the files it adds beside them (at most four build sessions at once). B and D show what piece A reads, G shows the menu A reads, H to K work on the menu saved by G (a menu made any other way will do while G is not done).

## The frame each screen sits in

Folder `apps/owner/screens/setup/` (see its `INDEX.md`). Since piece P it is the only setup, at `/owner/businesses/:businessId/pages/:pageId/setup`. Home opens it by itself for a café that is not live and has not begun it, and shows "Finish setting up" for one that is part way through it (`screens/onboarding/home-cards.tsx`, which also explains who gets which). A finished café that opens its address is sent to Home.

- One screen is one file, `screens/<id>.tsx`, with a default export. A piece edits only its own; `screens/index.ts`, `frame.tsx`, `flow.ts` and `copy.ts` are the frame's.
- `useSetup()` (`step.tsx`) gives the screen: `ctx`, `plan`, the page draft (`model`, `update`, `draft`), field statuses (`fields`, `setFields`, `confirm`), `aiAvailable`, and `go`, `save`.
- `useStepFrame({ primary, onPrimary, disabled, hint, secondary, skip, onSkip, title, onBack, bare })` sets the bottom bar and header. Call it on every render. `onPrimary` saves the screen's own work; returning `false` stays. Without it the main button says Continue and moves on.
- Only one mounted component may call `useStepFrame`. A screen that swaps between two views gives each view its own component; two callers loop until the page breaks.
- `PagePreview` (`page-preview.tsx`) is the real page as guests see it.
- `useReading()` (`reading.tsx`, piece A fills it) gives what was read from the photos: the menu reading, the photo names and the brand suggestion (colours, voices, services).
- Nothing typed may be lost. A box that saves when it is left needs nothing: the frame leaves it before back, the step list, skip and a hidden or closed page. Typed text that only a button writes goes in `useStepFrame`'s `keep`, which the frame calls at the same moments (possibly twice).
- A screen's own words live in its file or one beside it, in both languages. Tests: one file per piece, `tests/ui/owner/setup-<piece>.test.tsx`.

What the frame already does:

- Header "Your page · 3 of 9", one bar per screen of the part; pressing it lists every step, marks what is done or left for later, and has "Finish later" (Home). The drawings had no way out before a checkpoint; this is it.
- Back, "Skip for now" (parts 1 and 2) and "Do it later" (part 3), or the screen's own words.
- A plan shows only its screens: part 2 needs the menu, part 3 the cart too, `offers` needs offers and `stamps` needs loyalty. `arrive`, `ready-time` and `people` always show inside part 3, on a plan that has ordering, and say less on a smaller one.
- Saving: the draft as the live editor saves it, the position in the progress's `resume.setup` (no migration). It saves when a part ends, at a checkpoint and when the page is left, with a copy in the browser in between, as today's setup does.
- An old open page never writes over newer work: each save says what it last read, and the Worker refuses it if anything saved since. The page then goes to the stored screen, takes the stored marks and the newest draft, and says setup was continued on another page. "Finish later" stays on it that once.
- Checkpoints: the real page, "Publish now" or "Keep going", then the live screen with the link and QR code. Nothing marked unsure is ever published.
- Home: "Finish setting up", with what comes next. The drawing also said "about 6 minutes"; it is left out because nothing measures it.

## The pieces

Paths are under `apps/owner/screens/` unless they start with another folder. The screens themselves are described further down.

| Piece | Reuse | Missing today, to build |
|---|---|---|
| A | `onboarding/use-photo-intake.ts`, `upload-photo.ts`, `api.ts`, `steps/welcome.tsx`, `applyIntake` in `use-onboarding.ts`, `fields.ts` `applyReading` | 20 MB limit per photo with its message; PDF (turn its pages into pictures on the phone, counted inside the same photo limit); the reading and "not clear" views; the "I have no photos" way; `reading.tsx`. The reader takes 20 menu photos: keep 20 (see Open) |
| B | `onboarding/steps/name-area.tsx`, `style-carousel.tsx`, `style-colours.ts`, `template-preview.tsx`, `chooseOwnerTemplate`, `live-editor/identity/`, `live-editor/look/style-screen.tsx` | Rating row; colours read from the social screenshots on the phone (no AI), without the app's own white and blue; check what "any other colour" the Style screen allows. The look is chosen once: keep that one-time confirm |
| C | `onboarding/steps/hours-field.tsx`, `hours-week.ts`, `hours-groups.ts`, `hours-text.ts`, `quick-actions.ts`, `wifi.ts`, `live-editor/editors/hours-editor.tsx`, `live-editor/contact/`, `live-editor/editors/branch-editor.tsx` | Several days at once, holiday and clock in the short form; "Add a number or link" with what it is used for; numbers read from photos are confirmed here |
| D | `live-editor/look/words-screen.tsx`, `words-picture.tsx`, `messages-screen.tsx`, `language-screen.tsx`, `live-editor/contact/page-bottom-screen.tsx`, `saved-contact-screen.tsx`; Worker `onboarding/brand.ts` | Tick one or two voices, edit one, write your own (inside the same brand call, no extra call); ready lines per voice for titles, bottom words and messages. Leave out "Another way" (a new call) |
| E | `onboarding/services.ts`, `use-services.ts`, `steps/services.tsx`, `live-editor/editors/card-item-editor.tsx`, `faq-editor.tsx`, `live-editor/question-screen/` | Ideas and suggested questions: use what the existing calls return, else fixed lists. No new call |
| F | `live-editor/about/`, `photos/`, `editors/review-editor.tsx`, `arrange/`, `news/` | Several gallery photos at once; "Move or hide parts" and "Today's news" on the checkpoint |
| G | `onboarding/steps/menu.tsx`, `live-editor/editors/catalog-import-editor.tsx`, `flavour-merge.tsx`, `catalog/category-sheet.tsx`; Worker `onboarding/flavour-families.ts`, `menu-suggest.ts`, `section-names.ts` | Flavours joined without a press, with "Separate"; suggested sections and which items move; without the reader, type or paste, with fixed lists of common café items |
| H | `catalog/product-list.tsx`, `product-row.tsx`, `product-page.tsx`, `add-product.tsx` | Unclear prices first; choose several (move, price, hide, delete) |
| I | `onboarding/steps/options.tsx`, `options.ts`, `use-options.ts`, `catalog/group-box.tsx`, `option-flow.tsx` | Picking which items get a group (today a group goes on the whole section). Prices are never guessed |
| J | `onboarding/steps/media.tsx`, `media-placement.ts`, `photo-check.tsx`, `photo-review.tsx`, `more-photos.ts` | A section over about 25 items split into upload groups, with one switch that makes them real sections; "which item is this?" with type-it |
| K | `onboarding/prep-times.ts`, `steps/prep-times.tsx` | One time for a group of sections; an item that takes longer. Times stay 10, 15, 20, 25, 30, 45 |
| L | `live-editor/ordering/`, `editors/order-modes-editor.tsx`, the table count in `pager-sections.tsx`, `onboarding/cart.ts` (saving only) | Short forms of ways, delivery price, order times; the bill with tax off to start |
| M | `pager-devices.tsx`, `apps/owner/pager-devices.ts`, `live-editor/contact/` | The WhatsApp message preview; the three steps to connect the counter phone (no connect by QR); test ring; what a smaller plan shows instead |
| N | `live-editor/checkout-offers/`, `onboarding/offers.ts`, `use-offers.ts`, `loyalty-parts/stamp-card.tsx`, `rule-pages.tsx` | Offer ideas as fixed patterns filled from the menu; "give both or only the bigger one" |
| O | `loyalty-parts/staff.tsx`, `staff-pages.tsx`, `collaborators.tsx`, `team/`, `help/` | Cashiers and waiters by name and PIN, helpers by email (no invite by phone), who to trust with admin; the last checkpoint's list; lesson rows after publishing |
| P | | `/setup` opens the new one, today's wizard and its tests go, Home's old card and checklist, Help lessons and their pictures, TASKS.md, and a check against `inventory/` that nothing today's setup did is lost. Turns `NEW_SETUP_LIVE` on. Also: decide where an owner part way through today's setup goes (no saved `resume.setup`, so the new one would open at its first screen, and a published one would get no card). Also: while the page is unpublished, Home's own "Publish your page" button competes with the setup card |

## The switch (piece P)

- The old wizard, its route and its tests are gone. `screens/onboarding/` keeps only what the new setup, the page editor and Home share.
- A café part way through the old setup has no saved `resume.setup`. `screens/setup/from-old.ts` turns its old step into a place in the new one: what it passed counts as done, what it skipped is listed for later. The new order puts the look before the hours, so someone who stopped at hours or style opens on the look.
- A café that is not live opens the setup by itself until it has begun this one: one that never began, and one part way through the old setup, as the app did before the switch. After that, and for a live café whose old setup was left unfinished, Home shows the "Finish setting up" card and hides its own "Publish your page" button. A finished one gets neither, and its setup address leads Home.
- A menu checkpoint with no items says guests will see none, and still publishes.
- "Publish without the marked details" is back at a checkpoint, as in the old setup: it leaves the unsure values out. It is not offered when the contact number is the problem.
- Home's "Get your page ready" list stays, always folded, because [HOME_SCREEN.md](HOME_SCREEN.md) keeps it for new pages. No Help lesson or picture showed the old setup.

What differs from the old setup, for the owner:

- Service photos are added one by one on each service's card. The old photo step sorted several onto services by itself.
- No spreadsheet file upload inside the setup (rows can be pasted; the file upload stays in Products).
- The look screen has no search by style name (colours and "All looks" instead).
- Timed and planned offers are not listed in the setup; they stay in Offers and Products.

## Open for the owner

1. Menu photos: the drawing says 25, the reader takes 20 today. Five more cost about half a US cent per new café, once. Kept at 20 until the owner says yes.
2. "Another way" under "Write your own way" asks the reader again, so it costs one more call each press. Left out until the owner says yes.
3. Not answered: whether "the background of the services" meant the back of a service card (drawn) or its colour.
4. The drawing picks a helper's role while inviting them. An invitation holds no role (that needs a new database column), so the setup says what each role can do at invite time and the owner chooses once the helper has joined, as the Team screen does.

## Part 1, your page (approved)

The second drawing. The owner answered "good" on 2026-12-26.

The café page inside each picture is drawn by the guest page's own renderer with made-up details, in Arabic and English.

| Screen | One question | On it |
|---|---|---|
| 1 | Send us what you have | Owner's name; logo, cover, social screenshots, menu photos or PDF; what gets filled from them |
| 2 | Is this your café? | The real top of the page; name in both languages, place, logo and cover, rating |
| 3 | Which look is yours? | The page styles with the café's own name and photo; colours from the logo, from the posts, or any |
| 4 | When are you open? | The real hours part; several days at once, closed days, holiday, clock |
| 5 | How do people reach you? | The real buttons; main number; map, branches, Wi-Fi; social links; ways to pay; add a number or link |
| 6 | How should we sound? | Three voices, tick one or two, edit each, write your own, more voices; language guests see first |
| 7 | What do you offer? | The card and its back; tick found services, ideas, add your own. A row opens its back: price, three points, button words, where it goes, message |
| 8 | What do people ask you? | The real questions part; tick suggested ones, edit, add your own |
| 9 | Show people your place | About, several gallery photos at once, reviews |
| 10 | Check your words | Tabs: buttons, section titles, WhatsApp messages (both languages), bottom of the page and the saved contact |
| End | Your page is ready | Move or hide parts, today's news, change anything again; "Publish now" or "Keep going to my menu" |

Also drawn: the windows (add a number, own voice, own question, review), the live page with its QR code, coming back later from Home, while photos are read, a photo that is too big or unreadable, and both ways without the AI reader.

**Not in setup:** stopping orders and "sold out today" (for a busy day); planned changes (later, from Home); sales, order history, customers and Wi-Fi sign-ups (empty at the start); page link, plan and QR look (set by NexTap); search text (background work, later); Telegram (later, optional); size chart (clothes shops only).

**Checked or still to check while building:**

- Voice: today one of three voices goes to the reader and shapes About, services and the main button. Mixing two voices and writing from the owner's own lines are small code changes to the same call. Titles, bottom words and messages would come from ready lines per voice.
- Suggested services, questions and reviews read from posts: whether the existing call can return them, so there is no new cost.
- Team: cashiers and waiters are added by name and PIN; helpers are invited by email. There is no invite by phone.
- Writing the café's name in the second language when no photo shows it.
- Reading colours from screenshots on the phone (no AI cost) without picking up the app's own white and blue.
- Menu photos: 25 was chosen; the code reads 20. Five more cost about half a US cent per new café, once.
- PDF upload, and no database change.
- Found while drawing: on the guest page an Arabic word at the bottom (the big footer word) is cut at its lower edge. The picture shows it whole. Fixed since (6ca511af).

## Part 2, your menu (approved)

The owner answered "nice" on 2026-12-26 after seeing the pictures, with no changes. Joining flavours into one item and suggesting sections were the owner's own requests.

The menu pieces in the pictures are drawn by the guest page's own renderer with a made-up menu. It reuses the built Products screen, product card, group window, category window and add window.

| Screen | One question | On it |
|---|---|---|
| 1 | Are these your sections? | Read from the menu photos; rename, order; suggested sections say which items move; add your own |
| 2 | One item, several flavours? | Joined families with each flavour's price, untick to keep apart, join others yourself |
| 3 | Check names and prices | One tab per section; unclear prices first; add an item; choose several (move, price, hide, delete). A row opens the product card |
| 4 | What can guests choose? | Groups per section, from the menu or suggested; the owner types every price; which items get them; add your own |
| 5 | Add photos of your items | By section, many at once; a big section in two upload groups, one switch makes them real sections. An unsure photo asks "which item is this?" |
| 6 | How long to make? | One time for each group of sections; an item that takes longer |
| End | Your menu is ready | The real menu; "Publish now" or "Keep going to orders" |

Also drawn: the windows, "as guests see it", while the menu is read, a page that is not clear, and both ways without the AI reader.

**New, to check before building** (not in today's code):

- Flavours joined without a press (today the owner taps to merge).
- Suggested sections, and which items move into them.
- Splitting a big section into upload groups.
- Choosing several items at once.
- Picking which items get a group of choices (today a group goes on the whole section).
- Ready lists of common café items for setup without the reader (fixed lists, no cost).
- Time choices stay as the code has them: 10, 15, 20, 25, 30, 45 minutes.

## Part 3, orders and people (approved)

The bill and checkout pieces in the pictures are the guest page's own, with a made-up menu. The screens are shorter versions of the built Ordering, Staff phones, checkout offers, Stamp card, Staff and Team screens. They use no AI.

| Screen | One question | On it |
|---|---|---|
| 1 | How do people get their order? | At a table, delivery, pick up (several); number of tables; delivery price or free; when orders are taken |
| 2 | What is added to the bill? | A real delivery bill; 14% tax **off to start** (the drawing shows it on), with its note; table service off (its note shows when turned on); which orders pay tax; currency |
| 3 | Where do new orders reach you? | The page's WhatsApp with the message that arrives; set up the counter phone; test ring; whether delivery and pick up ring too |
| 4 | When is an order ready? | The longest item plus extra minutes; the time when no item has one; when an order turns red; limits against fake orders |
| 5 | Give guests an offer? | Ideas from the menu with a money example, tick several, edit, make your own; give both or only the bigger one; the real bill |
| 6 | Reward your regulars? | Stamp card, stamps needed, what is free, the words at checkout, rules |
| 7 | Who works with you? | Cashiers, managers and waiters by name and PIN; helpers by email as Admin, Menu or Look only; who to trust with which |
| End | Your café is ready | What is done, what is left; "Publish now" or see the page first |
| Live | You are live | QR code, link, lessons |

Also drawn: chosen order times, table service, connecting the counter phone, changing and making an offer, stamp rules, adding a cashier or waiter, inviting a helper, and screen 3 on a plan without the ringing phone.

**By plan** (from the code): a ringing counter phone, one cashier and one manager from tier 3; stamps, more cashiers, waiter tables, more phones, order limits and late orders on tier 4. A smaller plan skips what it does not have.

**To check while building:**

- Offer ideas are fixed patterns filled from the menu, so no new cost.
- The counter phone is connected on that phone, by signing in there. There is no connect-by-QR, and the drawing shows none.
- Every value saves through the calls the built screens already use; no database change.

## What the owner asked for (2026-12-26)

Their words while planning. It replaces the earlier proposed flow and its two open choices.

- **Aim:** an owner alone, with no help, finishes in 15 to 20 minutes. The AI prepares; the owner checks, changes or skips. Every AI step also works without it. The owner can stop and come back.
- **Three parts, each ending at a checkpoint** that shows the real page so far with "Publish now" or "Keep going": 1 your page, 2 your menu, 3 photos and orders.
- **Colours** are suggested from the logo and from the social photos, even when they differ. The owner can still pick any other.
- **Social screenshots:** phones, place and the like are read from the bio; the owner can edit.
- **Words:** NexTap writes Arabic and English (no menu language question). It learns the writing style from the posts, shows a few voices to pick from, and keeps the picked one everywhere.
- **Also asked in setup:** button words, section titles, how the bottom of the page looks, and each button's WhatsApp message.
- **Numbers:** one main number is used everywhere; other numbers and links (a different WhatsApp, InstaPay, Vodafone Cash) are added beside it.
- **Menu (part 2):** the same dish in several flavours is one item with flavours; extras and categories are suggested when missing; a big category is split into smaller groups for uploading photos; preparation time is set per group.
- **Photos and orders (part 3):** an unsure photo is asked about ("this or that?", another item, or type it); offers and loyalty are explained with an example; delivery price; ringing for delivery and pickup; the 5 extra minutes are explained and can be changed.
- **Who works with you (part 3):** add the cashier, waiter and others, explaining who should be admin. Only what the plan includes. Check the Team, cashier and waiter code before drawing it.
- **Reuse (the owner):** setup takes the ideas and parts of the owner screens already built, shorter, so setup and app feel like one product. No full screen pasted in, no new pattern where one exists; add only what nothing covers.
- Search and AI-search text is background work for later.

Said in reply and not objected to (not an explicit pick): flavours join by themselves with a "Separate" button; 20 MB at most per photo; rare settings (announcement, questions) in a short list on Home; "Show me how" links where people may get stuck.


## Earlier notes (history)

### First round

- Start from option 3 of the first round, changed: never ask for the name or location twice, opening hours on the third screen, a larger preview of logo and cover, colour palettes by category with search and more to see.
- Opening hours: several days can be chosen at once.
- Style D, with a preview that can be enlarged and shows the café's own name, logo and cover.
- The whole page is easy to adjust: every step shows what NexTap chose, and the owner keeps it or edits it.

| Step | What the owner asked for |
|---|---|
| A Contact | Shown on the real page's buttons. Several phones, WhatsApp numbers or any other kind; main ones first, "Add more" shows all in order. Not crowded |
| B Services | As customers see them: turn the card over, see what the button does and the WhatsApp message. Services can be added |
| C Menu start | Option 1, plus PDF. Up to 25 photos, tips for good photos and no duplicates; say that product photos come later |
| D Menu check | Looks like the real page, with the item window, categories and "All". Add a category, move items, turn an item into an add-on |
| E Photos | After options and add-ons. Real product cards; see where each photo went, fix it, or mark it as an add-on or flavour |
| F Options | General options per category, untick items, edit and add; looks like the real window |
| G Offers | Option 1, as the customer sees it, with the item window; edit and add |
| H Cart | Option 1. Switch between delivery, on-site and pickup, see the offers, choose whether they add up, suggest opening offers |
| I Publish | Option 1, with a larger page |
| J Live | Option 1, with a printable QR code |

### Topics to include

Questions and answers, announcement, footer words and links, words for an empty cart, Add to contacts, order types, number of tables (tier 3 and up), loyalty (tier 4 only), learning to use every page, and every setting left to the owner, such as extra time on orders and time between stamps.

### The first drawing of part 1 was turned down (2026-12-26)

The owner gave it 3 out of 10. It felt rushed, things were missing (the questions section and the back of the service cards among them), and the screens were below the ones made together before. What they ask for:

- Related things close together, nothing competing, no big half-empty page.
- Several options can be ticked; every suggestion can be edited; "add my own" wherever options are offered, the tone of voice included.

### Today's setup, checked in the running app (2026-12-26)

A new café on the top plan, made the way the staff app makes one, local copy without the AI reader.

1. Sign-in opens setup in everyday Arabic: owner's name, logo, cover.
2. Name and area: both name boxes are empty, though NexTap already typed the name.
3. Opening hours and About. 4. Style, with a one-time confirm.
5. Contact: one long form. 6. Services: empty. 7. Page preview.
8. Menu: a spreadsheet, product photos by name, or "Open products", which leaves setup (only the phone's Back returns).
9. Photos, menu preview, choices, offers, cart: with no menu they are empty screens; cart still asks about tax and delivery.
10. Final preview, then Publish at the 15th screen. It is grey until there is a name and a phone or WhatsApp number, which nothing required earlier. "Later" leaves the page offline.

With the AI reader (plan 3 and up) the first screen also takes social screenshots and menu photos; the reading itself was not run.
