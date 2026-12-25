# Stop orders

Parent: [owner application](../INDEX.md). The "Orders now" card: stop one order type, or all, for 30 minutes, for the rest of the café's day or until turned on again, and turn them on again. Shown first on Home (in-store pages) and on Pager devices, and on a cashier phone once a cashier signed in (`../screens/counter/cashier-app.tsx`). Server side: `workers/phase1-foundation/src/routes/owner-order-stops.ts`, `domain/order-stops.ts`.

- `order-stops-card.tsx`: the card. Read when it appears and after a change (no polling); a stop that ends on screen turns to Open by the clock. "Open" only means not stopped.
- `stop-sheet.tsx`: what stops and until when. With more than one order type "what" starts empty.
- `texts.ts`: the pure rules (which lines show, ended stops, the café's time zone) and the English and Arabic words.
- `sources.ts`: the owner's request and the cashier phone's.

Rules: below tier 3 the card shows only while a type is still stopped, with no "Stop orders". A live page that does not follow order times yet gets no stop, only the note to publish it once.

`order-stops-card.tsx` with `variant="switches"` is Home's short form: one button per order type.
