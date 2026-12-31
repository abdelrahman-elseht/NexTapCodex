# A customer's gift on an order (staff app)

Parent: [owner app](../INDEX.md). What staff see of a gift put on an order, or asked for. The cashier's flow that asks and applies it is `../screens/counter/orders/gift-panel.tsx`; the rules are the Worker's (`workers/phase1-foundation/src/domain/loyalty-gift-counter.ts`, `loyalty-gift-ask.ts`).

| File | Owns |
| --- | --- |
| `store.ts` | Each order's gift and request as last heard (card check, live `gift` message, the cashier's calls), kept on the phone for two days; the order as read with it (`giftedOrder`) |
| `words.ts` | The words in English and Arabic, one reason for each refusal code |
| `summary.tsx` | The gift and the new total, on the cashier's open order and the owner's order page |

Tests: `tests/unit/owner-order-gift.test.ts`, `tests/ui/owner/cashier-gift.test.tsx`.
