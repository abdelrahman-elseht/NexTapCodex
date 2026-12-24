# Onboarding: the first screens

Parent: [design documents](../INDEX.md).

Status: **design chosen by the owner on 2026-12-23, built.** The code (`apps/owner/screens/onboarding/`, its INDEX.md) is the source of truth for current behaviour.

Scope: the welcome step's look and the split of the `page` step (`apps/owner/screens/onboarding/`). The steps after it (quick actions onward) are unchanged here.

Pictures (demo data only): `before-after.jpg`, `hours.jpg`, `style-and-full-page.jpg`.

## Why

On a phone the `page` step was about 10,600 px tall (about 12 screens). With no style suggested, all 37 style cards opened below the form, and Continue stayed off until one was picked.

## Owner decisions

1. A short list the owner checks, not one long form.
2. No screen asks again for something an earlier screen asked. Hours leave the name screen.
3. The preview on the name screen is large enough to show the logo, the full name and the cover.
4. Several days can be picked together and share one set of hours. The owner never has to go day by day.
5. Style screen "D": colour first, then mood, with the swiped preview, small pages under it, search, and every style reachable.
6. The preview opens a complete demo page carrying the owner's own name, logo and cover.

## Screens

| Screen | What it asks | Main button |
|---|---|---|
| Welcome | Owner's name; logo, cover, social screenshots, menu photos as rows | Continue: Your page |
| 1. Your page | Large preview; name (Arabic and English) and area as rows that open in place, one at a time | Continue: Hours |
| 2. Hours | Day groups; About (optional, closed until opened) | Continue: Style |
| 3. Style | Preview, colours, moods, small pages, search | Use this style |

### Hours

- A group is a set of days and one opening and closing time. A finished group is one line; tapping it opens it again.
- "Days with other hours" starts a new group. Picking a day that is in another group moves it.
- A day in no group is closed and is listed as closed.
- "Every day" puts all seven days in the group.
- Groups are only a view. Storage stays the seven day rows and the `openingWeek` of `hours-week.ts`: days with equal times are one group.
- Text the AI read that is not a full week stays a hint. The owner still sets those hours.

### Style

- Colours: red and pink, brown and orange, green, blue and purple, black. This is a new grouping of the 37 styles. Moods are the existing four groups (`site-templates.ts`) and are the sub-choice inside a colour.
- "For you" shows the suggested styles, closest to the logo first. The brand assistant suggests up to three; the row is filled to five with the nearest colours.
- Search matches the style name, colour and mood in both languages.
- Style names stay English in both languages (existing owner decision).
- Every page preview in the wizard opens in the wizard's language; the page's own language switch inside it still works. Text with no translation stays as the owner wrote it.
- The classic style's demo uses the owner's classic palette when there is one.
- The top bar is slim (about 100 px): one row, the segments, one line. The three parts' names are read by screen readers and not shown.
- The full page has close, previous, next and "Use this style". A line says the name, logo and cover are the owner's and the rest is an example. Its links, calls, orders and forms do nothing.
- The choice stays one-time on the server and keeps its confirm sheet. Today's Arabic and English sheet says the owner can come back to change it, while the server refuses a second choice (`template_already_chosen`); the words are corrected.

## Constraint: no database change

`onboarding_progress.step` has a CHECK list (migration 0053). `hours` and `style` are therefore screens **inside** the saved `page` step, not new saved steps. The bar counts 12. The open screen is remembered without a schema change, and an owner who left mid-way returns to it.

## Nothing may be lost

| Today | New place |
|---|---|
| Welcome title, thanks line, owner's name | Welcome |
| Logo, cover, social and menu photo tiles; thumbnails, state, reason, row count, remove, add more | Welcome, as rows |
| Reading status, failed message, Retry | Welcome, under the rows |
| Social and menu tiles only with AI | Unchanged |
| Page preview | Your page, larger |
| Arabic name, English name, area | Your page, rows |
| "From your photos", "not sure" with OK, "fill this in" | Under the row's value |
| Opening hours, every day, some days different, AI hint, OK | Hours |
| About heading and body, limits | Hours, under About |
| Suggested styles, "closest to your logo colours" | Style, "For you" |
| All other styles by mood | Style, by colour then mood, and search |
| Full-screen preview: previous, next, count, close, choose | Full page |
| Fixed style shown locked | Style, one locked preview, no picker |
| Confirm sheet | Unchanged, words corrected |
| Continue off while a red field is open, with the reason | The screen that holds the field |
| Skip for now, Back, saved automatically, language switch, progress bar | Every screen, same place |

## States to build and check

No logo; no cover; long names in both languages; nothing read; a field not sure; no suggestions (AI off); search with no result; style already fixed; preview loading, slow and failed; save failed; hours closing after midnight and 24 hours; reload on each screen; Arabic and English; phone and desktop; keyboard and screen reader names; reduced motion.

## Baseline before the build

On the untouched branch `npm run check:all` stops at `check:customer-view`: `receipt.js` is 8,378 B against a budget of 8,260 B. It predates this work, and raising a budget needs the owner's OK.

`npm test` on the untouched branch: 2,888 passed. Three more need the project's pinned browser version.

## Verification of the build (2026-12-23)

- `npm test`: 2,911 passed, none failed or skipped. The three browser tests ran on the installed browser instead of the pinned version.
- Types, lint, architecture, docs, file budget and encoding pass. `check:customer-view` still stops only at the older `receipt.js` budget; the customer page's files are unchanged.
- The demo was tried in the minified production build: order, Wi-Fi form, contacts, call, WhatsApp, social links and share sent nothing and did not leave the page.
- Not checked: a real phone, iOS Safari, a screen reader, and e2e (no spec walks the wizard).

## Release note and open points

- The owner app and the Worker ship together: an older Worker refuses the two new resume fields (`screen`, `unfinished`).
- The demo's receipt and about text still carry the example business's own street address.
- After a demo order, the "Opening WhatsApp" countdown stops on a number, because the link is blocked; Cancel closes it.
- With the mood row open on a 390 x 844 phone, the second line of the style names is under the footer until the page is scrolled.
- "Change the opening hours" in the order-times window (`order-times-sheet.tsx`, from the 2026-12-24 staging) opens the page step on its first unfinished screen, not always on Hours.

Work on the wizard is paused since 2026-12-24 (owner). The branch holds `release/staging` of that day; with it all tests and `check:all` steps pass, `check:customer-view` too.
