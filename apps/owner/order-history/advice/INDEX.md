# What to do (Sales page)

The suggestions under Sales: each one is what it is worth, one sentence, what to do about it and one button, the most valuable first, coloured by its tone (`../change.tsx`). Spec: `docs/specs/ui-refactor/SALES_SCREEN.md` "What to do".

- `index.ts`: the list of suggestions and their order. A new one is its own file added here.
- `waiting.ts`, `stopped.ts`, `together.ts`, `quiet.ts`, `busy.ts`, `falling.ts`, `slow.ts`, `once.ts`, `price.ts`, `offer.ts`, `unsold.ts`: one suggestion each, with when it has enough data. `totals.ts`: the sums they share from the daily totals.
- `page.tsx`: the page, the never-confirmed list, the WhatsApp lists, the busy hours and the items not selling. `kept.ts`: what this phone remembers for it. `copy.ts`: words. `types.ts`: shapes.
- An offer button carries what to fill in to the page editor (`screens/live-editor/editors/offer-start.ts`).
- The full-order part is worked out by the Worker (`domain/order-advice.ts`). Which hours are quiet and which item fell is `domain/offer-ideas.ts`, shared with the Telegram bot.
