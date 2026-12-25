# Loyalty stamps page (proposed 2026-12-25; nothing picked, nothing built)

Parent: [specs index](INDEX.md). Tasks L-1 to L-7 in [TASKS.md](TASKS.md) section 6; element list in [inventory/loyaltyteam.md](inventory/loyaltyteam.md), screens L1 to L5. Pictures with made-up content are in the project files, `design/loyalty/` (`draw-loyalty.mjs`).

## Who and why

The owner (or a manager) sets the card up once, adds a cashier now and then, and comes back when a customer says their stamps are wrong. Today it is one page of about four phone screens: rules, cashiers, cashier mode, 14 days, remove and fix, with finding a customer at the very bottom.

## First screen: two options sent

- **A (recommended): one short page.** On or off, "Is a customer asking about their stamps?" with the phone number and Find, then closed lines that show their value: Stamp card, Cashiers and waiters, Cashier phones, Last 14 days.
- **B: three tabs** (Customers, Stamp card, Cashiers), like the connected phones page.

A also shows:

- A locked cashier on top, with the time the lock ends and "Give a new PIN" (L-3).
- Turning stamps off saves at once and says how many customers have a card, with Undo (L-5).
- The first visit: the empty card, one sentence and "Turn stamps on".
- "Customers have a card" stands apart from the 14 days (L-7).

Both options read what the page reads today (`/loyalty/settings`, `/loyalty/summary?days=14`): no new request, no database change.

## What the server allows today

| Wish | Today | How |
|---|---|---|
| Rename a cashier | Yes, tried on a local copy | `PATCH /loyalty/cashiers/:id` with `name` |
| Remove a cashier | No route | "Turn off"; turned-off people go under one closed line |
| Unlock a cashier | Yes, read in code | A new PIN clears the lock |
| Give or take back a free item | Yes, tried on a local copy | `POST /loyalty/fix-count`, plus or minus one card's worth of stamps (0 to ten cards) |
| Move a card to a new number | No route | `fix-count` answers 404 for a number with no card. Needs a new route (no database change). Extra, not planned |

## Nothing may be lost

| Today | New home |
|---|---|
| Stamps on, and the program's rules | The switch on the first screen; the rules behind "Stamp card" |
| Cashiers, PINs, roles, tables, add | "Cashiers and waiters" |
| Cashier mode on this phone, other phones | "Cashier phones" |
| Last 14 days, per cashier, stamps to check | "Last 14 days"; the line says when something needs a check |
| Fix a customer's stamps, remove a customer | Behind Find |
| "How to do this", "Show me this page" | "?" |
| Plan below tier 4: cashier part only, "Choose what to keep" | Same page with the two cashier lines; the card stays on top. Not drawn yet |
| Plan lock for tiers 1 and 2 | Unchanged. Not drawn |
| "Your page changes when you publish" | With the Saved message |

Not drawn yet: the customer found by Find, the stamp card rules (with L-6), the cashiers screen (L-2), the 14 days screen.
