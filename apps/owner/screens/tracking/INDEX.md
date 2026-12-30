# Analytics tracking model

Parent: [owner screens index](../INDEX.md). This folder owns the types of the page's counted buttons and menu items that the Analytics screen uses to name report rows. Since the tier plan (2026-12-14) there is no "What to track" screen: with Pro every button and menu item is counted (the analytics pack), and without it nothing is. Which buttons exist is decided by the Worker (`workers/phase1-foundation/src/domain/profile-tracking.ts`).

- `tracking-model.ts`: response types and `labelFor`.
