# Products page

Purpose: The shape the owner chose for the list on the Products page, where prices, offers, ready times and sold out are changed (P-3, P-4, P-8, P-9).

Boundary: The list is built (2026-12-24, not deployed): `apps/owner/screens/catalog/`. The page behind a product, the add page and the categories page are not chosen yet, so today’s fields are kept there. Tasks: section 3 of [TASKS.md](TASKS.md). What the page held before: [products](inventory/products.md); nothing there may be lost.

## Chosen on 2026-12-24: everything on every product

Refused first: one product opening in the list, a plain price list and a page per product, because the offer and the ready time could not be seen. Also shown and not chosen: one list switched between price, offer, ready time and sold out; and short words under each name.

- Top: "Products", "?" for help, "+ Add". Under it a search box and category tabs that scroll sideways; the chosen tab is dark with white text.
- Each product: photo, name and its price in a box that can be typed in. Under them one strip: **Offer**, **Ready in**, **Sold out** (switch). An offer not set shows "+". An offer shows its value and "from Sun" while it waits, or "until Thu" while it runs.
- Pressing **Offer** opens a sheet: No offer, % off or New price; what the customer pays; **Starts** and **Ends** (date and time); one line for title, text and label; "Save offer".
- Pressing **Ready in** types the minutes in place; one button at the bottom saves.
- Pressing the photo or the name opens the rest of the product (its own picture choice, not made yet).

## Offer rules that stay as today

- Percent off (whole number, 1 to 90) or a new price below the normal price.
- Empty start means now. Empty end means 7 days after the start. The end must be after the start and after now.
- Title up to 80 characters, text up to 160, one label.

## Built as proposed, the owner has not answered

- One large button at the bottom is always the next step: save what was typed, then "Publish changes". None when nothing is waiting.
- Products customers cannot see (no category, a missing name) are grouped at the top under "Customers don't see these".
- The round quick actions button is hidden on this page. On phones it is today the only way to quick actions; "Schedule an offer" stays in the side menu.

## Where each thing on today's list goes

| Today | New place |
|---|---|
| Row: name, price or "No price", sold out, hidden, "Needs a title", "Not shown: no category" | The product's block; the two faults in the group at the top |
| Price, Ready in, Sold out today | On the block |
| Offer (only in the page editor today) | On the block, and still in the page editor |
| Photo, names, descriptions, category, hidden, details, tags, facts, includes, choices, code, custom fields, duplicate, delete, up and down | Behind the photo or name |
| Add product form | "+ Add" (its page is not drawn yet) |
| Categories, suggested fields | Their own page (not drawn yet) |
| Publish products and its result lines | The bottom button and the line above it |
| How to do this, Show me this page | "?" |

## Choices made while building

- "?" holds "How to do this" and "Show me this page".
- An offer that holds other products, or was built in the Offers editor, is only shown on the product, with a way to Pages.
- A new offer that starts now reaches customers with the next "Publish changes"; one with a later start begins by itself. Publishing from this page puts it on the customer page (read in the server code and checked in the browser before release).
- Deleting a product ends its own offer.
