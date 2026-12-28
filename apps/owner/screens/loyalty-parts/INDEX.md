# Loyalty screen parts

Parent: [owner screens index](../INDEX.md). The tabs and pages of the owner's "Loyalty stamps" screen; `../loyalty.tsx` is the screen itself (tabs, history, loading, plan). Spec: `docs/specs/ui-refactor/LOYALTY_SCREEN.md`. Requests go to `routes/owner-loyalty.ts`; stamp rules live in the Worker.

- `customers.tsx`: the Customers tab. Find a card by number; one press adds, removes, gives or takes back and saves with Undo; delete with a question; send on WhatsApp; the last 14 days (`last-days.tsx`). While stamps are off: "Turn stamps on" and deleting a card by its number.
- `last-days.tsx`: the last 14 days on the Customers tab: stamps to check, then a "By staff / By day" switch, days without stamps as 0, and how many customers have a card.
- `customer-card.tsx`: a card as the owner sees it (name, number's end, stamps, what is left).
- `move-card.tsx`: "Move to a new number", with the check that it is the same person and "Add them together".
- `stamp-card.tsx`: the Stamp card tab: the first visit, the switch, the card and one line for each rule.
- `rule-pages.tsx`: the page each rule line opens, and the frame of "What is the gift?".
- `free-pages.tsx`: "What is the gift?" and "Pick the gift" (Free item, A discount, Only for stamps). `gift-discount.tsx`: the "A discount" form, with the checkout offers' own parts. `gift-model.ts`: what a pick or the form saves and its name in both languages. `free-item.ts`: the words a picked item is saved as, which item they came from, and reading the menu.
- `use-program-save.ts`: saves a rule change by itself, in turn, onto the program as it is on the server, with Undo.
- `staff.tsx`: the Staff tab (people, turned-off people, "Add a cashier", cashier phones). `staff-pages.tsx`: a person's page and the add page. `staff-shared.tsx`: the types, the job choice, the question and PIN sheets, the locked-cashier box.
- `bits.tsx` (stamp circles, "Saved" bar, page head, lines), `rules.ts` (numbers, counts and words), `errors.ts` (what the Worker refused, in the owner's language).
