# Page style, words and messages: test report

Branch `claude/uiux-refactoring`. Tested at commits 1a8516be (rounds 1 to 3) and 5935e9d9 (round 4, latest at the time). Local app only: worker 8787, owner app 4194, sign-in proxy 4295. No product code changed, nothing pushed, no staging touched. No real message was sent: WhatsApp links were blocked by the test before they left the machine.

Pictures and message texts are with the owner's files, not in the repository.

## 1. Passed

| Check | Where | Result |
| --- | --- | --- |
| Words screen: 29 words in code, 8 Buttons + 10 Titles + 7 Menu + 4 Cart | code + tabs | pass |
| Edit a word, Save, Publish, customer sees it ("Save my number") | round 1 | pass |
| "Use the first words again" restores the default | round 1 | pass |
| Order message: edit a line, Save, restore | round 1 | pass |
| 15 order-message parts all reachable: 8 on the main list, 7 under "Lines for other orders" | round 1 | pass |
| Card button message box opens with its settings | round 1 | pass |
| Language Both: each word box gets a second box (Arabic) | round 1 | pass |
| Arabic owner screens: right-to-left layout | round 1 | pass |
| Lost connection while saving a word: "Couldn't reach NexTap", "Not saved yet", Try again | round 1 | pass |
| No sideways scroll at 320, 390, 1280 px on the 5 screens | round 1 | pass (overflow number only) |
| Time zone: Cairo shows correct clock times (Riyadh, Dubai, Kuwait, Amman, Beirut, London) | round 1 | pass |
| English WhatsApp message, pickup and delivery: options, offer, tax, delivery fee, total equal to cart | round 2 | pass (179.55 pickup, 194.55 delivery) |
| Arabic WhatsApp message, pickup and delivery: Arabic item names, option, offer, tax, fee, total | round 3 | pass (same totals) |
| Dine-in receipt totals: service 18.90 (12% of 157.50), tax 24.70 (14% of items plus service), total 201.10 | round 2 | pass |
| Page style: pick, "Use this style", locked row shows "Espresso"; Publish publishes; customer page background changes to brown rgb(46,26,16) | round 4 | pass |
| Arabic-only page: word list titles in Arabic | round 4 | pass |
| Both, Arabic shown first: word list titles Arabic in the Arabic app, English in the English app, other language as second line | round 4 | pass |
| Both, Arabic first: customer page is Arabic with the EN / ع switch | round 4 | pass |
| Two owner tabs: second tab's save shows "This page was changed on another phone or tab. Your last change isn't saved yet." with Keep my change and Use the other version | round 4 | pass |
| Keep my change keeps BOTH tabs' edits (reloaded: "Save my number" and "Ring us") | round 4 | pass (the earlier erase bug is fixed at e38deb7d or later) |
| Service card: press flips it and shows "Book now" and "From 60.00 EGP" | round 4 | pass |

## 2. Failed or questionable

1. **Time zone: UTC cannot be chosen again.** Steps: open Time zone, type "Cairo" and pick it, then search "utc". Result: "No city with this name." The owner cannot return to UTC. (Round 1, commit 1a8516be. Another session is changing time zone; not retested.)
2. **"Your page" wraps to two lines in the bottom bar at 320 px.** Steps: open any owner screen at 320 px width. Minor visual.
3. **"Book now" not visible in the words picture.** Steps: Words, Buttons, press "Book now". The picture shows the services card without its button; the demo's preview services show no button. Not confirmed whether a real page shows it. (Button appears after the card flips, which is by design, per round 4.)
4. **Pickup line in Arabic messages uses a Latin comma.** Steps: Arabic guest, pickup with a time. Text reads "استلام, السبت" instead of "استلام، السبت". Minor.
5. **Offer name shows in English inside the Arabic message** when the offer has no Arabic name. Steps: Arabic guest, order with an offer that has only an English name. Shows "Welcome 10 percent: -17.50". Data gap in my seed; check whether the owner can give offers an Arabic name.
6. **Dine-in lines and the service line are never sent.** Steps: search code for `tableNote`, `dine_in`, `service` in `apps/owner/screens/live-editor/look/order-lines.ts` against `workers/phase1-foundation/public/profile-assets/site/cart.js` (viaWA = modeId !== 'dine_in') and `cart-order.js`. Dine-in orders go to the pager, not WhatsApp, so "Fulfilment: Dine-in", its details line and "Service (12%)" are text nobody sees. Pickup, delivery and taxes are used. Product decision: hide those three lines for on-site, or send on-site orders a WhatsApp message. Not changed.
7. **Publish sheet, first attempts (round 3).** Steps: on the look screen after Style saved, press the bar's Publish, then the sheet's Publish. In round 3 my runs still showed "You have changes customers don't see yet" afterwards. In round 4 (5935e9d9) the same flow with a sheet check published directly: POST publish 200, "Your page is live." Not reproduced in round 4; cause unknown. If it happens again, record the network answer of the POST publish request.

## 3. Not checked

- Time zone effect on an offer's start and end and on opening hours (skipped on the coordinator's instruction; another session is on it).
- An old page republished without touching it, compared with commit 24da8a90 (code showed the default colour for an untouched page is #490f24 in 1a8516be; 24da8a90 not run).
- Page style: picking from the first screen's own row; the locked style view ("To change it, contact NexTap"); customer check of the style's other colours.
- Two owner tabs: "Use the other version" button.
- Words on the customer page with Arabic-first pages at 320 px; big-screen visual check of the new screens.
- Card buttons on published service cards for every card (only "Thoughtful brews" tested).
- Mobile number publish refusal (not hit; my pages had a WhatsApp number).
- Real phones, real WhatsApp, real staff phones.

## 4. Steps for running the test again

1. `git fetch origin claude/uiux-refactoring && git reset --hard origin/claude/uiux-refactoring`, then `npm ci` (it works in the cloud container).
2. Worker: `PLAYWRIGHT_RUN_ID=<name> node tests/e2e/start-local-worker.mjs` (port 8787). Owner app: `node node_modules/vite/bin/vite.js --config apps/owner/vite.config.ts --host 127.0.0.1 --port 4194 --strictPort`. Sign-in proxy: `node tools/testing/sign-in-proxy.mjs.txt` (port 4295). Owner pages through 4295 need no extra headers.
3. Browsers: `PLAYWRIGHT_BROWSERS_PATH=/tmp/pwb`, with links `/tmp/pwb/chromium-1255 -> /opt/pw-browsers/chromium-1243`, `/tmp/pwb/chromium_headless_shell-1255 -> /opt/pw-browsers/chromium_headless_shell-1243`, `/tmp/pwb/ffmpeg-1013 -> /opt/pw-browsers/ffmpeg-1011`. Do not run `playwright install`.
4. Seeded pages: `createCafe` from `tests/e2e/journey-helpers.ts` (tier 4, menu, `languageSwitch: true` when the page needs two languages). Pass `languageSwitch: true` to `rewriteProfile` as well, or the switch is dropped (this was my round 3 mistake).
5. Run a temporary spec with the e2e config (`npx playwright test -c tests/e2e/playwright.config.ts <file> --project=mobile-chromium --workers=1 --trace off`). It starts its own servers, so stop yours first. Delete temporary specs before finishing and run `git checkout -- tests/e2e/.playwright-mcp/`.
6. Background runs die when the turn ends. Keep each run under ten minutes, or run it in the foreground.
