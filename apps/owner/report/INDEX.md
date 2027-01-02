# Report page in Telegram

Parent: [owner application](../INDEX.md). Owns the page a café owner opens from the bot's daily report (`/report/`, optionally `?day=YYYY-MM-DD`, `?range=7` or `?range=30`, and `?lang=ar|en`): how the day was, what went wrong and what to do. One read, `POST /telegram/report` with Telegram's signed launch data; its answer is `ReportPageAnswer` (`workers/phase1-foundation/src/domain/report-page.ts`). Excludes that read, and the Sales page, whose sums, words, drawings and suggestions it uses ([order-history](../order-history/INDEX.md)).

- `index.html`, `main.tsx`: its own entry in the owner app's build, with its own stylesheet (`styles.css?report`, `apps/shared/tailwind-sources.ts`). It imports no router, `api.ts` or sign-in, so it stays small.
- `app.tsx`: reading, each refusal, and the chosen days. `read.ts`: the request and what each status means. `telegram.ts`: what comes from Telegram.
- `numbers.ts`: what is counted for a day or a range. `copy.ts`: its words; numbers are written 1 2 3 in Arabic too.
- `top.tsx`: the days, the money and its change. `tabs.tsx`: the four tabs (the owner's choice), moved with the arrow keys too. `sales-tab.tsx`: the first one: what to do first, the coming day, the money of each day, what sold, did not sell and ran out, and two closed lines (offers and gifts, how people ordered). `sections.tsx`: Lost, Late and Hours. `hour-bars.tsx`: the one drawing of a day's hours. `advice.tsx`: what to do, orders waiting now before it, and where each button opens in the owner app. `press.tsx`: its buttons.
- Gifts are counted once: they are also in the day's offers under the Worker's `GIFT_OFFER` id.

In dev it shows `tests/fixtures/report-page-cafe.ts`; `?state=` shows `loading`, each refusal of `read.ts`, and the café's states (`empty`, `dayoff`, `fine`, `worse`, `old`, `today`, `new`). Only this address may be framed, by Telegram (`REPORT_PAGE_HEADERS`, `scripts/build-demo-hosted.mjs`).
