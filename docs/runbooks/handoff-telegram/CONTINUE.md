# Continue: the Telegram bot as the owner's assistant

Written 2027-01-01. Paste this into a new cloud session on this repository, or tell it to read this file.

## Continue here (2027-01-02)

Everything below is pushed to the branch and **not on staging**. Since 2027-01-02 the work is split into threads on this one branch; each works in its own copy, rebases and reruns its own tests before a push, and never force pushes.

| Part | State |
|---|---|
| Sales questions, loyalty, checkout offers, special menus, hours, closed today, announcements, gifts in a shared cart | Built and checked (State below) |
| Daily report at midnight, changed or stopped by message | Built; the figures match hand sums |
| Three alerts, each with its own switch: an order waiting 5 minutes, orders still stopped, what ends tomorrow (with a button to extend) | Built |
| A daily limit of AI calls for each cafe: 300 decision, 40 text; buttons and fixed patterns still work after it | Built (`bot/ai-limit.ts`) |
| Special menus: own button, help topic, onboarding line; "Use again" revives an ended one | Built; "Use again" not tried in a browser |
| The cashier's open order (job 8) | Built, see below |
| Connect Telegram (job 7) | Built, see "Job 7" |
| Offers on one item or a meal, with days, hours or an end; offers the bot suggests with their reason | Built, see "Offers" |
| The report page | Built, see "The report page, as built" |
| The customer's order code button; on-page lessons on every page; owner screens check | In work in other threads |

**Left, in this order:**
1. The parts above still in work.
2. One complete check, once, after every part is pushed: `npm run check:all`, the full tests, **every** browser journey, the production build. On a cloud machine set `PLAYWRIGHT_BROWSERS_PATH` for the unit tests too, or the ones that open a browser fail at launch.
3. **Ask first**, costs a little: one run of real Egyptian messages on the live decision and text models, for all jobs together. Include "كام واحد كسب هدية النهارده", which must not be read as a settings request, plain price messages, and "نعمل عرض على اللاتيه".
4. **Ask first:** merge, staging, then the test cafe with a short list of things to try. Back the cafe up before. Migrations 0065 and 0066 go first, then the staff Worker and the owner app, then the guest pages. The staff Worker needs the bot's token too: its clock and the order book send the report and the alerts.

Visible choices, to tell the user: orders stopped for 3 hours are mentioned from 10:00 and what ends tomorrow at 18:00, one alert message a day besides the report and waiting orders; a booked order never starts the 5-minute alert; "يوم الجمعة" for a weekly offer means every Friday; "yesterday" under an old report answers for the day of the tap.

Known limits: one network gets 15 card reads a minute, past that a friend's used gift may show only when the order is sent. The AI calls of onboarding have no count limit. "منيو" or "قائمة" in the owner app is still the user's choice. Still to check: a real phone scanning the larger shared cart code.

### Offers (jobs 3a and 3b)

- One item (a percent or a new price) or a meal, with days, hours or an end; any offer is ended from one list. One stretch of time is a `page_schedules` row; repeating days or hours are a checkout offer (buy 0, get 0), in the cart only.
- Suggestions come with reasons from the sales (`domain/offer-ideas.ts`), a button each, made only after yes, with Undo.
- A condition the bot cannot keep, or a word it does not know, never makes a wider offer or a lasting price change (`bot/offer-guard.ts`).
- An old button after an idle hour gets one line, not silence (`loadSession` returns `forgotten`).
- Not checked: in the browser the offers were saved through the owner routes, not by the bot.

### The report page, as built (job 6)

- Page `apps/owner/report/` at `/report/`; server `routes/telegram-report.ts` and `bot/report-page.ts`. A summary, then Sales, Lost, Late, Busy and Customers, for one of 14 days, 7 or 30 days, in both languages. Its numbers are the Sales page's and the bot's. No customer's name or number leaves the server. An opening makes 16 database reads; no migration.
- Night ideas (`bot/report-idea*.ts`): after the daily reports of a run, one text call for a cafe and day words up to 3 ideas from counted facts; code checks them, writes the money and keeps them in LOOKUP_CACHE. Ready-made advice is the fallback. $0.00004 to $0.00007 a call, measured on made-up days. Only when the models are on.
- At release, `/report/` goes out together with the bot's button, and both Workers need `OWNER_INVITATION_URL_TEMPLATE`.
- Not checked: the real Telegram, a real phone, Telegram Web's frame, a deployed Worker, the app screens behind the page's buttons (only their addresses).

### The cashier's open order (job 8)

Chosen by the user on 2027-01-02. Code: `apps/owner/screens/counter/orders/` (its `INDEX.md` lists the order of the parts).
- NexTap orders have **no number**: a second numbering beside the cafe's own confuses staff. The heading copies "Ahmed, Table 5", "Pickup, Ahmed 482" (last digits of the phone), or a delivery's name, phone and address.
- A delivery's or pickup's details stand above the items. They, each item and the one discount have a copy button. The discount is before service and tax; where it is not exactly known there is no button.
- One black button in each state, none in Later. The gift row shows only when the customer has a gift, and names it. WhatsApp shows once in Ready.
- Staff never read "POS": "your system", «السيستم عندك». The line after copying says what was copied and where to paste it.

## Goal

The Telegram bot becomes an assistant, so a cafe owner can run the day without opening the website: ask about sales, make and suggest offers, change loyalty, menu times, opening hours, close for today and post announcements. Finish the main functions first. Connecting Telegram came last.

## How to work

- **You are the orchestrator and verifier. You write no code.** You give each agent one exact goal, then check its evidence against that goal, against regression and against drift. Builder: Opus 5.6, medium effort (the user's change on 2027-01-01; it was Sonnet, high). Tests, reading and browser use: Haiku, high effort, never edits code.
- One job for each agent, on average 30 minutes and never over 45, then a new agent; a small job may continue with the same one. Split a large job first, so that no agent reaches context compaction. Up to three builders at once on separate parts, each in its own copy, with tests in parallel (the user, 2027-01-02). No test run twice without a reason.
- Save tokens: an agent reads only the files its brief names; the same agent continues a small follow-up; only the tests around a change, once; the full suite once, at the end; reports under 200 words.
- Agents never commit. Check each job alone in a clean copy (`git worktree` in the scratchpad, `node_modules` linked, only that job's files copied): types, lint, architecture, file-budget, docs, encoding, customer-view and the related tests. Commit there, then push. This keeps two jobs in one folder apart. Read the code that writes money or saved data yourself.
- A job is done when it was tried the way its user meets it: a bot job by messages through the bot, a guest or owner screen in a browser. Say plainly what was not checked.
- In the cloud container, when Playwright misses its browser or ffmpeg version, link the missing version's folder in `/opt/pw-browsers` to the installed one. Never run `playwright install`.
- Near the 5-hour usage limit, stop and update this file. An agent that the limit stopped is resumed with a message, never started again.
- Branch: `claude/beautiful-cannon-uha1a6`, pushed after each checked job. No pull request unless asked.
- **Ask first:** a merge to `release/staging` or `main`, any staging change or deploy, raising a size limit, anything that costs money, or a clash between this plan and the code that changes what a user sees.
- Reply in English, even to Arabic. After each job: a few short lines with the result, the evidence, what was not checked and what is next. Size as small, medium or large, never days.
- The repository is public: no secrets, no personal data. Never put `[loadtest` in a commit message: it starts a paid run.
- Playwright journeys are written for the phone size: use `--project mobile-chromium`; on desktop they are all skipped. Only one run at a time.

## The design rule

Mostly code and the decision model; the text model (LLM) only where new words must be written. This limits made-up answers, prompt injection, mistakes and cost.

1. **Code** first: fixed patterns (Egyptian Arabic and English), numbers, dates, all sums, all replies.
2. **Decision model** next: it chooses only from closed lists (what is asked, period, item, section, offer type). Not sure: buttons, never a guess.
3. **Text model** last, for new wording only (an announcement, the other language's name), after the guard, shown before use. It never sees or writes a figure.
4. Every change shows exactly what will change, waits for yes, goes through the same domain functions, `botMay` checks and plan limits as the owner app, and has Undo.
5. Names of items and offers are data, never instructions. A message the guard refuses gets no answer.
6. Same quality approach as the AI onboarding: measured on real Egyptian messages before it goes live. The user was asked for 20 to 30 real ones.

## State

- Branch `claude/beautiful-cannon-uha1a6`. Pull request 75 (orders and cashier) is merged and on staging. Everything after it is **not** on staging.
- **Job 1 is built, reviewed and merged into the branch**: sales, "profit" answered as sales, best sellers, not sold, busy hours, hours without orders, running offers, most used offers; today, yesterday, 7 and 30 days. Files `bot/report-*.ts`; tests `tests/integration/phase1-telegram-bot-questions.test.ts`. The text model is never used. Orders and money are tested equal to the Sales page's; items and hours use its rules but were not compared with it directly.
- Full check (`npm run check:all`): types, lint and the other static checks passed. The full test run (`npm test`) passed on 2027-01-01: 5786 passed, 1 skipped. No need to repeat it before new code. It needs a Playwright browser, or the browser tests fail at launch.
- **Job 1, still to do:**
  1. Done on 2027-01-01: the missing tests, and two fixes they found (quiet hours over midnight, meal money in two currencies; the Sales page still adds currencies: `docs/known-issues/telegram-meal-money-currencies.md`).
  2. Not done, and it costs a little money, so ask first: a try on the live decision model. The new wording of the `analytics` intent and the second question were only tested with a fake model.
  3. Known limits: no figure for one item or one offer; offers on a single item are not counted as used; a message that mixes a change and a question still goes to the text model's splitter.
- **Job 2 is built**: the loyalty settings (friends' stamps, stamps needed, a percent prize, the wait between stamps, the smallest order) seen and changed by message, several as one change, shown old then new before yes, with Undo. Files `bot/loyalty*.ts`; tests `tests/integration/phase1-telegram-bot-loyalty.test.ts`. In the app only: other prizes, turning loyalty on or off, one customer's stamps. The closed question and the new wording of the `loyalty` intent were not tried on the live decision model.
- **Job 3a is built for checkout offers** (buy N get M free, a percent off the order): made and ended by message, shown in full before yes, with Undo. Files `bot/offer-*.ts`, `bot/offers.ts`; `bot/confirmed-change.ts` is the shared write, publish and Undo for the next jobs. Offers on one item or a meal, and days, hours or an end: "Offers" at the top. Not tried on the live decision model.
- `bot/commands.ts` has about 298 lines; over 300 it needs an entry in the file budget. Put new work in new files.
- The AI onboarding is on staging with its latest changes (checked in git on 2027-01-01; not run live that day, and whether the AI key is set there is not checked).
- Job 4, special menus, on 2027-01-01: the rule (`domain/menu-times.ts`, `only`) and making, seeing, ending, using again and changing one by message (`bot/special-menu*.ts`) are built, with Undo; deleting for good is the app's. An ended menu is a last date in the past (one cancelled before it started loses its dates); a weekly one skipped once is a `skip-` time that `stops` it. The owner app (`apps/owner/screens/catalog/menu-times/menu*.ts*`, `what-runs.tsx`) makes, shows, changes, ends, leaves out, brings back and uses again the same menus through the same `domain/special-menu-*.ts` functions. The user was sent pictures of its screens on 2027-01-01. The live decision model has not tried the `special_menu` intent or the `menus` and `which_menu` questions.
- **Job 5 is built.** Opening hours and closed today: the hours seen and changed by message for some week days or one date, closed for today only, orders stopped for 30 minutes, today or until turned on, and opened again, all shown before yes, with Undo. Files `bot/hours*.ts`, `bot/order-stop-chat.ts`, `domain/opening-hours-edit.ts`; tests `tests/integration/phase1-telegram-bot-hours.test.ts`. Hours are the fields the app's hours screen saves, changed in the draft and the live copy, with one publish; stops are read live, with none. Left to the app: a range of special dates, timed schedules, one order type's own times. Not tried on the live decision model (the `hours` and `closed_today` intent lines changed).
- **Announcements (job 5) are built**: posted, seen and removed by message, with an end or until removed, shown in both languages before yes, with Undo. Files `bot/announcement*.ts`, `bot/openrouter-announcement.ts`, `domain/page-announcement.ts`; tests `tests/integration/phase1-telegram-bot-announcement.test.ts` and `tests/unit/telegram-announcement-read.test.ts`. First use of the text model for wording: its text is dropped when it holds a number, price, offer or day the owner did not say. A planned announcement with both languages now shows each page its own (`domain/schedule-effects.ts`). Left to the app: one that starts later. Not tried on the live models (the guard question and the `announcement` intent line changed, and the `bot.announcement` prompt is new).

## Jobs, in order

| # | Job | Size | Start from |
|---|---|---|---|
| 1 | Questions on sales and offers: missing tests and a live try | Small | State above |
| 2 | Loyalty settings | Medium | `domain/loyalty-program-save.ts`, `domain/loyalty-gift.ts`, the PUT in `routes/owner-loyalty.ts` |
| 3a | Offers the owner asks for; end an offer | Medium to large | `domain/order-deals.ts` (`buy_get`, `order_off`), `domain/schedules.ts`, `domain/schedule-offers.ts` |
| 3b | Offers the bot suggests, each with its reason from the sales, made only after yes | Medium | `domain/order-advice.ts`, `apps/owner/order-history/advice/` |
| 4 | Menu times and one-day menus | Medium | `domain/menu-times.ts`, `domain/catalog-menu-times.ts`, `public/profile-assets/site/menu-times.js` |
| 5 | Opening hours, closed today, announcements | Medium | `domain/schedules.ts`, `domain/order-stops.ts` |
| 6 | Report, alerts and the report page: built | Large | `bot/notice*.ts`, `bot/daily-report*.ts`, `bot/alerts.ts` |
| 7 | Connect Telegram: built | Medium | "Job 7" below |

Paths in `domain/`, `routes/` and `public/` are under `workers/phase1-foundation/` (`src/` for the first two).

Job 6 and the guided menu below were asked for by the user on 2027-01-01; the extra ideas are proposals with no answer yet.

## What the owner says, and what must happen

Use these as test messages.

| Message or wish | Result |
|---|---|
| "احنا بقينا كام النهارده" | Orders and sales so far today |
| "ايه مكسبنا النهارده" | The sales, with one line that this is not net profit: costs are not known |
| "ايه الحاجات اللي باعت كتير النهارده" | Best sellers |
| "ايه اللي ما باعش" | Visible items with no sales |
| "ايه الفترات اللي ما كانش فيها اوردرات" / "اللي كان فيها اكتر" | Hours without orders, inside opening hours; busiest hours |
| "عندك اقتراح لاوفرات ممكن نعملها" | Suggested offers with reasons (job 3b) |
| Cappuccino becomes 150 instead of 145 | Works today |
| Buy 2 cappuccinos, get 1 croissant free | A `buy_get` offer, confirmed first |
| Stamps for friends too, not only the sender | `group_stamps` = `members` |
| Collect 5, the prize is 20% off | `stampsNeeded` 5 and a gift. Not checked: whether a gift can be 20% off the whole order, or only off items |
| One day between stamps | `cooldownMinutes` 1440 |
| A stamp needs an order of at least 250 EGP | `minOrderMinor` 25000 |
| Breakfast tomorrow from one hour to another | That date only, then the usual hours return |
| Cappuccino, a Breakfast item, all day today | A time for today's date only, all day, added to the item; it stays in Breakfast and goes back by itself. The rule allows this now |
| A special Friday menu with certain items | See below; the bot leads, category by category |
| "عايزك كل يوم الساعة 9 بالليل تجيب لي تقرير باللي حصل النهاردة" | A daily report at 21:00 on the cafe's clock (job 6) |

**The Friday menu (job 4).** On that day only the named items or sections can be ordered; everything else is off and returns at the start of Saturday. A menu time can already stop other named times on its dates (`stops`), but it cannot stop items served all day, so one addition is needed: "only this menu". It goes in the one shared rule that the phone and the server both use, with the same test cases. The bot asks whether it is this Friday only or every Friday, and shows the list before yes. Proposed to the user, no objection so far: a cafe open past midnight keeps the Friday menu until it closes.

**Special menus (asked for by the user on 2027-01-01, part of job 4, tier 3).** A menu for chosen week days (Saturday; Sunday to Wednesday; the weekend), for Ramadan, for Eid. It must be very simple, for someone who is not an expert, and work the same in the bot and in the owner app.

- One menu, never copies of it: a special menu is a menu time (name, days or dates, hours) that items and sections follow. Days, dates, hours and `stops` already exist (`domain/menu-times.ts`). The same item keeps one price, photo and text everywhere.
- Missing: "only this menu" (above); ready-made starts (week days, weekend, Ramadan, Eid, breakfast, one day); the bot's conversation; "use it again" for one that ended.
- Archive: nothing to copy or store. A dated menu that ended stays saved and off, and is used again with new dates.
- Ramadan and Eid: code proposes the dates from the calendar, the owner confirms or moves them by a day, since the moon decides.
- **Schedule and override (the user's rule, 2027-01-01).** Menus are scheduled in layers, and the most specific one wins: the weekly schedule (Sunday to Wednesday, the weekend), then a period (all Ramadan), then a shorter period inside it (the last ten days), then one day (next Friday only). When the upper one ends, the one below it returns by itself. Nothing below is edited or lost.
- By dates: the shorter dated menu wins. Two of the same length on one day: the owner is asked which, never decided in silence.
- Any name and any dates: the ready-made starts (Ramadan, the last ten days, both Eids, Christmas on 25 December or 7 January) only fill in the name and dates, and all of it can be changed.
- "Change only next Friday": starts from what would run that day, the owner ticks items on or off, and it is saved as that day's override. Ending an override early brings the one below back at once.
- "What runs when": the bot and the owner app list the coming days with the menu of each, and say before yes what the new one replaces and when the other returns.
- Cost: no AI with buttons, no republish when a menu starts or ends, a few KB in the saved menu.
- Not in it: another price for the same item on some days. Ask the user before building that.
- Order of work: (1) the "only this menu" rule, phone and server, with the same test cases; (2) the bot: make, show, end, use again, Undo; (3) the owner app: the ready-made starts on the existing menu times screen; (4) onboarding: one optional line at the end that leads there, no new step.
- Ideas proposed, no answer yet: dish of the day for each week day; a fasting menu; iftar and suhoor as two times inside Ramadan; happy hour.

**Cost and safety of special menus: each one is a requirement with a test.**

- A menu that starts or ends causes no publish and no database write. One confirmed change is one publish at most; ticks live in the chat's state only.
- An order makes no more database calls than today (count them in a test). A page without special menus comes out byte for byte as before.
- A menu that ended long ago is left out of the published page, and items that follow only that menu stay off. They must never become "all day", which is what an unknown time means to the shared rule today.
- A page left open over a switch: the server judges the order again. Sold out, Hidden and Stop orders always win.

**Last step, asked for by the user on 2027-01-01: the test cafe on staging, when all jobs are finished.** One cafe where the user tries everything as owner and as guest, with a short list of what to try: breakfast and lunch times; a weekday and a weekend menu; a Ramadan menu with the last ten days over it; a one-day override; at least one special menu that is on during the try; offers made and ended by the bot; loyalty with stamps for friends, tried with a shared cart by several phones; the daily report. Ask for a yes right before the merge to staging and the deploy.

**The cashier's open order (job 8, asked for by the user on 2027-01-01; after job 7, before the test cafe).**

- "Use customer's gift": today it shows on every order with an id while loyalty is on (`screens/counter/orders/new-order.tsx` and `made-order.tsx`, `gift-panel.tsx` in `apps/owner/`), with or without a gift. Show it only when the order's customer has a ready gift that this order can take. No gift, no button and no empty space. Find a way that adds no database call to the cashier's refresh, and measure it.
- It is a secondary action: after the items, quiet, naming the gift ("Has a gift: ..."). Confirm stays the only main action. A cashier must never think that it has to be pressed.
- Copy beside each item: one tap copies the item's name alone, without the quantity, size or price, ready to paste in the cafe's POS, with a short "Copied" on that row. The name is the one in the menu. Large enough for a finger, and never confused with Confirm. Sizes and choices stay readable next to it.
- Discounts in the cafe's POS: the cashier enters them there by hand. Help with one figure only: everything taken off this order (offers and gifts) as one amount to copy, beside the final total to compare with. No connection to a POS, and no instructions for a given one.
- Design it with the user's own UI/UX skill, and show the user a picture before it is built. Browser tests at the phone and the tablet size, Arabic and English.

**Menu times rules that stay:** a cafe without menu times looks and behaves as it does today. Nothing republishes when a time starts or ends. The cafe's clock, never the guest's. Sold out, Hidden and Stop orders always win. Every text in English and Arabic.

## Gifts in a shared cart (job 2b, the user's rule on 2027-01-01)

**The rule:** one person who orders everything uses their gift on the whole order. In a shared cart each person's gift applies only to that person's own items, never to a friend's.

Before part 1, read in the code on 2027-01-01: an order held one gift, the one of the phone that sends it, and it applied to the whole shared cart, friends' items too (`domain/gift-pricing.ts` `withGift`, `domain/loyalty-gift-order.ts`, the guest's copy `site/gift.js`). A friend's gift cannot be used in that order, and a cashier cannot add a gift to a group order (`group_order`). So two gifts never add up today.

1. Built on 2027-01-01, not released (`own` on an order: the sender's units of each line; the formula is `ownPart` in `domain/gift-pricing.ts`): the sender's gift counts the sender's own items only (percent, free item, "buy and get", its smallest order and its cap). The phone and the server stay equal to the minor unit. An order by one person gives the same amounts as today.
   The shape of part 2 (server side built on 2027-01-01, not released; no D1 migration and no order book schema change):
   - Wire: `gift` and `own` stay the sender's. Friends' gifts come beside them, on both routes: `friendGifts: [{ code, own }]`, `own` as the sender's (units of each line), at most `MAX_GROUP_MEMBERS`. The units of all people never exceed the line. An order without `friendGifts` is as before.
   - Storage: the same `order_book.gift` JSON. One gift on the order is written as before (`f: 1` when it is a friend's). With more, the first is the same object and the others are in `more` ({c, g, u, m, n, f, d, s}), each with its own end `s`; `x` is the sale without any gift and `b` what service and tax are worked out from, so the total is known when only some are lost.
   - Money, two gifts or more (`withGifts` in `domain/gift-pricing.ts`): the offers are worked out once on the whole cart; each gift takes off only its person's part of what they leave; service and tax once, at the end. With one gift that takes something off, the one-gift formula (`withGift`, `site/gift.js`) is used.
   - An `alone` gift beside another person's: it replaces its own person's share of the offers and nobody else's, so it takes off only what it saves more than that share, or nothing.
   - Phone side (built on 2027-01-01, not released): a friend's code carries the gift's one-time code as a last line (`site/group-cart.js`); the phone that orders prices all gifts (`site/friend-gifts.js`), splits the bill, sends `friendGifts`, and puts them in the waiter's code (`f`), which the owner app reads. A code that does not fit (900 letters) is not drawn and the window says there are too many items. Not done: a friend who already collected other people's carts passes their items on, not their gifts. The staff Worker with the order book and the owner app go out before the page that sends `friendGifts`.
2. Large, after 1 and split: every friend's gift on their own items in the same order. Each gift is checked, held, used or given back on its own; the total, the split of the bill, the cashier's screen, the order's record and Sales show them all. No gift may be used twice or lost when the order is cancelled.

## The bot leads: a menu without typing it all (job 4)

The user's own idea: the owner never has to list everything at once. The bot goes category by category.

1. "Which day?" with buttons: this Friday, every Friday, another day.
2. "From Mains you have: fatta, kebab, kofta ... which do you want?" The items are buttons that tick on and off, with All, None and Done. The owner may also type names; the decision model matches them to that category's items only.
3. "Shall we take the juices too?" Yes, No or Pick. Code chooses what to propose: categories not asked yet, first those often ordered together with what was picked (the daily totals keep pairs).
4. At any time: Finish now, Back, Cancel. The state is kept, so the owner can answer later.
5. The whole menu is shown, then yes, then Undo.
6. Next time: "Same as last Friday?" first.

Code runs the conversation from fixed steps. Taps use no model. The same pattern serves offers (type, items, hours, days) and loyalty.

## The bot speaks first (job 6)

- "Every day at 9 in the evening send me what happened today": any hour the owner names, daily or on chosen days, on the cafe's clock; change it or stop it by message. Content from job 1's code: orders, sales, best items, what did not sell, compared with the same day last week when its data is complete.
- The user's default (2027-01-01): 12 at night, the end of the day, not 21:00. The owner can change it by message, for example to 1 after midnight. A report sent at or after midnight must cover the day that just ended, not the new empty one.
- Needs a small table for what to send and when (a D1 migration: next free number). One report for each due time, never twice, also after a retry. Many cafes will pick the same hour: send in small groups, never all in one second. It reads the same database the orders use.
- A cafe without orders that day gets one line, not an empty report.
- Alerts: the three the user approved on 2027-01-01 ("Continue here", 2), each with its own switch. At most one unasked message a day besides the report and waiting orders, and none at night.

## The report page (job 6, asked for by the user on 2027-01-01)

The user wants the report to open from Telegram as something interactive: sections for sales, losses, late orders and when they happened, busy and empty times, with recommendations in each section. It should look mostly like what we already have; anything missing is to be made just as well.

Proposed, no answer yet: a short message with the main figures and an "Open the report" button that opens a page inside Telegram (a Mini App), instead of an HTML file. Reasons: an iPhone's file preview is likely not to run the file's scripts (general knowledge, check on a real phone); a file is a copy of the cafe's figures that anyone can forward, and it goes stale.

- Reuse the Sales screen's parts and definitions (`apps/owner/order-history/`, `sales-charts.tsx`, `sales-parts.tsx`) and its "What to do" advice (`advice/`, `domain/order-advice.ts`). Recommendations come from that code, not from the text model.
- "Losses" means lost orders (cancelled, not answered) and what they were worth. Never net profit or loss: costs are not known. Good and bad hours are about sales, not profit.
- Late orders: the advice already finds hours when orders waited long. A count of late orders by hour for the chosen day was not found; check before building it.
- Who may see it: Telegram's signed launch data checked on the server, then the same link and `page:edit` check as the bot. No figures in the address, and a forwarded button shows nothing to anyone else.
- Needs the real bot for its last test, so the page is built in job 6 and opened from Telegram in job 7.
- Running cost: no AI, no file storage; a few database reads at each opening. About the same as opening the Sales screen.

## Costs (estimates from list prices found 2027-01-01, not measured)

Decision model: $0.042 for a million input tokens, output free. Assumed: a typed message takes up to two calls of 2,000 tokens. Text model: counted at our own ceiling, $0.12 in and $0.40 out for a million. Telegram's bot messages are free.

| What | Cost |
|---|---|
| A typed message | About $0.00017 |
| A tap on a button, a sales answer matched by fixed patterns | No AI cost |
| A Friday menu, every step typed (10 steps) | About $0.002; almost nothing with buttons |
| A report, as a message or a page | No AI cost; a few database reads |
| An announcement written by the text model | About $0.0003 |
| One cafe, 30 typed messages a day, a month | About $0.15 |
| 500 such cafes, a month | About $75; about $25 at 10 messages a day |

The next session measures this: the bot already logs the tokens and cost of every call (`ai.usage`). Report real figures after the first live test. Give each cafe a daily limit of model calls, so that nobody can run up the bill; after it, buttons and fixed patterns still work. Built: `bot/ai-limit.ts`.

## Job 7: connecting Telegram

- Built, not on staging. The owner connects from More > Telegram bot (the owner only). Server: `bot/links.ts`, `bot/linked-account.ts`, `bot/turns.ts`; journey `tests/e2e/journey-j16*`.
- Messages and taps of one business are handled one at a time, in order, through `telegram_updates`. `loadSession` and `saveSession` take the person.
- `scripts/ops/staging-telegram.mjs` is the last step of the staging deploy. It does nothing until the GitHub `staging` environment has the secret `STAGING_TELEGRAM_BOT_TOKEN`; the user says it is saved (2027-01-02), not verified. In the deploy's log, "is connected to staging" means it worked; "no Telegram bot token" means the secret's name or place is wrong, and the step still passes. Guide: `infra/cloudflare/STAGING.md`, "Telegram bot".
- Not checked: the real Telegram, and the deploy step. Production was not checked.

## Also open, not part of this work

- On staging since 2027-01-01 (pull request 75): orders and cashier screens. The user's own phone test is still to come.
- 2 of 572 orders in the hosted load test showed no notification on a cashier page. Not explained (`docs/known-issues/orders-reaching-the-cashier.md`).
- Journey F1 (Arabic prices at 320 px) fails on staging too.
- When load testing is over, the user removes `claude/beautiful-cannon-uha1a6` from the GitHub `staging` environment's branches.
- Whether production has the loyalty secret is not checked.

## First step

Read this file, `AGENTS.md` and the bot's `INDEX.md`. Check the branch head and that it is clean. Then start at the first thing left.
