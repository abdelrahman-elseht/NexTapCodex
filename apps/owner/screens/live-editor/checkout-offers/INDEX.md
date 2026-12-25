# Offers at checkout

Parent: [live editor](../INDEX.md). This folder owns the screens of the owner's checkout offers (design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`, "Offers at checkout"), reached from the Ordering screen. It excludes the offer's saved shape and draft ([editors](../editors/INDEX.md) `order-deal-builder.ts`), the Worker's check and "on now" rule (`workers/phase1-foundation/src/domain/order-deals.ts`) and the guest cart.

- `offers-screen.tsx`: which screen is open, the offer being edited, and saving.
- `offer-list.tsx`: the list with switches, "What do you want to give?", "Which one?" and "two money-off offers".
- `offer-card.tsx`: the card an offer is made and changed in.
- `make-your-own.tsx`: the two questions and the check before saving.
- `pickers.tsx`: When, order types, name and "On which items?".
- `offer-model.ts`: card shape, filled name, the line under each offer, the example bill and the add up check.
- `parts.tsx`, `moped-icon.tsx`: shared pieces.
