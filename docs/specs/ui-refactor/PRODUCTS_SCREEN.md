# Products page

Purpose: The shape the owner chose for the list on the Products page, where prices, offers, ready times and sold out are changed (P-3, P-4, P-8, P-9).

Boundary: The list, the product page, the add window and category editing are built (2026-12-25, not deployed): `apps/owner/screens/catalog/`. Not built: the owner's own sticker picture (it needs a server change). Tasks: section 3 of [TASKS.md](TASKS.md). What the page held before: [products](inventory/products.md).

## Chosen on 2026-12-24: everything on every product

Refused first: one product opening in the list, a plain price list and a page per product, because the offer and the ready time could not be seen. Also shown and not chosen: one list switched between price, offer, ready time and sold out; and short words under each name.

- Top: "Products", "?" for help, "+ Add". Under it a search box and category tabs that scroll sideways; the chosen tab is dark with white text.
- Under "All", products sit below one heading per category with its count, "+ Add here" and "Edit". A single category's tab shows that one heading with its "Edit".
- Each product: photo, name and its price in a box that can be typed in. Under them one strip: **Offer**, **Ready in**, **Sold out** (switch). An offer not set shows "+". An offer shows its value and "from Sun" while it waits, or "until Thu" while it runs.
- Pressing **Offer** opens a sheet: No offer, % off or New price; what the customer pays; **Starts** and **Ends** (date and time); the **sticker** and its words; one line for title and text; "Save offer".
- Pressing **Ready in** types the minutes in place; one button at the bottom saves.
- Pressing the photo or the name opens the product card below.

## The product card (chosen 2026-12-25)

A mix of two drawings: the card with "Edit" on each group, and one button that asks what is being added. Refused: every control on the card at once.

- The page looks like the customer's item window: photo ("Change photo"), name, price, description, then the offer line with its sticker and "Change" (opens the offer sheet).
- "More photos" (built 2026-12-26, only when there are any): the extra photos and the choice photos, each with "Remove photo", kept by "Save".
- Each choice group is a box as the customer sees it: name, Required or Optional, "Choose 1" or "Choose up to 2", its choices, and **Edit**.
- At the bottom: **+ Add to this item**, then "Save".
- Add asks "What are you adding?": **A choice they must make** (starts as required, one), **Extras** (starts as optional, several), **Items from your menu** (optional).
- Items from your menu (2026-12-27, full-test fix): the new group's title is above the list's main button as "Title guests see", filled in both languages ("Add something with it"); a press opens the two boxes. Before, the boxes were under the whole menu and owners never saw them.
- The group window (from Add or Edit): group name; "Must the customer pick?"; "How many can they pick?" with "Up to"; each choice with its added price and remove; "+ Type a choice" and "+ From your menu"; "Done".
- Menu items are picked from a list with photos. Each takes its menu price, is free, or has another price.
- Not drawn, and nothing on today's product may be lost: Arabic names per choice and group, sold out and photo per choice, and the rest of the product's fields.

## Adding a product and categories (chosen 2026-12-25)

Refused: opening the whole product card empty, and choosing several photos first.

- "+ Add" (or "+ Add here", which fills the category) opens a short window over the list: photo, name in English and Arabic, price, category chips with "+ New".
- "+ Add options, extras or items" in that window asks the same "What are you adding?" as the product card and uses the same group window and menu item list. Added groups show as one line each with "Edit".
- "Add and next" saves and empties the window for the next product; "Add and close" saves and returns to the list.
- The product code, required today, is filled in automatically and can be changed on the product card.
- "Edit" on a heading opens that category: both names, photo, move up, move down, delete. "+ New category" sits under the last heading.
- Deleting a category that has products first asks which category they move to (today it only refuses).

## Sold out list and Undo after delete (chosen and built 2026-12-26)

The owner's condition: no added cost. No new saved data, no database change, no added read or write in normal use.

**Sold out today (P-6, X-4).** For the owner, at the start or end of the day: today every product has to be scrolled to find which switches are on.

- One line above the first category, only when something is sold out: "Sold out today · 3", "See all".
- It opens a bottom sheet: "Customers can’t order these. They come back by themselves at 4 AM.", then photo, name and "Sell again" per item, and one button "Sell all 3 again" (the number is the real count).
- The list comes from `GET /catalog`, which already carries `soldOutUntilUtc`.
- "Sell all" is one request (`POST /catalog/sold-out/clear`) that names the items in the sheet, clears their rows in one delete and republishes the live page once, with the same rights as the single switch. Never loop the single request. Naming them keeps an item a cashier marks while the sheet is open. With one item there is no "Sell all" button.

**Undo after deleting a product (P-10).** For the owner, after a wrong press.

- The delete question stays. "You can’t get it back" becomes "You can undo right after".
- After Delete the product leaves the list and a bar says "Cardamom bun deleted" with "Undo" for 10 seconds.
- The delete is held on the phone and nothing is sent until the 10 seconds end, so Undo keeps the photo, offer, sold out mark and choices as they were. If the app is closed inside the 10 seconds, the product stays.
- Ends Undo and sends the delete at once: saving the menu (the delete goes in the same request), saving an offer, Publish (delete first, then publish), deleting a second product (it gets its own 10 seconds) and leaving the Products screen. The sold-out switch saves only itself, so Undo stays.
- At the end of the 10 seconds only the deletion is saved; things typed on other products stay unsaved. A delete that cannot be sent (no connection) brings the product back and says it was not deleted.

**After deleting a category.** It saves at once and has no Undo (holding it back would need its own rules for moved items, unlike one product). The question says where to pick; after it, one line above the bottom button says it for 10 seconds: "“Breakfast” deleted. Its 3 items are now in Bakery."

**A photo over the plan's limit.** Refused as it is added, not at Save: "Upload a new photo" does not open the file chooser and says why. The count comes from what the screen already holds (menu, page draft, offers; limit from the plan already read), with the Worker's rule: a swap is allowed, one more is not. No new request. The Worker still decides.

## The offer sticker (chosen in the offer sheet)

- Styles: Hot deal, New, Limited, Family deal, Combo, Off, Best seller, or the owner's own picture. Words up to 16 characters in each language.
- The seven built-in styles already work for one product. The owner's own picture for a one-product offer needs a server change (`domain/schedule-effects.ts` drops `stickerAssetId` there).
- Fixed 2026-12-25 on the customer page: the words now stay inside every sticker (the round one grows with them, the others wrap).

## Offer rules that stay as today

- Percent off (whole number, 1 to 90) or a new price below the normal price.
- A new price set on one product is that product's price on the customer page while the offer runs: the item shows it struck against the old price and charges it plus its choices. It keeps its deal card in the offers rows, which opens the item itself. Bundles made in the Offers editor stay deals of their own.
- An offer with its own window (a combo, or one item with its own photo or line) asks for each item's choices, then its own; with several items each group says whose it is ("Latte – Size"). Paid choices add to the offer's price. An order line carries 8 choices, so an offer that needs more than 8 required ones is refused at Save with that reason. One saved earlier, or one whose items gain a required choice later, is left off the page at its next publish, and the Offers list says guests can't order it.
- The order's server price refuses any line with a required choice missing (an older page, or a cart kept from before the item asked): the guest's page takes the line out of the cart and asks to confirm again. A waiter's scan flags the line.
- Planned changes offers are percent or amount off on each picked product: guests see them on the product's card in the menu, not in the offers row. Changing the discount type keeps the number typed. Publish says they show "on its items in the menu". An amount or percent off has no choice limit: each item asks its own.
- A guest order whose every line is refused is answered 429 `not_orderable` with words the guest page shows, and the cart is kept (the 409 would empty it and hide its message). An order with a line that has no item id (a page from before server pricing) is delivered unpriced with every line marked `unchecked`: "Price and choices not checked. Ask the customer."
- Empty start means now. Empty end means 7 days after the start. The end must be after the start and after now.
- Built 2026-12-26 (words only, P-23 and P-16): each card in the page editor's Offers list says "Ends on 2 Jan" (the café's day). The Photo library names a photo after the item that uses it, else the category, else what it is for; the name comes in the same media list request. The delete question says "Delete this photo?".
- Title up to 80 characters, text up to 160, one sticker.

## Built as proposed, the owner has not answered

- One large button at the bottom is always the next step: save what was typed, then "Publish changes". None when nothing is waiting.
- A helper without publish access gets no "Publish changes" button: its place says "Someone who can publish has to publish it.", as on Your page. No line on the screen tells them "you publish". The Products lessons end there, and Home says the same about a page that is not live, with no "Publish your page" button.
- Products customers cannot see (no category, a missing name) are grouped at the top under "Customers don't see these".
- On phones the round quick actions button is gone and the bottom bar replaces the side menu ([MENUS.md](MENUS.md)); "Publish" sits above the bar.

## Where each thing went (built)

| Before | Now |
|---|---|
| Row: name, price or "No price", sold out, hidden, "Needs a title", "Not shown: no category" | The product's block in the list; faults at the top under "Customers don't see these", in quiet text |
| No category: find the product, open it, choose | One press on "Put it in:" in that group, then "Save changes" |
| Product code (read only) | "Product code" line on the product page; filled in when added, and can be changed |
| Photo (choose, change) | Top of the product page; the square in the add window |
| English and Arabic title and description, price | "Edit" under the name (the price also stays in the list's box) |
| Category | "Category" line, as chips. An item already in several categories keeps them |
| Ready in, Hidden from customers, Sold out today | Their own lines on the product page (Ready in and Sold out also on the list) |
| Tags, facts, what's included, custom fields | The "Tags" (small chips), "More info" (facts), "Comes with" (one box per thing) and "More details" lines |
| Offer start and end | Typed and shown on the page's own clock, with its name, as on the offer card |
| Option groups: name in both languages, selection, "up to", Required | The group box's "Edit": name, "Must the customer pick?", "How many can they pick?", "Up to" |
| Choices: name in both languages, added price, sold out, add, remove | The same window. A choice can now also be an item from the menu |
| A choice's own photo | Kept as stored. It could not be changed here before either (page editor) |
| Save changes (per product) | The one button at the bottom |
| Duplicate, Delete | Bottom of the product page |
| Up, Down | "Place in the list" line; it moves the item among those under the same heading |
| Add product form | The "+ Add" window |
| Offer (page editor only) | List block and product page, with the sticker; still in the page editor |
| Category panel: names, photo, up, down, delete, add, save | "Edit" on a heading and "+ New category"; each window saves by itself |
| Suggested fields | Bottom of the list, as before |
| Publish and its result lines | The bottom button and the line above it |

The product data has no separate allergen field: allergens are tags or facts, as before.

## Choices made while building

- "?" shows the page's tour, which leads to the written steps; a product's page, the Menu times page and each window (add, from your menu, category, offer, sold out today, menu times, served, choices, and a product's name, price and description) have their own "?".
- An offer that holds other products, or was built in the Offers editor, is only shown on the product, with a way to Pages.
- A new offer that starts now reaches customers with the next "Publish changes"; one with a later start begins by itself.
- Deleting a product ends its own offer.
- Only the name in the page's language is required (the add form used to require both).
- A new optional "only one" group is stored as "up to 1", because the customer page cannot clear a single choice once picked. Stored groups keep their form.
- An order holds 8 choices for one item. More than 8 required groups cannot be added; when everything allowed is more than 8, a note says so.
- A save is refused on the screen when a product code is empty or repeated (the server refused it already).
- Deleting a category in use asks where its items go, moves them and deletes it in one press. With no other category it asks to add one first.
