# Loyalty gift built by the owner (option B): a TRIAL, merged only on the owner's yes

Order of work: plan (Opus 5.6, high) -> code (Sonnet 5.6, high) -> user-like test (Haiku, high). Starts when an agent slot is free (three at most).
Base: claude/happy-albattani-myxtis at the time of start. Own worktree S/try/gift, branch local/gift. Push nothing.

## Goal
The owner builds the loyalty gift in the same builder as the checkout offers. A guest with a full card uses it in the cart. It shows
on the cart, receipt, pager, staff order and WhatsApp text, and is used up once, when staff confirm.

## Decided by the owner
- One gift per café now, stored so several gifts can come later without redoing it (option C).
- Kinds: item free, item or second item at a percent off, buy X get Y (same or other items), percent or amount off the order,
  free delivery, and a combo of items at a fixed price.
- Maximum discount is OPTIONAL: an empty field by default, meaning no maximum. Never required, no nagging. It applies to percent gifts.
- The QR code and staff "Give" stay for guests who order at the counter. Today's text-only gift keeps working unchanged.

## Proposed to the owner with option B (they said yes to B)
- The gift needs the code held on the guest's own phone. A typed phone number is never enough.
- A cancelled or refused order gives the gift back. The same gift is never used twice (two phones, two tabs, a counter scan
  while an order waits, a repeated confirm).
- A guest who already filled the card keeps the gift promised then, if the owner changes it later.
- The owner chooses whether the gift adds up with other discounts.

## Rules
- Reuse domain/order-deals.ts, order-pricing.ts, cart-order.js amounts and the offer builder. One pricing rule; guest and server agree
  to the minor unit. Discounts come before service and tax, listed right after the subtotal.
- cart.js and cart-order.js are at their size limits: guest code goes in its own small file, loaded only for a guest with a gift ready.
  Raise no limit. No effect on first load for anyone else (slow 3G and CPU 4x).
- As few D1 and order book writes as possible, no polling. Measure rows and requests per order without a gift (must not change) and with one;
  monthly at 9M orders, 8 stamps a gift, 50% and 100% of orders stamped. The estimate told to the owner: about $1 to $3 a month.
- Any D1 migration is additive; say what it is before writing it.
- Open points the plan must settle or bring back: what the guest sees if the gift is refused at confirm; phone change; group orders and whose
  gift counts; whether a gift order earns a stamp; the loyalty minimum with a gift; gift item sold out or removed from the menu.

## Added by the owner (after yes to B)
1. One gift, one use, recorded. A gift used in the cart can never also be given by the QR code, and the other way round.
   - From the moment an order with the gift is sent, the gift is held by that order. A staff scan or a phone-number look-up then says
     it is in a waiting order (table or name) and has no Give button. A second order cannot use it either.
   - Staff confirm the order: used. Cancelled, refused or never answered: free again, both ways.
   - Staff gave it by QR first: the cart drops it, and an order already carrying it is refused before the guest thinks it is free.
   - The record says how it was used (order or counter), when, and by which staff member. Owner totals count it once.
   - The order book is per page and the card per business: cover two branches at once. The plan compares holding on the card (one
     extra write per gift order) with checking the order book at the scan, with races and cost, and picks one.
2. The gift screen says plainly what to do, in few words. Draft copy, EN and AR (Arabic for the owner to approve):
   - Title: the gift's own name, as the approved box shows it.
   - Button: "Use it now" / "استخدمها الآن". It turns the gift on in the cart: a free item is added by itself and the cart opens; a
     discount opens the menu with the gift on. If the item needs a choice (size, milk), its window opens first.
   - Under the QR code: "Or show this code to staff. It's saved for your next order." / "أو اعرض هذا الكود على الموظف. هديتك محفوظة لطلبك القادم."
   - Not used now: the next cart shows one line with the same button. Never applied without the guest's tap.
   - A café with a text-only gift has no button: "Show this code to staff" only.
   - "Saved" must be true: if it lives on this phone only, say in the plan how it comes back after cleared data or on a new phone.
   The approved box animation, its timing and sound stay exactly as they are; the button and line come with the code, after it.
