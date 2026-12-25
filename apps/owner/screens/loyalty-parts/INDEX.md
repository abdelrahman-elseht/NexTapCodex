# Loyalty screen parts

Parent: [owner screens index](../INDEX.md). The tabs and pages of the owner's "Loyalty stamps" screen; `../loyalty.tsx` is the screen itself (tabs, history, loading, plan). Spec: `docs/specs/ui-refactor/LOYALTY_SCREEN.md`. Requests go to `routes/owner-loyalty.ts`; stamp rules live in the Worker.

- `customers.tsx`: the Customers tab. Find a card by number; one press adds, removes, gives or takes back and saves with Undo; delete with a question; send on WhatsApp; the last 14 days.
- `customer-card.tsx`: a card as the owner sees it (name, number's end, stamps, what is left).
- `move-card.tsx`: "Move to a new number", with the check that it is the same person and "Add them together".
- `stamp-card.tsx`: the Stamp card tab: the switch, the card and one line for each rule.
- `rule-pages.tsx`: the page each line opens. "What is free?" waits for its new drawing.
- `use-program-save.ts`: saves a rule change by itself, in turn, onto the program as it is on the server, with Undo.
- `cashiers.tsx`: cashiers, PINs and cashier mode, as before (the Staff tab's new look is not built yet).
- `bits.tsx` (stamp circles, "Saved" bar, page head, lines), `rules.ts` (numbers, counts and words), `errors.ts` (what the Worker refused, in the owner's language).
