# Ordering

Parent: [live editor](../INDEX.md). This folder owns "How do people get their order?" (routes `?view=ordering`, `ordering-delivery`, `-tax`, `-service`, `-times`; design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`). Excludes the checkout offers ([checkout-offers](../checkout-offers/INDEX.md)), publishing and the guest cart.

- `ordering-screen.tsx`: the order type cards (saved on press, at least one stays on) and the closed lines under them; picks the question shown.
- `remote-screen.tsx`: who confirms delivery and pickup (the cashier app or WhatsApp), how many days ahead guests may choose a time (or not at all), and the delivery time in minutes that staff's reminder adds to the preparation. Saved with the order types in one PUT `/order-modes` (`orderRemote`).
- `price-screen.tsx`: delivery price, tax and table service, each under the bill of a 100 order. Tax and service notes and their usual numbers (14, 12) show for Egyptian pounds only.
- `times-screen.tsx`: while open, day and night or chosen times, for all types or one; margins around opening and closing.
- `charges.ts`: the pure changes to `orderCharges`; each touches only what was changed.
- `use-order-modes.ts`: reads and writes `/order-modes`, one write at a time, after the draft's other saves; as the page is closed or hidden a change that waits leaves at once (`../page-closing.ts`).
- `bill.tsx`, `icons.tsx` (the guest page's own symbols), `words.ts`.
