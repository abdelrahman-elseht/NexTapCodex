# UI refactor of the main pages

Purpose: The complete record behind the redesign of the owner app, the cashier phone, the waiter page and the NexTap staff app.

Boundary: A list of what exists, what is wrong and what is proposed. It approves no design; the owner chooses each design from pictures, and each slice then gets its own folder in `docs/designs/`.

- [TASKS.md](TASKS.md): every task with its level and proof, missing screens, misleading screens, lessons to update, the proposed order and the owner's open decisions. Start here.
- `inventory/`: what each screen holds today, element by element and state by state, with the findings and their proof. Use it as the "nothing may be lost" list of a slice.
  - [cashier](inventory/cashier.md), [waiter and pager](inventory/waiter-and-pager.md), [owner Home, orders, share, Wi-Fi, plan](inventory/ownerhome.md), [products](inventory/products.md), [page editor](inventory/editor.md), [loyalty, team, help, sign-in](inventory/loyaltyteam.md), [analytics](inventory/analytics.md), [staff app](inventory/staffapp.md), [button feedback and motion](inventory/feedback.md)

- [Cashier page, spec](CASHIER.md): the chosen design, its rules and where every old element went.
- [One-order screen, spec](ORDER_SCREEN.md): the chosen design and where every old element went; built, not live.
- [Waiter page, spec](WAITER_SCREEN.md): the owner's chosen shape and how it was built; not live.
- [Connected phones page, spec](PHONES_SCREEN.md): the owner's chosen shape, built in two tabs; not live.
- [Products page, spec](PRODUCTS_SCREEN.md): the owner's chosen shape of the list; not built.
- [Order history page, spec](HISTORY_SCREEN.md): the owner's choice (full orders on the server for 45 days, daily sales money); built, not deployed.
- [Home, spec](HOME_SCREEN.md): the owner's chosen mix for Home; not built.
- [Menus, spec](MENUS.md): the owner's chosen bottom bar, and where every old menu entry goes; not built.
- [Sales page, spec](SALES_SCREEN.md): the owner's chosen charts and sections; built, not deployed.
- [Analytics, spec](ANALYTICS_SCREEN.md): page presses are a line in Sales, the Stats page is gone; built, not deployed.
- [AUTO_MESSAGES.md](AUTO_MESSAGES.md): proposed later step, automatic WhatsApp messages with the café's own Meta account.
- [Page editor, spec](PAGE_EDITOR_SCREEN.md): every screen of the owner's page as chosen; first screen, hours and name, logo and cover built, not live.
- [Loyalty stamps page, spec](LOYALTY_SCREEN.md): three tabs chosen, the rest being chosen; not built.
- [Orders that ring no phone, spec](UNRUNG_ORDERS.md): approved and built (2026-12-24, not live).
- [Team, sign-in and Help, spec](TEAM_SIGNIN_SCREEN.md): the Team page is built, keeping typed text is approved, the rest being drawn; not live.
- [New café setup](ONBOARDING.md): the approved design and the build plan, with each piece's status.

Drawings: where a spec names a picture "in the project files", a copy of the chosen ones is in [the 2026-12-25 handoff](../../runbooks/handoff-2026-12-25/PICTURES.md). The onboarding drawings are in [the 2026-12-26 handoff](../../runbooks/handoff-2026-12-26/PICTURES.md). The newest open work is in [its prompt](../../runbooks/handoff-2026-12-26/PROMPT.md).

Reading the inventory: it describes staging of 2026-12-24. "Reviewer corrections" and "Reviewer notes" at the end of a file win over its text. Picture, spec and log names point to local working files that are not in the repository. All names and numbers in it are test data.

Related: [Help, lessons and page tours](../HELP_AND_LESSONS_SPEC.md). Navigation: Parent [specifications index](../INDEX.md).
