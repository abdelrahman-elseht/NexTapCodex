# Public visitor UI evidence

Purpose: Holds public visitor journey UI checks and rendered browser screenshots at required viewports.

Boundary: Screenshots use synthetic local fixtures and are not production or customer data.

Important files: `public-journeys.test.ts` (prototype profile → catalog → item → cart → WhatsApp flow), `waiter-tour.test.ts` (the waiter page's help tour in Chromium: every state, keyboard, closing when an order arrives, the written steps), `profile-cart-routing.test.ts` (cart arithmetic and handoff URL contract), `public-profile-mobile.png`, and `public-profile-desktop.png`.

Navigation: Parent [tests index](../../INDEX.md).
