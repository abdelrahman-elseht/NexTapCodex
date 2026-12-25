# What to do (Sales page)

The suggestions under Sales: each one is what it is worth, one sentence and one button, the most valuable first. Spec: `docs/specs/ui-refactor/SALES_SCREEN.md` "What to do".

- `index.ts`: the list of suggestions and their order. A new one is its own file added here.
- `waiting.ts`, `stopped.ts`, `together.ts`, `quiet.ts`: one suggestion each, with when it has enough data.
- `page.tsx`: the page, the never-confirmed list and the WhatsApp list. `kept.ts`: what this phone remembers for it. `copy.ts`: words. `types.ts`: shapes.
- An offer button carries what to fill in to the page editor (`screens/live-editor/editors/offer-start.ts`).
- The full-order part is worked out by the Worker (`domain/order-advice.ts`).
