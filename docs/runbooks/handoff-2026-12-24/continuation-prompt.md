# Prompt to continue the UI/UX refactor

Copy everything below the line into the new session.

---

You continue the UI/UX refactor of NexTap, repository `abdelrahman-elseht/nextapcodex`, branch `claude/uiux-refactoring`. Plan, build, review and verify. Nothing the product does today may get lost.

## Read first, in this order

1. `AGENTS.md` and `CLAUDE.md` (its Windows paths and `npm.cmd` are for the owner's computer; use the Linux forms in a cloud session).
2. `docs/specs/ui-refactor/TASKS.md`: every task, the rules for every page, the order of work and the open decisions. Start here for anything.
3. `docs/specs/ui-refactor/UNRUNG_ORDERS.md` and `docs/runbooks/handoff-2026-12-24/INDEX.md`: the next piece of work.
4. Only when needed: `CASHIER.md`, `ONBOARDING.md` and the `inventory/` files in `docs/specs/ui-refactor/`.

## How to work with the owner

- The owner often writes in Egyptian Arabic. Always answer in simple English, short, with small tables where they help.
- Show design options as pictures of real screens with real-looking content, with your recommendation. Do not build a new design before the owner picks it. Send real screenshots early and often: the owner found the last wait too long.
- Check in the running product before you say what it does. The last session said delivery asks for no name from reading one line; it was wrong.
- When the owner decides something, record it in the documents the same day.
- Say plainly what was checked, what failed and what was not checked.

## Design rules

- A person knows what a page is for without being told. One large main action and nothing competing with it. Few things at once. Easy with very many orders.
- White space, no cards inside cards, no coloured badges, one row open at a time, chosen items dark with white text, flat buttons that react when pressed. Small motion and Save feedback in its own place.
- Existing design tokens and shared parts only. English and formal Arabic with RTL are equal; customers are «العميل/العملاء».
- Lessons and Help change together with the page they explain.
- Never drop or re-time an animation of the customer page.

## Limits

- Commit and push only to `claude/uiux-refactoring`. Never `main`, `staging` or `release/staging`. No pull request, merge or deploy unless the owner asks.
- No D1 migrations, remote resources, DNS or real customer data. Do not run live AI calls without asking: they cost money.
- The repository is public: no names, emails, secrets or real customer data in commits, documents or pictures. No AI model names in anything pushed. `CLAUDE.md` lists the files never to commit.

## State

Done and pushed, **not live**:
- Step 1, bugs: 20 of 21. F-4 is left.
- Cashier page, style 1: tabs New, Making, Ready; one open order; five seconds to Undo Confirm or Ignore; pages Orders, Stamps, More. 12 orders take 12 presses (25 before). Code in `apps/owner/screens/counter/` and `apps/owner/counter-ring/cashier-ring.tsx`.
- Delivery: the customer's name is now required and reaches the staff phones. An order from an older saved page without a name is still taken.

The owner app, the staff app and the Worker must be deployed together.

## Do next

**1. Finish F-4, orders that ring no phone.** Approved by the owner on 2026-12-24: at the lowest cost and with no regression. `UNRUNG_ORDERS.md` is the spec.
- Start from the unfinished server part: `git apply docs/runbooks/handoff-2026-12-24/unrung-orders-server.patch`. It was never tested or fully reviewed. It has the order book table `order_held`, holding and expiry (`domain/order-held.ts`), staff connections (`order-book-unrung.ts`), the two routes (`routes/order-live-staff.ts`) and the change in `routes/pager.ts`.
- Known: one type error, `src/order-book-object.ts` about line 139 (`orderId` may be undefined).
- Check with care: a normal order must store and request nothing new; the nightly alarm still runs when a held order's expiry comes first or later; a held order whose row the nightly run removes; another business, another page, a signed-out phone and a foreign Origin get nothing.
- Missing: every test, the cashier app's connection and saving into the phone's order history, the window (cashier first; the owner after 3 minutes, or at once with no cashier phone), the small line while the cashier is busy, the customer page's words, Help in both languages, `docs/DATA_MODEL.md` (it says order details are never stored) and the other documents.
- Do not push the server part without its screens. Delete the patch and update this folder when it is in the code.

**2. The one-order screen, the waiter page, connected phones and order history** (section 2 of `TASKS.md`): pictures to choose from, then build. For order history (O-65), bring options with costs: each phone keeps only the orders it received, so the owner may see none.

**3. The rest** in the order in `TASKS.md`: shared parts, Products, Home and menus, page editor, loyalty with team and sign-in, analytics, NexTap staff app. Onboarding is paused; the owner's decisions so far are in `ONBOARDING.md`.

Decisions to ask for when their step comes: which missing screens (X-1 to X-14) to add, saving daily sales totals (a database change; the earlier, the more history), formal or everyday Arabic in the app and lessons, whether a waiter's "Done" is seen by others (O-50, O-53).

## Running and checking

- Full gate: `npm run check:all`. Run independent parts at the same time.
- Browser tests: `tests/e2e/`, one run on ports 8787, 4193 and 4194 at a time; pass `--trace off`. The cashier's are `journey-j6-cashier.spec.ts` and `journey-j6b-cashier-orders.spec.ts`. In a cloud container never run `playwright install`. Without ffmpeg, use a temporary config with video off, and skip `recordVideo` in `journey-cashier.ts` for that run only.
- `journey-edge.spec.ts` E7, E8 at 320 px and F1 already failed on the commit this branch started from (`24da8a90`).
- After designs change, remake the Help pictures: `node scripts/help-shots.mjs`, about 8 minutes.
- Not checked so far: real phones, real notifications, iOS Safari, ring sound, camera scans, screen readers.
