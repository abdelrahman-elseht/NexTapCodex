# Home: what the owner chose (2026-12-25, built 2026-12-24 UTC, not live)

Parent: [specs index](INDEX.md). Tasks: section 5 of [TASKS.md](TASKS.md) (H-1 to H-7). What Home holds today: [ownerhome](inventory/ownerhome.md) §6 and `apps/owner/screens/overview.tsx`; nothing there may be lost.

## Who and why

The owner sees it each time the app opens. Today it is about two screens long, repeats the side menu, and says nothing when no staff phone can ring or changes are not published.

## The page, top to bottom (one screen on a phone)

A mix of three drawings: what needs the owner, today and the order switches, and a tile for every job.

1. Top: business name and language. The bottom bar of [MENUS.md](MENUS.md) replaces the menu button (the Home pictures were drawn before that choice).
2. What needs the owner: the most urgent problem with one large button that fixes it (for example "No staff phone can ring", "Connect a phone"). With nothing wrong: "All set", and no button.
3. When changes wait: their count and "Publish".
4. Today: money, orders and orders waiting. Pressing it opens Order history ([SALES_SCREEN.md](SALES_SCREEN.md)).
5. "Taking orders": Table, Delivery, Pickup. Dark with a tick means open. Pressing one opens today's stop window (rest of today, or until turned on).
6. Tiles, three across: Products, Your page, QR code, Loyalty, Pager devices, Planned changes, Wi-Fi, Wi-Fi sign-ups, How to use. A tile shows one short fact when there is one (sold out count, next planned change, new sign-ups).

## Kept from today, not drawn

- The new-page checklist and the "Finish setting up" card, for new pages.
- The list of orders being made and the export reminder.
- "Copy the editing link" (one link, for the team, not for customers) moves to More ([MENUS.md](MENUS.md)).
- A page without table or in-store orders hides the rows and tiles that do not apply, as today.

## For the build

- Show only what the app can really know. Check each fact (live, waiting changes, staff phone, today's totals) against its source.
- The new facts should join the request Home already makes (`apps/owner/api-batch.ts`); measure the cost before adding any read.
- Today's money needs the stored orders of Order history.
- A team member sees only what they can use (H-5).
- Lessons, Help and `data-help` anchors change with the page.

The menus are chosen: [MENUS.md](MENUS.md).

## As built

Screen: `apps/owner/screens/overview.tsx` and `screens/home/`. One read, `GET /owner/businesses/:businessId/pages/:pageId/home` (`workers/phase1-foundation/src/domain/owner-home.ts`), counts only. It leaves in the same batch as the switches' and setup card's reads, and is asked again only when an order reaches this phone or the app comes back to the screen.

Different from the drawing, because the app cannot know more:

- Waiting changes have no count. The line says "Changes not published".
- Under "No staff phone can ring" it says that new orders show in the app and no phone rings (orders are kept since F-4).
- The order switches list only the order types the page offers. The on-site one is "Table"; its stop window says "On-site".
- The setup card is one folded line once setup is finished, and open while it is unfinished.
