# Loyalty stamps page (being chosen; nothing built)

Parent: [specs index](INDEX.md). Tasks L-1 to L-7 in [TASKS.md](TASKS.md) section 6; element list in [inventory/loyaltyteam.md](inventory/loyaltyteam.md), screens L1 to L5. Pictures with made-up content are in the project files, `design/loyalty/` (`draw-loyalty.mjs`).

## Who and why

The owner (or a manager) sets the card up once, adds a cashier now and then, and comes back when a customer says their stamps are wrong. Today it is one page of about four phone screens: rules, cashiers, cashier mode, 14 days, remove and fix, with finding a customer at the very bottom.

## First screen: three tabs (picked by the owner, 2026-12-25)

**Customers, Stamp card, Cashiers**, like the connected phones page. Chosen over one short page with closed lines.

- Customers: "Is a customer asking about their stamps?", the number and Find; under it the last 14 days with a line per day, days with no stamps as 0, and "customers have a card" apart from the 14 days (L-7).
- Stamp card: the on/off switch, the card as customers see it, then the rules. Turning stamps off saves at once and says how many customers have a card, with Undo (L-5).
- Cashiers: each person, turned-off people under one line, "Add a cashier", cashier phones.
- A locked cashier shows above the tabs, on every tab, with the time the lock ends and "Give a new PIN" (L-3), so a tab cannot hide it.
- First visit: the empty card, one sentence and "Turn stamps on". Not drawn with tabs yet.

The page keeps reading `/loyalty/settings` and `/loyalty/summary?days=14`: no new request, no database change.

## The customer found (proposed)

The card as the customer has it, the last stamp with who gave it, and the last free item.

1. **Recommended: one press saves, with Undo.** "Add a stamp", "Remove one", "Give a free item". Each press is one `fix-count`; Undo sends the old number.
2. **Change, then Save.** A minus and plus, then "Save: 6 stamps". Close to today.

- The buttons name the program's own free item; the pictures use a coffee.
- "Give a free item" adds one card's worth of stamps; while one is waiting the button takes it back.
- Undo after "Remove one" brings the number back, but the oldest stamp date may stay lost.
- "Delete this card" asks first and cannot be undone. Owner only; a team member with the loyalty permission can fix stamps.
- With stamps off the server refuses to show a card (`loyalty_off`), so Find can only delete one.
- Extra, optional: "Send the card on WhatsApp" uses the message and `card-link` route the order card already has: one request when pressed, nothing written.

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
| Stamps on, and the program's rules | Stamp card tab |
| Cashiers, PINs, roles, tables, add | Cashiers tab |
| Cashier mode on this phone, other phones | Cashiers tab |
| Last 14 days, per cashier, stamps to check | Customers tab, under Find; stamps to check show there |
| Fix a customer's stamps, remove a customer | Customers tab, behind Find |
| "How to do this", "Show me this page" | "?" |
| Plan below tier 4: cashier part only, "Choose what to keep" | Only the cashier part; the card stays on top. Not drawn yet |
| Plan lock for tiers 1 and 2 | Unchanged. Not drawn |
| "Your page changes when you publish" | With the Saved message |

Not drawn yet: the stamp card rules (with L-6), the cashiers tab (L-2), the 14 days and stamps to check.
