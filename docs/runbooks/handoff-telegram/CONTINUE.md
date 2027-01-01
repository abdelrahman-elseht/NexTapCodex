# Continue: the Telegram bot as the owner's assistant

Written 2027-01-01. Paste this into a new cloud session on this repository, or tell it to read this file.

## Goal

The Telegram bot becomes an assistant, so a cafe owner can run the day without opening the website: ask about sales, make and suggest offers, change loyalty, menu times, opening hours, close for today and post announcements. Finish the main functions first. Connecting Telegram comes last.

## How to work

- **You are the orchestrator and verifier. You write no code.** You give each agent one exact goal, then check its evidence against that goal, against regression and against drift. Builder: Opus 5.6, medium effort (the user's change on 2027-01-01; it was Sonnet, high). Tests, reading and browser use: Haiku, high effort, never edits code.
- One job for each agent, on average 30 minutes and never over 45, then a new agent; a small job may continue with the same one. Split a large job first, so that no agent reaches context compaction. One or two agents at once. No test run twice without a reason.
- Near the 5-hour usage limit, stop and update this file.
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

- Branch `claude/beautiful-cannon-uha1a6`. Pull request 75 (orders and cashier) is merged and on staging. Everything after it is **not** on staging: this file and job 1.
- **Job 1 is built, reviewed and merged into the branch**: sales, "profit" answered as sales, best sellers, not sold, busy hours, hours without orders, running offers, most used offers; today, yesterday, 7 and 30 days. Files `bot/report-*.ts`; tests `tests/integration/phase1-telegram-bot-questions.test.ts`. The text model is never used. Orders and money are tested equal to the Sales page's; items and hours use its rules but were not compared with it directly.
- Full check (`npm run check:all`): types, lint and the other static checks passed. The full test run (`npm test`) passed on 2027-01-01: 5786 passed, 1 skipped. No need to repeat it before new code. It needs a Playwright browser, or the browser tests fail at launch.
- **Job 1, still to do:**
  1. Done on 2027-01-01: the missing tests, and two fixes they found (quiet hours over midnight, meal money in two currencies; the Sales page still adds currencies: `docs/known-issues/telegram-meal-money-currencies.md`).
  2. Not done, and it costs a little money, so ask first: a try on the live decision model. The new wording of the `analytics` intent and the second question were only tested with a fake model.
  3. Known limits: no figure for one item or one offer; offers on a single item are not counted as used; a message that mixes a change and a question still goes to the text model's splitter.
- **Job 2 is not done.** The owner app already saves all four loyalty settings, now with a test for refused values (`tests/integration/phase1-loyalty-owner-settings.test.ts`), and a gift can be 20% off the whole order (`domain/gift-pricing.ts`). The bot itself still answers "not in the bot yet" (`NOT_IN_BOT_YET` in `bot/actions.ts`). In jobs 2 to 5 the work is the bot: understand the message, show the change, wait for yes, save, Undo.
- **Job 3a is built for checkout offers** (buy N get M free, a percent off the order): made and ended by message, shown in full before yes, with Undo. Files `bot/offer-*.ts`, `bot/offers.ts`; `bot/confirmed-change.ts` is the shared write, publish and Undo for the next jobs. Still to do: offers on one item or a meal, and days, hours or an end date (the bot says to use the app). Not tried on the live decision model.
- `bot/commands.ts` has about 292 lines; over 300 it needs an entry in the file budget. Put new work in new files.
- The AI onboarding is on staging with its latest changes (checked in git on 2027-01-01; not run live that day, and whether the AI key is set there is not checked).

## Jobs, in order

| # | Job | Size | Start from |
|---|---|---|---|
| 1 | Questions on sales and offers: missing tests and a live try | Small | State above |
| 2 | Loyalty settings | Medium | `domain/loyalty-program-save.ts`, `domain/loyalty-gift.ts`, the PUT in `routes/owner-loyalty.ts` |
| 3a | Offers the owner asks for; end an offer | Medium to large | `domain/order-deals.ts` (`buy_get`, `order_off`), `domain/schedules.ts`, `domain/schedule-offers.ts` |
| 3b | Offers the bot suggests, each with its reason from the sales, made only after yes | Medium | `domain/order-advice.ts`, `apps/owner/order-history/advice/` |
| 4 | Menu times and one-day menus | Medium | `domain/menu-times.ts`, `domain/catalog-menu-times.ts`, `public/profile-assets/site/menu-times.js` |
| 5 | Opening hours, closed today, announcements | Medium | `domain/schedules.ts`, `domain/order-stops.ts` |
| 6 | Reports at an hour the owner picks, the report page, and a few messages the bot sends first | Large: split it into the message, the page, the alerts | The questions of job 1; the once-a-minute cron in `scheduled-work.ts` (the staff Worker runs it) |
| 7 | Connect Telegram | Medium | `connect-screen.patch` and the notes below |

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

**Menu times rules that stay:** a cafe without menu times looks and behaves as it does today. Nothing republishes when a time starts or ends. The cafe's clock, never the guest's. Sold out, Hidden and Stop orders always win. Every text in English and Arabic.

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
- Ideas proposed, each with its own switch: orders waiting for Confirm longer than usual; a best seller still marked sold out; a day well below the usual, with one suggested offer; an offer that ends tomorrow, with Extend; a weekly summary. At most one unasked message a day besides the report and waiting orders, and none at night.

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

The next session measures this: the bot already logs the tokens and cost of every call (`ai.usage`). Report real figures after the first live test. Give each cafe a daily limit of model calls, so that nobody can run up the bill; after it, buttons and fixed patterns still work. This limit is not built.

## Job 7 notes: connecting Telegram

- On staging `POST /telegram/webhook` answers 405: `/telegram/*` is not in `run_worker_first` (`WORKER_FIRST` in `scripts/build-demo-hosted.mjs`, used by `scripts/build-staging-hosted.mjs`). Telegram must call the owner Worker, as the staff one is behind Cloudflare Access.
- Keys: the user makes the bot with @BotFather and adds one GitHub `staging` environment secret, `STAGING_TELEGRAM_BOT_TOKEN`, never in the chat. The deploy should store it, make `TELEGRAM_WEBHOOK_SECRET`, read the username and register the webhook. A kept secret can't be read back, so the stored one and the webhook must never disagree. The token is part of Telegram's address: errors must never print it. Not built.
- Screen: `git apply docs/runbooks/handoff-telegram/connect-screen.patch`. Unfinished and never run.
- Until then, an administrator can try the bot on staging at `/admin/ai-check` on the staff site. It really changes the chosen cafe's menu.
- Production was not checked.

## Also open, not part of this work

- On staging since 2027-01-01 (pull request 75): orders and cashier screens. The user's own phone test is still to come.
- 2 of 572 orders in the hosted load test showed no notification on a cashier page. Not explained (`docs/known-issues/orders-reaching-the-cashier.md`).
- Journey F1 (Arabic prices at 320 px) fails on staging too.
- When load testing is over, the user removes `claude/beautiful-cannon-uha1a6` from the GitHub `staging` environment's branches.
- Whether production has the loyalty secret is not checked.

## First step

Read this file, `AGENTS.md`, and the bot's `INDEX.md`. Check the branch head and that it is clean. Give the missing tests of job 1 to one agent, then start job 2.
