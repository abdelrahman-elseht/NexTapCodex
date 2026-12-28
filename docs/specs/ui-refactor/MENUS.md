# Menus: what the owner chose (2026-12-25, built 2026-12-24 UTC, not live)

Parent: [specs index](INDEX.md). Task H-7 in [TASKS.md](TASKS.md). Today's menus: [ownerhome](inventory/ownerhome.md) §1 to §5, `apps/owner/workspace.tsx` (`navGroups`), `apps/owner/quick-actions-menu.tsx`.

## Why

There are three menus (side menu, "Actions", the round + button). They repeat each other, and the side menu is longer than a phone screen.

## The new menu on a phone

A bar at the bottom of every owner screen:

| Home | Orders | Products | Your page | More |
|---|---|---|---|---|
| Home ([HOME_SCREEN.md](HOME_SCREEN.md)) | Order history, with its "Orders \| Sales" switch | Products | the page editor (today's "Pages") | everything else |

"More" is one screen with two tiles across:

- No heading: Share & QR code, Planned changes
- Orders: Loyalty stamps, Pager devices
- Customers: Wi-Fi sign-ups, and Page presses only for those who cannot open it inside Sales ([ANALYTICS_SCREEN.md](ANALYTICS_SCREEN.md))
- Settings: Media, Wi-Fi setup, Change page link, People & access, Plan & usage, How to use, Contact NexTap

A team member is offered only what their access opens (`apps/owner/destinations.ts`). Wi-Fi setup is the owner's alone, here and in every link and lesson to it: the screen reads what guests are asked, which the Worker gives no one else.

The open tab is dark with white text. The side menu, the "Actions" button and the round + button are removed on phones. Wider screens keep the side menu; whether they also keep "Actions" and "Quick actions" was not asked, so they stay as today.

## Where everything goes

### Top bar and side menu

| Today | New place on a phone |
|---|---|
| Side menu button | gone; the bar replaces it |
| Language button | stays at the top |
| "Actions" (every page, and the language) | gone; bar, More and the language button |
| Business and page line, and the switcher | one name at the top that opens the same switcher (businesses, pages, retry, sign out); show the page name too when a business has more than one |
| Order history | Orders |
| Loyalty stamps, Pager devices | More |
| Home | Home |
| Share & QR code | More, and a Home tile |
| How to use | More, and a Home tile |
| Pages | Your page |
| Products | Products |
| Planned changes, Media, Wi-Fi sign-ups | More |
| Stats | Orders → Sales → Page presses (More only without orders or without page editing) |
| Wi-Fi setup, Change page link, People & access, Plan & usage | More |
| Contact NexTap | More |
| The "NexTap Owner" logo link | gone |
| "Edit your page" (Home button) | Your page, and a Home tile |
| "Copy the editing link" (Home button) and "Copy workspace link" (+) | one button for the team, in More with People & access (not drawn) |

### The round + button, screen by screen

Each entry that presses a control must have that control visible on its own screen before the button goes.

| Screen | Entry today | New place |
|---|---|---|
| Home | Edit profile; Share & QR code | Your page; More and the Home tile |
| Products | Add product | "Add" at the top of the page |
| Products | Mark items sold out | the switch on each product |
| Products | Add category | "+ New category" |
| Products | Schedule an offer | "Offer" on each product; Planned changes in More |
| Planned changes | New schedule | button on the page |
| Pager devices | Connect this device; Send test ring; Counter mode | controls on the page |
| Order history | Download orders; Show today | buttons on the page |
| Wi-Fi sign-ups | Export CSV | button on the page |
| People & access | Invite collaborator | form on the page |
| any screen | links to another screen (Products, Pages, Order history, Pager devices, Share, Wi-Fi setup, leads) | bar or More |

## For the build

- A page without table or in-store orders: no Orders tab, and no Loyalty or Pager devices in More (as the side menu does today).
- A team member sees only what they can use (H-5).
- Nothing may hide behind the bar: page ends, pinned buttons ("Publish" on Products, the Wi-Fi setup footer) sit above it, with the phone's safe area. Hide the bar while typing, as the + button does today.
- The page editor keeps a way out: show the bar there too unless the editor design says otherwise.
- English and Arabic (RTL); the order of the bar mirrors.
- Lessons, page tours and Help that point at the menu button or the + button (`nav.menu`, `tour.quick`) change with the page.
- The cashier, waiter and customer pages are not affected.

## As built

- `apps/owner/bottom-bar.tsx` (the bar), `apps/owner/screens/more.tsx` (More), `apps/owner/destinations.ts` (every screen's name, icon and who may open it).
- A team member's screens come from their grants on the page (`capabilities` in `/owner/discovery`). The server still checks every request.
- `apps/owner/phone.css` sets `--nx-bar`, the bar's height while it shows. Anything pinned to the bottom of an owner screen on a phone sits at `bottom: var(--nx-bar, 0px)`.
- Wider screens are as before: side menu, "Actions" and "Quick actions".
