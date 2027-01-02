# Cashier phone: example orders

Parent: [cashier mode](../INDEX.md). The real open order drawn with made-up data, so a cashier learns each case without waiting for it. Addresses: `/owner/help/examples` (the list) and `/owner/help/example-<case>`. Spec: `docs/specs/HELP_AND_LESSONS_SPEC.md`, "Example orders".

- `cases.ts`: the cases by tab, which ones this café has, and the made-up order of each. Its ids are not order ids and its phone number is nobody's.
- `page.tsx`: the list (with the ticks of this visit) and one case. Lazy.

The words are in `../../../help/topics/example-tours.ts`.

An example is safe in three ways, and each stays: the order is `inert` and its container stops every press; `Place.example` (`../orders/requests.ts`) has no working request and no check; the made order's record is passed in, not read or written. `../cashier-work.tsx` closes the page when a real order rings or waits.

Tests: `tests/ui/owner/cashier-examples.test.tsx` (every case in a browser, both languages), `tests/unit/help-tours.test.ts` (words).
