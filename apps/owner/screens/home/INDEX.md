# apps/owner/screens/home

The parts of the owner's Home ([spec](../../../../docs/specs/ui-refactor/HOME_SCREEN.md)); `../overview.tsx` puts them together and owns the one read (`GET …/home`).

| File | Holds |
|---|---|
| `status.tsx` | The most urgent problem with its one button, or "All set" |
| `publish-line.tsx` | "Changes not published" and Publish; loaded only when changes wait |
| `today.tsx` | Today's money and orders; opens Order history |
| `tiles.tsx` | A tile for each job this person may open, with one short fact |
| `texts.ts` | English and formal Arabic words that carry a number |

The order switches are `../../order-stops/order-stops-card.tsx` with `variant="switches"`.
