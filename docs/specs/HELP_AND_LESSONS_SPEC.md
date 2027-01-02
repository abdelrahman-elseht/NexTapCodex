# Help, lessons and page tours: spec and task list

Parent: [specs index](INDEX.md). Status: **design chosen by the owner on 2026-12-23; build approved, in progress.** Pictures: [docs/designs/help-and-lessons](../designs/help-and-lessons/INDEX.md).

Map: 1 Goal, 2 Owner decisions, 3 Screens, 4 How it is built, 5 Job list, 6 Nothing may be lost, 7 States, 8 Rules for agents, 9 Slices, 10 New UI hand-over, 11 Open points.

## 1. Goal

A person who never saw the app finds their job, sees it in pictures, and does it for real with the app showing where to tap. In scope: owners, team members, cashiers, waiters; English and Arabic; tiers 1 to 4. Out of scope: the setup wizard (`claude/uiux-refactoring` owns it; do not edit `apps/owner/screens/onboarding/`), the redesign of other screens, any database change.

## 2. Owner decisions (2026-12-23)

| Topic | Decision |
|---|---|
| Who taps | The owner, on real data. A lesson never taps, types, saves or publishes. |
| Locked features | Hidden. Each business sees only what its plan includes. |
| Page tour | Offered once per page; then a permanent "Show me this page" button. |
| Pictures | Made by a script, with arrow and ring, in both languages. |
| Left midway | Remembered on that phone; offers Continue or Stop. |
| Thing missing | Says so and offers the lesson that adds it, then returns. |
| Risky jobs | Warning that names the item and what is lost; the owner decides. |
| Help home | Pictures of the screens, then "I want to..." scenarios (1B + 1C). |
| Topic | One step at a time (2B). |
| Lesson | Dimmed page and bubble (3A) with a checklist bar at the bottom (3C). |
| Page tour look | Same as the lesson. |
| Save changes | The button changes in place: full width, turns at least 400 ms, then "Saved" or "Not saved. Try again". |
| Old guide | New build. The text of `j10-help-topics` is draft material only; every line is checked against today's app. |
| Contact NexTap | WhatsApp `https://wa.me/201004060919`, one shared constant. The Plan & usage WhatsApp button (`plan-usage.tsx`) uses it too; today it has no number and opens WhatsApp without a recipient (slice 3). |
| Look | The approved onboarding look and the ui-ux-refactoring skill's rules. |

## 3. Screens

**Help home** (route `help`, replaces `screens/help.tsx`): title, search, four screen pictures plus "See all screens", "I want to..." with five everyday jobs plus "See all jobs", common questions, Contact NexTap. Picking a screen shows its picture and its jobs in place. The four pictures and five jobs come from an ordered list; the first ones the business has are shown.

**Topic**: title, progress, step title, one line, picture, Back / Next step, "What can go wrong" on the step it belongs to, one related question, main button "Show me in the app", quiet Contact NexTap. Topics that cannot be a lesson (install on the Home Screen, blocked notifications) have no main button.

**Lesson**: start sheet with the step list; bubble beside the lit control holds the only instruction; the bar holds ticks, the current step's short name, the chevron for the full list and one X. Done sheet says what is true now. The bubble never covers the control, the bar or the field being typed in.

**Page tour**: same design, look only (taps on the page are blocked), Next and Back; the last button is Done. It is the main help of a page: the header has one help control, "Show me this page" (or a small "?"), and the first and last bubble have "Read the steps instead", to that page's jobs. With fewer than 2 parts on screen the control opens the jobs at once. Every side-menu screen has one, of 3 to 7 parts on screen in the order they stand; a full-screen page inside a route can have its own, from the "?" in its header (so far in Products: one product's page, adding a product, a category, an item's offer, Sold out today, menu times and its windows, when an item is served, and choices and extras). Closing such a window ends its tour, Escape ends the tour alone, and "Read the steps instead" asks first when something typed is not saved. A part this owner does not have (plan, permission, empty list, setting off) is skipped and the count covers only the parts present, so it can be fewer than 3. A screen that is only a locked card has no header, so no button and no tour (Loyalty and Products on tier 1). Every screen of the new café setup has one too, opened only by its "?" and never offered; setup has no written steps, so its tours do not lead to any. More and Your account also have a "?" with a tour alone.

**Cashier phone tour**: the "?" in its header lights the page on view (Orders, Stamps, More, Sold out today) one part at a time; the written steps are second ("Read the steps instead" in the first and last bubble). Never offered by itself; an order, Undo or "Time to start" hides it at once. "?" opens Help instead while one of these waits, and the Help pages have no "?". With loyalty off, the Stamps tour only says so.

**Example orders (cashier phone)**: "See example orders" in the last bubble of the Orders tour, and the first row of the cashier's Help, opens a list of cases under New, Making, Ready, Later and Problems. A case is the real open order with made-up data under a label that always shows ("Example, not a real order"), and its tour starts by itself; Done goes back to the list, where the case is ticked until the list is left. An example cannot be pressed, sends nothing and keeps nothing. A real order that rings or waits, Undo or "Time to start" closes it at once, and it cannot be opened meanwhile. Cases about stamps or late orders show only where the café has them on.

**Tour offer**: a small card ("New here? See this page in N steps", Show me / No thanks) when a screen is first opened on this phone, at most one per app opening, only with 2 or more parts; never over a lesson or tour, a window, a ringing or unconfirmed order, a save, a failure, loading or typing, nor in the setup wizard or cashier mode; none when storage is off. Afterwards "Show me this page" stays in the header; `#tour=<screen>` and `#tour` open it too.

Words: at most about 12 per step. "Only you see it" and "Guests see it now" are always said. "Guests see it now" appears only after the app confirms publishing. If other saved product changes exist, the publish step says they go live too.

## 4. How it is built

- **One source.** A topic's steps feed the document, the live lesson and the picture script, so the three cannot disagree. Data lives in `apps/owner/help/topics/<area>.ts`, English and Arabic side by side.
- **Markers.** Controls carry `data-help="<anchor>"`. The names are a typed list in `apps/owner/help/anchors.ts`. Lessons use only these names: never CSS classes, text or test ids. Adding a marker is the only change allowed on an existing screen, apart from the Save button and an outcome attribute (next line).
- **Step kinds.** `tap` (the control was pressed), `fill` (value changed and the field left), `see` (another marker appeared), `done` (a control's `data-help-state` became `saved` or `published`), `read` (Next). Failure states keep the step and show the app's own error.
- **Engine.** Pure state machine in `help/tour/engine.ts` (no React, no DOM), so it is tested without a browser. The on-screen host is one lazy chunk; nothing of Help is in the first download.
- **Visibility.** One function, `help/visible.ts`, from `plan-features.tsx`, the page's order settings and the person's grants. A failed read shows a topic too many rather than hiding a needed one.
- **Search.** On the phone, no server. Arabic letters are normalised (أإآ to ا, ة to ه, ى to ي, marks removed); each topic lists everyday words ("سعر", "فلوس", "price", "cost").
- **Memory.** Resume (per business and page) and "tour offered" (per phone) live in `localStorage`, with a version; nothing about guests or products' content is stored. Storage off means no resume, no error.
- **Pictures.** `scripts/help-shots.mjs` walks each lesson on a demo business in both languages, draws the arrow and ring from the marker's own position, and writes small WebP files with fixed sizes. Steps that look the same share one picture (a menu item, a window's Done or Close, the same control). Cashier-phone and waiter-page documents have none. Not in the precache list; loaded only when shown. A missing picture shows the step without a hole.
- **Accessibility.** Focus moves to the bubble and back to the control; Escape closes; steps are announced politely; targets at least 44 px; reduced motion respected; works at 320 px and with large text.

**Guard tests** (what stops drift): every marker used by a step exists in the owner app's source exactly once per screen; every topic has both languages with the same number of steps; every topic shown to a tier uses only features of that tier; every navigation screen has a tour; every job in section 5 has a topic.

## 5. Job list

Tier is the lowest plan. R = risky (warning step). D = document only, no live lesson.

**Menu (Products), tier 2:** change a price; add a product; change a name or description; change a photo; mark sold out today (live at once); hide an item; delete an item R; copy an item; change the order; move to another category; sizes, extras and choices; sold out for one choice; add facts and tags; add a category; rename or reorder categories; delete a category R; publish products.

**Offers, tier 2:** make an offer; change an offer; plan an offer for later; end an offer R (ends at once, the app does not ask).

**Page, tier 1:** business name and area; logo; cover photo; opening hours; closed today or special dates; contact buttons; WhatsApp number; directions and reviews links; services and cards; gallery photos; common questions; payment methods; branches; button texts and messages; hide or reorder a section; choose the page style (once only) R; see it as a guest; publish the whole page.

**Orders settings, by page type and plan:** order types; delivery fee, tax, service and currency; number of tables.

**Sharing and Wi-Fi, tier 1:** share my link; print or download my QR; set up guest Wi-Fi; ask visitors for details (when NexTap turned it on); see and download Wi-Fi sign-ups; delete a sign-up R; ask for a new page link.

**Planned changes, tier 1:** plan hours, closing dates or an announcement; edit; cancel R.

**Photos, tier 1:** find a photo; delete an unused photo R.

**Orders, pages that run in store:** connect this phone; allow notifications D; test the ring; counter mode; remove a phone R; order history; download the CSV; clear history R.

**Cashiers and waiters:** add a cashier or waiter; change a PIN; turn a person off or on R (there is no delete); set a waiter's tables; turn on cashier mode R; make a staff phone; turn a counter phone off. Tier 3 has one cashier and one manager; tier 4 has more.

**Loyalty, tier 4:** set up stamps; free item; minimum order; wait and daily limits; group orders; fix a guest's stamps; remove a guest R; turn stamps off R.

**Team, stats and plan:** invite a team member; choose what they can do; resend or withdraw an invitation; read the stats (tier 3); plan and usage; ask to change the plan; switch business or page; change the language; sign out; update the app; put the app on the Home Screen D.

**Cashier phone:** sign in with a PIN; a new order arrives; confirm; ignore a fake order R; ready, tell the guest; cancel a confirmed order R; stamp by number; scan a free-item code; undo a stamp; new guest; change a guest's name; keep the ring on; sign out; leave cashier mode. A signed-in cashier or waiter opens them from "Help" on the cashier screen (`/owner/help`); it lists only these topics, and no contact or owner link. Live lessons: stamp by number, change a name, keep the ring on; the rest are documents (order jobs always, so a lesson never covers an order). While an order waits or is open, a lesson is not drawn and continues afterwards. A waiter sees what a cashier sees; only a manager sees "leave cashier mode".

**Waiter page, tier 2:** scan an order code; read the order; hand it to the cashier; mark it done; camera blocked D. Their words live in the waiter page's own file (`profile-assets/waiter-help.js`), not in the owner app's topics, so the guard tests for owner topics do not read them (`tests/unit/site-waiter-help.test.ts` does). They show there as documents; Since 2027-01-02 a page tour comes first, as on the cashier phone, and "Read the steps instead" opens these documents. Each window (scan, code, Remove, cashier number) has its own help button and is explained inside it; an order the camera reads closes the window, the tour and the documents. Help asked for before a window opened never opens over it.

**Common questions:** why guests still see the old price; why the phone did not ring; why I got no notification; why the guest got no stamp; why an item is missing from the menu; why a button is not there (plan or permission); where old orders went; whether a cashier can change prices; how to bring something back; what only NexTap can do.

Changed facts found while building are corrected here in the same change.

## 6. Nothing may be lost

| Today | New place |
|---|---|
| 13 topics of `help/content.ts` | Same facts in the new topics |
| Cashier / Owner switch | Cashier topics on the cashier phone; owners find them under Orders and cashiers |
| `#cashier`, `#owner`, `#<topic id>` links | Still open the right place |
| "How to do this" in page headers | "Read the steps instead" in the page tour, opens the screen's jobs |
| Per-phone steps (iPhone, Android, Samsung, computer) | Topic steps, the person's own device first |
| Optional video per topic | Kept in the data |
| Topics hidden by plan | `help/visible.ts` |
| Careful and Tip lines | "What can go wrong" on its step |

## 7. States to build and check

Help: loading, offline, no result (offers Contact NexTap), no picture, long Arabic and English names. Lesson: control off screen, in a closed row, in a sheet or menu, disabled, missing, moved while shown; keyboard open; phone turned; slow save; failed save; publish refused; session ended; no permission; two tabs; reload; page left midway; page with 0 and 100 products; language changed midway; owner taps elsewhere; counter ring or order arrives during a lesson (the lesson gives way to the order). Risky step: owner says no.

## 8. Rules for agents

- Read this file's section for your slice, the named paths, and AGENTS.md. Do not reread everything.
- Stay inside your slice's files. Do not change behaviour, layout or words of existing screens. Found a bug? Report it, do not fix it.
- No limit, budget or test is raised, skipped or weakened. No new dependency without the owner's yes.
- New folders get an `INDEX.md`; changed facts update the matching INDEX, CODEBOOK or known-issues entry in the same change. Before chasing a failure, read `docs/known-issues/INDEX.md`.
- Sonnet (high) codes; Haiku (high) reads, runs tests and uses the browser; the orchestrator reviews every diff, reruns the checks and commits. At most three agents at once, one Playwright run at a time, a new agent per slice (about 20 minutes).

## 9. Slices

Each is done only when its checks pass, the orchestrator has read the diff, and Haiku has done the job by hand in the browser in English and Arabic at 390x844 and 320x640.

| # | Slice | Done when |
|---|---|---|
| 1 | Types, markers, engine, on-screen host, "Change a price" lesson | Lesson changes and publishes a real price in the local app; engine tests cover every step kind, resume, missing item, failure |
| 2 | Save changes button changes in place (Products) | Spinner at least 400 ms, Saved, failed keeps the text; nothing around it moves; no double save |
| 3 | Help home, topic page, search, visibility, contact | Tiers 1 to 4 and a team member each see only theirs; old links work |
| 4 | Picture script and first pictures | One command remakes all pictures; arrows sit on their controls |
| 5 | Menu and offers | All jobs in section 5 for this area |
| 6 | Page, photos, planned changes, sharing, Wi-Fi | Same |
| 7 | Orders, cashiers and waiters settings, loyalty, team, stats, plan | Same |
| 8 | Cashier phone | Works while the phone is locked to cashier mode; an order always wins over a lesson |
| 9 | Waiter page | Loads only when asked for; no guest or waiter size limit raised. Built 2026-12-23: a Help button in the page header fetches `profile-assets/waiter-help.js` (five topics, the camera one by phone); documents only, no live lesson. 2027-01-02: the same file holds the page tour (every state of the page and its windows); no new file or request |
| 10 | Page tours for every screen, offer once | Guard test: every navigation screen has one |
| 11 | Full check | `check:all`, build, bundle budget, end-to-end run, accessibility, 3G opening of Help, INDEX files, this status line |

Status 2026-12-24: slices 1 to 10 are built. Slice 11: every step of `check:all`, the build and budgets pass; end to end, nothing fails that did not fail before this work, and seven old owner specs were brought up to date. Still open: the "Show me this page" row on Pages takes 52 px from the preview (icon proposed, waits for the owner's yes; `owner-photo-crop` desktop fails until then); real iPhone and Android, screen reader, reduced motion and 3G opening of Help are not checked.

Owner review: after slice 4 (real screenshots of the first lesson and Help), then after slice 10. Slices 5 to 7 may run side by side because each owns its own topic file and screens.

## 10. For the later new UI

Keep each `data-help` marker on the control that does the same job, and `data-help-state` on Save and Publish. Run the guard tests: they list every marker that is missing. If a job's order of steps changed, change its topic. Run the picture script. Restyle the bubble, bar and Help pages freely; their words and logic do not live in the styling.

## 11. Open points

- Arabic wording (owner, 2026-12-25, K-3): formal and simple Arabic in Help and lessons, as in the app, quoting button names exactly as shown. Topics not yet rewritten are still in Egyptian Arabic.

## 12. Screens the lessons touch (owner decision 2026-12-23)

- The screens are not redesigned in this work. Only what misleads the owner or blocks a lesson is fixed.
- **Any visible change is shown to the owner as a picture first, and built only after their yes.** A fix that changes no look (a wrong state, a lost answer) needs no picture.
- Everything else a lesson writer notices goes in the list below, for the redesign that follows Help, one screen at a time from drawn options.

| Screen | Problem | Handling |
|---|---|---|
| Products | Names squeezed to a few letters per line on phones | Done 2026-12-23: option 3, name on its own line and one quiet line; the code moved inside the opened product |
| Products | Delete message names the product code, not its name | Done 2026-12-23: option 1, the name is in the question |
| Products | A sold out product looks available after Save changes (the PUT answer has no `soldOutUntilUtc`) | Done 2026-12-23: no look change, the screen keeps what it knows |
| Offers | End offer asks nothing before it ends | Done 2026-12-23: option 1, the card asks first |
| Products | Add product clears what was typed while its save ran | Later |
| Products | Long form in one column; Save changes far below the price | Redesign list |
| Products | At 200% text the page scrolls sideways; Save works while a photo is still uploading | Redesign list |
| Pages | On phones the Page template card takes more than half the screen even after the template is chosen, and leaves the preview little room; at 320x640 the preview is pushed off the screen. Before a template is chosen the preview is almost empty on any size | Redesign list |
| Pages | The preview's Edit pill covers the part's toolbar, and the contact and Wi-Fi pills overlap; on a computer, dragging the preview opens a card; the screen may open slightly scrolled | Redesign list |
| Pages, offers | An offer made here ends by itself after 7 days and nothing says so: show its end date | Redesign list |
| Pages | The name window's lesson bubble hides the "Business name" label at 390 wide | Redesign list |
| Loyalty | Settings that travel with any publish are not marked (also palette, template, logo and cover, Wi-Fi form) | Redesign list |
| Pager devices | Turn off cashier mode asks nothing and opens the full owner app | Redesign list |
| Cashier phone | It loads its state again when its address changes, so offline shows "No connection" | Redesign list |
| People & access | "1 kinds of access on this page"; Order history has "1 orders" the same way | Redesign list |
| Waiter page | A refused camera wipes typed text; one invalid `font` line in `waiter-page.ts`; Arabic says «الضيف» where the owner app says «العميل» | Redesign list |
| Setup (onboarding work) | The Home setup card says «للزباين»; the word agreed for the owner app is «العملاء» | Redesign list |
| Loyalty | "Program saved." hid that the page changes only on publish; the only manager could be turned off with no word | Done 2026-12-24: both lines, owner's yes on pictures |
| Side menu | A second "Help" opened an email | Done 2026-12-24: Contact NexTap, on WhatsApp |

## 13. Publish once (owner decision 2026-12-23)

- Seeing what guests will see never needs a publish. The owner changes everything, looks at the preview, then publishes once. No change publishes by itself to save the owner a tap; ending an offer and "Sold out today" stay immediate as today.
- Adding or editing an offer reaches guests only with the next publish, and the preview already shows it. Done 2026-12-23 (picture E, option 3): the Offers window stays open with "Guests don't see it yet. Publish when you're ready." and "Show me the Publish button", which closes it and rings Publish. An offer that starts later has no line; its card says "Starts by itself on 30 Dec" in the page's time zone (never published page: "Starts on 30 Dec. Guests see it once your page is published.").
- A lesson's publish step asks "Publish now?" with "Not yet, I have more changes" in the bubble; the second ends the lesson with "Saved. Only you see it", the step unticked. Done 2026-12-23 (picture D, option 1) for every topic step with a `later` line. The lit button stays the only way to publish.
- Planned things bring only themselves (done 2026-12-23): a schedule's start or end, Publish schedule in Planned changes (weekly hours, or anything that starts now), sold out, a cancel, a tier change and the bot carry what guests already see plus that one change, on a page that is online. An offer saved in the page editor still waits for the owner's Publish, and Planned changes shows it as "Waiting for Publish", not "Live".
- Only the owner's own publish puts a page online the first time (done 2026-12-23): before that, schedules start and end without publishing, and saving weekly hours says guests see them once the page is published.
- Redesign list: "Publish products" and the page's Publish are two buttons; an owner who changed both publishes twice.
