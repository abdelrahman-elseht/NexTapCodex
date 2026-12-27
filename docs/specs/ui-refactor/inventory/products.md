# P — Products, media and planned changes (owner app)

Audit agent P. Code read in `uiux` (read only). Browser runs on the local owner app (phone 390x844, English unless marked; Arabic for the first empty catalog, the 12-item catalog, the open product, Schedules and Media). Specs and shots: `audit/products/` (`p01`…`p13`, screenshots in `.../products/shots/<spec>/`). Labels: PURPOSE, COMPETING, CROWDED, SPEED, FEEDBACK, MOTION, WORDS, LAYOUT, DUPLICATE, BUG, MISLEADING, MISSING. "[seen]" = checked in browser; "[code]" = read in code only.

Screens in this area:
- P1 Products (Catalog) screen — `apps/owner/screens/catalog.tsx`, `catalog/index.tsx` (route `/catalog`)
- P2 Product row and its open editor — `catalog/product-card.tsx`
- P3 Save changes button (per product) — `catalog/save-changes.tsx`
- P4 Publish products and its result lines — `catalog/publish-status.tsx`, `publish-feedback.tsx`
- P5 Add product form — inside `catalog/index.tsx`
- P6 Categories panel (Catalog screen) — `catalog/categories-panel.tsx`
- P7 Details, tags, facts, Includes, options (Catalog screen) — `catalog/product-advanced.tsx`
- P8 Sold out today switch — `live-editor/editors/sold-out-switch.tsx`
- P9 Ready in field — `live-editor/editors/prep-time-field.tsx`
- P10 Tags picker — `live-editor/editors/product-tags-picker.tsx`
- P11 Suggested fields — `catalog/suggested-fields.tsx`
- P12 Photo picker (library and upload) — `live-editor/editors/photo-picker.tsx`
- P13 Photo crop screen (card and item-window crops) — `live-editor/editors/photo-crop-screen.tsx`
- P14 Photo library screen (Media) — `screens/media.tsx`, `media-upload.ts`
- P15 Product editor in the page editor (live editor dialog) — `live-editor/editors/catalog-products-editor.tsx`
- P16 Option groups editor (live editor) — `live-editor/editors/option-groups-editor.tsx`
- P17 Size chart editor — `live-editor/editors/size-chart-editor.tsx`
- P18 Category editor (live editor) — `live-editor/editors/catalog-categories-editor.tsx`, `category-photo-field.tsx`
- P19 Import (file, text, photos) — `live-editor/editors/catalog-import-editor.tsx`, `catalog-import-preview.tsx`, `flavour-merge.tsx`
- P20 Planned changes screen (Schedules) — `screens/schedules.tsx`
- P21 Schedule labels, save and publish words — `schedule-labels.ts`, `schedule-editor.tsx`, `schedule-time.ts`

Shared facts used below:
- Owner app Products screen has no search, no filter, no sort, no bulk action, no undo. [seen: no search input on P1, `SEARCH_INPUTS 0`]
- Product photos: the Catalog row and the page editor both use the same photo picker (P12).
- Limit: a catalog holds 300 products (`CATALOG_PRODUCT_LIMIT`). Photos: plan limit (`image_count_limit_exceeded`).

---

## P1 Products (Catalog) screen — route `catalog`, file `screens/catalog/index.tsx`

1. **For**: the café owner (or a manager with menu access) who sets up and keeps the menu. Opened from the sidebar "Products"; the home of product work. Common job: change a price, mark something sold out, add a new item, publish.
2. **Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Header "Publish products" | Sends the saved draft to the guest page (`POST /catalog/publish`) | Guest menu; result lines under the header (P4) | Always (disabled while saving or publishing) | Main |
| Help "How to do this" / "Show me this page" | Lesson / tour | Help | Always | Rare |
| "Products · N" frame title | Count of products in the draft | — | Always | — |
| Product rows (one per product, closed `<details>`) | Shows name, price or "No price", "Sold out today", "Hidden"; badges "Needs a title", "Not shown: no category" | Tap row to open the editor (P2) | Per product | Main |
| Add product form: Product code, Price (optional), English title, Arabic title, Category select, Add product | Adds a product to the draft and saves the whole draft at once | Draft (not guest menu) | Always; Category shows only when categories exist; with none a note says "Customers only see products that are in a category. Add a category below first." | Main |
| Categories section (P6) | Category names, Up/Down, Delete, photo, Add category, Save categories | Draft | Always | Second |
| Suggested fields section | Shows field suggestions for the business type with "Add field" | Custom fields | Only when the business type has suggestions not yet added | Rare |
| Floating round "+" (Open quick actions) | Quick actions menu, drawn over the page's right bottom | — | Always | Second |
| Top bar "Actions", language toggle "العربية" | App chrome | — | Always | — |

3. **States**

| State | How it happens | What the person sees (quoted) | What they can do | Picture |
|---|---|---|---|---|
| First time / empty, no products, no categories | New café, no menu | "Products · 0"; "No products in this catalog" / "Add the first product to this page's catalog."; the Add product note "Customers only see products that are in a category. Add a category below first." | Add product, add category | shots/p01/01-empty-en.png (seen); shots/p01/04-empty-ar.png (seen, Arabic) |
| Publish with nothing saved | Tap Publish products on empty catalog | "Published. Your customers see it now." + "Open the live page" | — | shots/p01/02-publish-empty-en.png (seen) |
| Add product with no category | Add without choosing a category | "Product added to the catalog draft"; row shows "No price" and badge "Not shown: no category" | Fix the category on the row | shots/p01/03-add-no-category-en.png (seen) |
| Add product missing Arabic title | Leave Arabic title empty | Browser's own "fill this in" bubble; no note in the page | Fill it | [seen] (text only) |
| Normal, 12 items | Menu of 12 | Rows of name + price; 12 rows then Add product form and Categories below | Open rows | shots/p02/*, shots/p13/01-catalog-12-ar.png (Arabic, seen) |
| 100 items | Menu of 100 | "Products · 100"; page height 10,698 px (about 12.7 screens of 844) | Scroll | shots/p10/01-100-phone-en.png, 02-100-desktop-en.png (1280), 03-100-320-en.png (seen) |
| At the limit, 300 items, add one more | Add product at 300 | Notice "Something went wrong. Try again." (generic) | Nothing useful | shots/p10/04-limit-300-en.png (seen) |
| Loading | Opening screen | "Loading catalog" (LoadingState) | — | [code] |
| Load failed | Network or server | Error state with retry ("catalog_load_failed") | Retry | [code] |
| Feature not in plan (tier 1) | Plan below catalog | FeatureGate message | — | [code] |
| Saving (whole draft) | Add product, Duplicate, Delete, Up/Down, Save categories | Buttons read "Adding…" / disabled; no spinner on the row | Wait | [code] |
| Saved | Draft saved | Notice "Catalog draft saved." at the top of the page | — | [seen] (P3) |
| Blocked save | A product has an empty title or a bad price | "Nothing was saved: N product(s) need a fix first. They are open and marked in red." at the top; the page scrolls to it | Fix the product | [code] |
| Conflict with another phone | Save after another phone saved | Row message "Products changed elsewhere. Note your changes, reload, and make them again." (P3) | Reload by hand | [seen] (P09a) |
| Stale page after a conflict | Typed change while conflict shown | Typed value still on screen until reload; after reload the other phone's version shows | — | [seen] |
| Offline | Connection lost | "Couldn't reach NexTap. Check your internet connection and try again." (generic error text) | Retry | [code] |

4. **What happens by itself**: a product that was sold out returns at 4 AM (branch time) without a tap; another phone's change is not shown until reload (no live refresh of the product list) [code: the screen loads once per open]. Sounds, vibration: none in this screen [code].

5. **Findings**

- **MISLEADING (high)** — Publish products on an empty catalog says "Published. Your customers see it now." with "Open the live page". Guests see no items. [seen P01]
- **MISLEADING (high)** — At 300 products the Products screen says "Something went wrong. Try again." The real reason (a catalog holds 300 products) is written in the live editor (`catalog-api.ts`) but not in this screen: `catalog_product_limit` is missing from `apps/owner/error-text.ts`, so the code becomes the generic text. [seen P10b; code error-text.ts]
- **MISSING (medium)** — No count against the limit: the header shows "Products · 300" and nothing says "of 300", so the owner finds the limit only when add fails. [seen]
- **MISSING (high)** — No search and no filter in the products list. A 100-item menu is one long list of 10,698 px; finding one item means scrolling. [seen P10a]
- **SPEED (high)** — To change one price: open row (1), tap price (2), type, tap Save changes (3), then Publish products (4) = 4 taps plus one publish (5 with Publish) before guests see it. Each other item costs the same again: there is no bulk edit. [seen P02]
- **LAYOUT (medium)** — The floating "+" quick-action button sits over the right edge of product rows (over "Butter croissant" in the 12-item screenshot). [seen shots/explore/part0.png]
- **LAYOUT (medium)** — The "New here? See this page in 4 steps" tour card covers the bottom of the screen on first use; it hides the Add product form until dismissed. [seen; dismissed in all shots except where noted]
- **CROWDED (medium)** — The screen stacks Products, Add product (5 fields), Categories (with 2 inputs and photo per category), and Suggested fields in one scroll. Add product sits below 12+ rows, so a new item is a long scroll away. [seen: Add product at about 1,360 px in the 12-item page]
- **DUPLICATE (medium)** — Two product editors exist: this screen's row editor (P2) and the page editor's product dialog (P15). Each has fields the other lacks (see P15 findings). Categories also exist twice (P6 and P18). [code]
- **FEEDBACK (medium)** — Duplicate, Delete, Up and Down save the whole draft at once; the only confirmation is the notice "Catalog draft saved." at the top of the page, far from the row. [seen P03]
- **MISLEADING (medium)** — The page notice after any product action says "Guests see it as sold out and can't order it. It comes back by itself at 4 AM." (see P8). Every notice read by a screen reader or by a check was this sentence; the real notice is hidden under it. [seen P03, P09a, P06, P11b]
- **MISSING (high)** — No undo. Delete removes the product at once (it is saved to the draft, not the guest page), the dialog says "You can't get it back." Duplicate and move also have no undo. [seen P03: no button named undo; dialog text "Guests still see it until you publish. You can't get it back."]
- **MISSING (medium)** — No "publish is needed" summary: after edits the screen does not list which products changed since the last publish. Only the line "Your newest changes are not included. Save them, then publish again." appears after a publish. [seen P02]
- **MISSING (medium)** — The screen does not say how many products are sold out today or hidden. [code]
- **MISSING (medium)** — No way to reload after a conflict: the text says "reload" but no Reload button is there. [seen P09a]
- **Not seen** — "Nothing to save" state: the Save changes button is enabled while idle (disabled only while saving, with a title or price error, or a typed zero Ready in) [code save-changes.tsx], so saving an unchanged product sends a save. Not run in browser.

---

## P2 Product row and its editor (Catalog screen) — `catalog/product-card.tsx`

1. **For**: the owner, to look at or change one product. Opened by tapping the row.
2. **Everything on it** (in order inside the open row)

| Item | What it does | Saves / leads | Shown when | Main / second / rare |
|---|---|---|---|---|
| Row summary: name, price line, "Sold out today", "Hidden", badges | Read-only view | — | Always | Main |
| "Product code: <code>" | Shows the code | — | Always | Rare |
| Photo (P12) | Choose / Change photo | `imageAssetId` in draft; upload separately | Always | Main |
| English title, Arabic title | Name (max 200) | Draft | Always; red "Needs a title" and "English title is required." when the page language is empty | Main |
| English description, Arabic description (max 2000) | Description | Draft | Always | Second |
| Price (optional) | Decimal price; blank hides the price | Draft; row updates at once | Always; errors "Price must be at least 0, with up to two decimal places." | Main |
| Category select (No category, each category) | One category | Draft | Always | Main |
| Ready in (P9) | Minutes | Draft (details) | Always | Second |
| Hidden from customers (checkbox) | Hides the product | Draft | Always | Second |
| Sold out today (switch) (P8) | Sold out until 4 AM | Live, saved at once | Always | Main |
| Product details, tags, facts, includes (P7) | Details | Draft | Always | Second |
| Options (P7) | Option groups and choices | Draft | Always | Second |
| Custom fields from the business type | Extra fields (text, number, yes/no, choice list, multi choice) | Draft | When the type has them | Rare |
| Save changes (P3) | Saves the whole draft | Draft | Always | Main |
| Duplicate | Copies the product as "<name> (copy)" / "(نسخة)" with code "<code>-copy" | Draft, saved at once | Always | Second |
| Delete (confirm dialog) | Removes it from the draft | Draft, saved at once | Always | Second |
| Up / Down | Moves one place | Draft, saved at once | Up disabled on first, Down on last | Second |

3. **States**

| State | How it happens | What the person sees | Can do | Picture |
|---|---|---|---|---|
| Closed row | Default | Name, price line | Open | shots/p01 |
| Open, normal | Tap row | Full editor | Edit | shots/p04/01-crop-card-en.png (product open); shots/p13/02-product-open-ar.png (Arabic, seen) |
| Needs a title | English title cleared | Badge "Needs a title"; field error "English title is required."; row opens by itself after a blocked save; Save changes disabled | Type a title | shots/p11/04-needs-title-en.png (seen P11b) |
| No category | none chosen | Badge "Not shown: no category" | Choose | [seen] |
| Price typed but not saved | typing | Row price changes at once (e.g. "Espresso 50.00") with no note; Save changes stays "Save changes" | Save | shots/p02/01-price-typed-unsaved-en.png (seen) |
| Saving | tap Save | "Saving…" (spinner) for at least 400 ms, button disabled | — | [code] |
| Saved | ok | Button "Saved"; line "Saved. / Only you see it until you publish" | — | shots/p02/02-price-saved-en.png (seen) |
| Saved and published since | publish | Line says "Only you see it" no longer (code) | — | [code] |
| Not saved (conflict or error) | conflict | "Not saved. Try again" button outline red; line "Not saved. Products changed elsewhere. Note your changes, reload, and make them again." | retry | [seen P09a] |
| Not saved: invalid choice | an empty choice row or empty group | "Not saved." + "Catalog contains invalid category or product data." (the same generic text for any bad option) | No pointer to the bad row | [seen P11: shots/p11/03-invalid-group-en.png] |
| Delete dialog | tap Delete | Title "Delete <name>?"; "Guests still see it until you publish. You can't get it back." (or without the first sentence when the product is not on the guest menu) | Cancel / Delete | shots/p03/02-delete-dialog-en.png (seen) |

4. **What happens by itself**: nothing on the row changes by itself except "Sold out today", which turns itself off at 4 AM. A sold-out change from the page editor shows here only after the screen is reopened [code].

5. **Findings**

- **SPEED (high)** — Opening a row, then the price box, then Save: 3 taps for one price, plus Publish (see P1). [seen]
- **FEEDBACK (medium)** — The price shown in the row changes before Save; guests do not see it until Publish. The "Only you see it until you publish" line appears only after Save, so between typing and Save nothing says the row is not yet saved. [seen P02]
- **MISLEADING (high)** — Typed changes are lost without warning. Leaving the screen (opening another screen by its address, or reload) with an unsaved price drops the change silently; there is no leave prompt. [seen P09b: 123 typed, back shows 85.00; no dialog]
- **MISLEADING (medium)** — After a Not saved conflict the typed value stays in the box, so the owner may think it is saved. The reload shows the other phone's version and the typed value is gone. [seen P09a]
- **BUG (medium)** — Save changes is disabled while a title is empty, and the reason is only the red field text; the button gives no hint, and the publish button still works. [seen P11b]
- **WORDS (medium)** — The invalid choice message "Catalog contains invalid category or product data." does not say which option or choice is wrong. An option choice left empty by "Add choice" (no words typed) blocks the whole product save with this text. [seen P11: two empty choices]
- **LAYOUT (low)** — The open product editor is long; Save changes sits in the middle and Duplicate / Delete / Up / Down at the bottom. Height not measured. [seen shots/p03/01]
- **Not seen (low)** — Whether Duplicate copies sold-out state, tags and facts: code copies the product object; not checked in browser. [code: duplicateProduct]
- **MISSING (medium)** — No way to remove a product photo: the picker has only "Choose photo" / "Change photo". A wrong photo can only be replaced. [seen P04: only Choose/Change; the only Delete is the product's own]
- **MISSING (medium)** — No undo for delete (see P1).
- **MISSING (medium)** — The row cannot be hidden for a time (only "Hidden from customers", on or off).

---

## P3 Save changes (per product) — `catalog/save-changes.tsx`

1. **For**: the owner after editing one product.
2. **Everything on it**: one full-width button "Save changes" (size touch-lg); a line under it, reserved space (min height), for "Saved. / Only you see it until you publish" or "Not saved. <reason>".
3. **States**: idle "Save changes"; saving (spinner, label "Saving…" for screen readers, cannot be pressed, stays focused); saved "Saved" with a check; failed "Not saved. Try again" (outline, red) with the reason under it. Published since: the "Only you see it" line is removed.
4. **What happens by itself**: a failed save of one product is cleared by any later successful save of any product (the whole draft is sent) [code: draftSaved()].
5. **Findings**
- **FEEDBACK (low, good)** — The line under the button keeps its space, so nothing moves. [code]
- **WORDS (low)** — "Only you see it until you publish" means the saved change is not yet on the guest page; the button's word "Saved" can be read as "live". [seen P02]
- **MISLEADING (medium, code)** — Save always saves the whole draft, so pressing Save on product A also saves unrelated unsaved edits on product B. The product's own line says "Saved" for A only. [code: sendDraft sends the whole draft; keepTypedSince keeps typing done during the request]
- Not seen: failed-save reason text other than the conflict text.

---

## P4 Publish products and its result lines — `catalog/publish-status.tsx`, `publish-feedback.tsx`

1. **For**: the owner after saving products; the one button that makes product changes live.
2. **Everything on it**: header button "Publish products" (busy label "Publishing…" with spinner); a live region under the header with the result; links "Open the live page", "Publish your page", "Get your page link".
3. **States** (with what is seen)

| State | How it happens | What the person sees | Picture |
|---|---|---|---|
| Not published (page never published) | Catalog saved but page not published | "Products saved for your page. Customers can't see them until you publish the page." + link "Publish your page" | shots/p08/01-not-published-page-en.png (seen P08a) |
| Empty catalog published | Publish with no products | "Published. Your customers see it now." | shots/p01/02 (seen) — MISLEADING |
| Live | Worker confirms guest page updated | "Published. Your customers see it now." + "Open the live page" | shots/p08/05-publish-slow-done-en.png (seen) |
| Delayed | Guest copies written later (cron) | "Published. Your customers may see it in a few minutes." + link | [code] |
| Waiting (publishing) | Pressed | Button "Publishing…" (spinner) | shots/p08/04-publish-slow-during-en.png (seen, label) |
| Slow (over 8 seconds) | still running | "Still publishing. Keep this screen open." | [code, publish-feedback.tsx SLOW_PUBLISH_MS=8000] |
| Failed (refused by name) | Worker refuses | "Not published. <reason> Customers see no change, and your saved products are safe." | [code] |
| Failed with no word from the Worker (500, connection lost) | request ends with no answer | "We couldn't confirm that it was published; it may have worked. Check your page, or publish again." + "Get your page link" | shots/p08/02-publish-failed-en.png, 03-publish-unconfirmed-en.png (seen, a 500 and a dropped connection both show this) |
| Newer changes left out | Unsaved edits on screen when published | "Your newest changes are not included. Save them, then publish again." (after the published line) | shots/p02/03-publish-with-unsaved-en.png (seen) |

4. **What happens by itself**: publish results stay until the next catalog change; the page-level state resets on the next change [code].
5. **Findings**
- **MISLEADING (high)** — "Published. Your customers see it now." appears for an empty menu, and also appears in the same box as "Your newest changes are not included" (two opposite messages). [seen P01, P02]
- **MISLEADING (medium)** — A 500 error from the server is worded as "we couldn't confirm; it may have worked", which is the same text used for a dropped connection; the owner cannot tell a refusal from a lost answer, and the "Not published" wording only shows for named refusals. [seen P08b: 500 showed the unconfirmed text]
- **FEEDBACK (medium)** — The result box sits under the header, above the products list; after a publish the screen does not scroll to it (the schedules screen does). The owner who pressed Publish low on the list sees nothing. [code: index.tsx has no scrollIntoView for publish]
- **WORDS (low)** — "Customers can't see them until you publish the page" vs Publish products (for the menu) vs Publish your page (page) vs Publish schedule: four words for two different publish actions. [seen]
- **MISSING (medium)** — The result does not say how many products went live or which ones.
- **Not seen** — "Delayed" wording in the browser; "Failed" with a refusal reason; exact slow-line (code only).

---

## P5 Add product form (Catalog screen) — inside `catalog/index.tsx`

1. **For**: the owner adding one new item.
2. **Everything on it**: Product code (required, max 80); Price (optional, decimal); English title (required, max 200); Arabic title (required, max 200, right to left); Category select (only when categories exist; default first); "Add product" (full width).
3. **States**: empty (the browser's own "fill this in" bubble stops the add; no note); adding ("Adding…", disabled); added ("Product added to the catalog draft" notice; fields cleared except category); failed (notice with the error text).
4. **What happens by itself**: nothing.
5. **Findings**
- **WORDS / DUPLICATE (medium)** — The form requires both English and Arabic titles; the server and the page editor require only the page language. A one-language item cannot be added here although the page editor accepts it. [code index.tsx line 154 vs catalog-model.ts validateCatalogDraft]
- **FEEDBACK (medium)** — Adding saves the whole draft at once and the new row appears at the end of the list, far below the form when the list is long (12+ rows). The form is not scrolled to it. [seen P04: row appears at the list end; code]
- **SPEED (medium)** — Adding one item with a photo takes these taps: Add product (1), open row (2), Choose photo (3), pick the file (4), Confirm the card crop (5), Confirm the item-window crop (6), Save changes (7), Publish products (8). Four fields are typed first. [seen P04]
- **MISLEADING (low)** — "Price (optional)" but the form blocks non-numbers only after a typed letter is removed; no error text. [code: decimalText]
- **MISSING (low)** — No category quick-add from the form; the note says "Add a category below first" (far down the page). [seen P01]

---

## P6 Categories panel (Catalog screen) — `catalog/categories-panel.tsx`

1. **For**: the owner setting the menu sections and their order.
2. **Everything on it**: "Categories" heading; blocked note (after delete try); per category: English name, Arabic name, Up, Down, Delete, photo (P18 field); "Add category" section: English name, Arabic name, "Add category" (outline), "Save categories".
3. **States**: normal; uploading a category photo (note "Wait for the photo to finish uploading before saving." and Save blocked); blocked delete ("Products use this category. Reassign them before deleting it."); delete confirm ("Delete category?" with the name); category saved (button state only, no visible text change in the button; the page notice "Catalog draft saved.").
4. **What happens by itself**: nothing.
5. **Findings**
- **MISSING (medium)** — A category with products cannot be deleted, and the message does not link to those products or offer to move them. The owner must find each product by hand. [seen P03: message only]
- **FEEDBACK (medium)** — Category add, rename, reorder and delete change only the draft until "Save categories" is pressed; the list gives no "unsaved" mark. Deleting a category and reopening the page loses the change. [code: onChange only, saved by Save categories]
- **MISLEADING (low)** — "Save categories" saves the whole draft, including products typed but not saved in the product rows. [code: saveDraft(catalog)]
- **DUPLICATE (medium)** — The live page editor has its own category editor (P18) without Delete. [code]
- **WORDS (low)** — Section names are "Categories", and on the guest page they are shown as chips; the owner app uses "Category" and "Section" interchangeably in the Import ("Section" column). [code]

---

## P7 Details, tags, facts, includes, options (Catalog screen) — `catalog/product-advanced.tsx`

1. **For**: the owner adding the details customers read and choices such as Milk or Oat.
2. **Everything on it**
- Tags picker (P10).
- Includes (one per line, up to 12).
- Facts: each fact label and value (40 max), Remove fact per fact, "Add fact" (up to 6 facts, counting Ready in).
- "Options" group: for each group: English group title, Arabic group title, Selection (Single choice / Multiple choices), Required (checkbox), Choose up to (multi only, 1 to 20), each choice: English choice, Arabic choice, Price add-on (per 1 unit of page currency; "In page currency"), Sold out (checkbox), Remove choice; Add choice; Remove group (no confirm); "Add option group".
3. **States**: none; one group; many groups; choice with price; sold-out choice; validation error (generic, see findings).
4. **What happens by itself**: nothing.
5. **Findings**
- **SPEED (medium)** — Adding an option group with two choices and a price takes: Add option group (1), type title, Selection (2), Add choice (3), Add choice (4), two names typed, price typed, Save changes (5). [seen P11: 5 taps]
- **BUG (medium)** — An empty choice row left by "Add choice" blocks the whole product save: "Not saved. Catalog contains invalid category or product data." [seen P11]
- **WORDS (medium)** — "Choose up to" and "Selection" and "Required" are shown; the price add-on says "In page currency" with no preview; the "Sold out" checkbox for a choice has no explanation. [code]
- **DUPLICATE (medium)** — The live page editor shows options without Selection, Required, Choose up to, per-choice Sold out and price add-on (see P16). [code]
- **MISSING (low)** — No remove-group confirm: Remove group deletes at once (code), no undo.
- **Not seen** — a successful save of the options (the test save failed); facts saved (not reached).

---

## P8 Sold out today switch — `live-editor/editors/sold-out-switch.tsx` (used on P2 and P15)

1. **For**: the owner when an item runs out during the day (the most common daily job).
2. **Everything on it**: switch "Sold out today"; a line under it.
3. **States**: off: line "Guests see it as sold out and can't order it. It comes back by itself at 4 AM." (shown for every product that is not sold out too); on, saved: "Guests now see it as sold out. It comes back by itself at 4 AM."; off, saved: "Guests can order it again."; saved while the page was never published: "Saved. Guests see it once the page is published."; failed: red text (alert); "Save the item first, then mark it sold out." for a new item.
4. **What happens by itself**: turns off at 4 AM branch time. Nothing else.
5. **Findings**
- **MISLEADING (high)** — The default line under every product's switch (off or on) says guests see the item as sold out and cannot order it. For a product that is not sold out this is untrue. Verified in the open row of a product that is not sold out. [seen P03, P11, P09a: the same sentence in the status of the open row; code sold-out-switch.tsx line 74]
- **MISSING (high)** — The sold-out time is fixed at 4 AM. No choice of "until" (an hour, end of the shift, tomorrow) exists. The PUT body is only {soldOut}. [code; seen label]
- **MISSING (medium)** — No way to mark many items sold out at once, and none to clear all at the start of the day. [code]
- **FEEDBACK (medium)** — Toggling publishes the live page at once (it republishes the page) without a "Publish" step; the note says "Guests now see it as sold out" only after the server answers. [seen P02: sold-out live immediately, guest showed "Sold out" without Publish]
- **SPEED (good, verified)** — Mark one item sold out: open row (1), switch (2). Guest sees it at once. [seen P02]
- **Not seen** — whether an unsaved price typed on another item goes live when the switch republishes the page. Code says the switch "republishes the live page"; not tested. [unsure]

---

## P9 Ready in field — `live-editor/editors/prep-time-field.tsx`

1. **For**: the owner setting how many minutes an item takes (order timer).
2. **Everything on it**: "Ready in (optional)" label, number box (1 to 999, Arabic digits allowed), "minutes"; help text; "Remove it" when a hand-typed time is in use.
3. **States**: empty (help: the café default time from Pager devices applies); typed; over 180 minutes (note up to 240); no room (6 facts already; field disabled, help: remove one under Product details); zero typed (red alert "Enter the time in minutes, from 1 to 999, or leave it empty."); old hand-typed text shown with "Guests now read ... Type a number to replace it."
4. **What happens by itself**: nothing.
5. **Findings**
- **WORDS (low)** — The help text is long (two sentences) and gives the café default location (Pager devices) that the owner must go and find. [code]
- **MISSING (low)** — When the field is disabled, the way to free a fact is two screens away (Product details, Remove). [code]
- **Not seen** — the 240-minute limit in practice.

---

## P10 Tags picker — `live-editor/editors/product-tags-picker.tsx`

1. **For**: the owner tagging an item (Vegan, Spicy, and so on).
2. **Everything on it**: "Tags" label with a hint ("Tap to add or remove, up to 6. Tags appear in the order you tap them."); selected tags as chips (tap to remove, "Remove <tag>"); suggested chips (pressed/unpressed); "Add your own tag" English field; Arabic optional field; "Add tag".
3. **States**: none; some selected; limit reached (suggestions disabled); problems: "Type a tag name.", "Use 40 characters or fewer.", "That tag is in the suggestions. Tap it instead.", "This tag is already selected.", "Up to 6 tags. Remove one to add another."
4. **What happens by itself**: nothing.
5. **Findings**
- **SPEED (low, good)** — One suggested tag: one tap, saved with Save changes. [seen P11: tag selected and own tag added]
- **MISLEADING (low)** — A suggestion tapped twice is removed, but the chips show no count of tags left (the limit is only at 6). [code]

---

## P11 Suggested fields — `catalog/suggested-fields.tsx`

1. **For**: the owner adding the custom fields the business type suggests.
2. **Everything on it**: section "Suggested fields for your business type"; one row per missing field: its label, "Add field".
3. **States**: shown only when suggestions are missing; hidden when all are added.
4. **Findings**
- **PURPOSE (medium)** — Nothing says what a custom field does on the guest page or where its values show. [code]
- **WORDS (low)** — The heading is English-first even in Arabic (text in English labels for the field names come from the type). [code]

---

## P12 Photo picker (library and upload) — `live-editor/editors/photo-picker.tsx`

1. **For**: the owner choosing or uploading a product photo (also used for category photos and choice photos).
2. **Everything on it**: square thumbnail (or pulsing preview while uploading, or an empty icon); button "Choose photo" / "Change photo"; when open: "Upload a new photo" file field (accepts PNG, JPEG, WebP, AVIF, GIF); a message line; the library heading (when given, e.g. "Choose from your photos"); library thumbnails (each "Use this photo", selected has a blue border); empty library note "No photos yet. Upload one above."; loading note "Loading your photos…".
3. **States**

| State | How it happens | What the person sees | Picture |
|---|---|---|---|
| No photo | new item | empty square icon, "Choose photo" | shots/p04 |
| Library empty | no photos of this size | "No photos yet. Upload one above." | [code] |
| Library with fitting photos | previous uploads of the same size | thumbnails; selected border | [code] (not opened with photos in browser) |
| Preparing | picked file | "Preparing photo…" in the open panel; the panel closes when the preview is ready | [seen P04] |
| Uploading | after prepare | "Uploading photo…"; thumbnail pulses | shots/p06/06-upload-slow-during-en.png (seen; pulse count 1) |
| Done | upload accepted | new photo shows; button "Change photo" | shots/p04/04-photo-done-en.png (seen) |
| Offline | connection dropped | "The photo did not upload because the connection dropped. Try again." | shots/p06/01-upload-offline-en.png (seen; offline simulated by refusing the request) |
| Server error | 500 | "The photo did not upload. Try again, or try a smaller photo." (also shown for a generic failure) | shots/p06/02-upload-server-error-en.png (seen) |
| Plan limit | 409 image_count_limit_exceeded | "You've reached the photo limit for your plan, so this photo wasn't added. Remove a photo first, or ask NexTap about a bigger plan." | shots/p06/03-upload-limit-en.png (seen; simulated) |
| Not an image (text file) | pick a .txt | The crop screen opens with Confirm disabled; the check "Use a PNG, JPG or WebP photo." is never shown | shots/p06/04-non-image-file-en.png (seen) |
| Undecodable large file | 12 MB file that is not a picture | Crop screen opens, Confirm disabled; after Cancel, no message | shots/p06/05-huge-file-en.png (seen) |
| Too large to prepare | file that cannot be compressed under the limit | "This photo is too large to prepare. Try a smaller photo." | [code; not seen with a real large photo] |
| Library photo of an unsupported type | GIF or other in library | "This photo format cannot be shown. Choose another photo." | [code] |

4. **What happens by itself**: an upload in progress keeps going after the panel closes; if the editor closes during an upload the photo is removed from the library [code].
5. **Findings**
- **BUG (high)** — A file that is not a picture opens the crop screen, where Confirm is disabled for good; the only way out is Cancel. The message for non-images is never reached. [seen P06d; the file accept list allows GIF and AVIF but the check on upload is different]
- **BUG (medium)** — A large file that cannot be read as a picture opens the crop with Confirm disabled and gives no message after Cancel. [seen P06e]
- **MISLEADING (medium)** — Photo library shows only photos of this exact size ("fits this spot"). A photo already on the page (e.g. the cover) is not offered for a product, and the empty note "No photos yet. Upload one above." makes the library look empty. [code: fitsSlot in photo-picker.tsx]
- **SPEED (high)** — A product photo needs two crops for every new file (card, then item window), plus file pick and Confirm: 4 taps for a photo that is already prepared. Imported photos skip the crop (import only). [seen P04]
- **FEEDBACK (medium)** — Upload messages appear inside the small photo box and the panel closes early; the pulsing thumbnail is the only sign of the background upload; there is no progress bar. [seen P06f]
- **MOTION (low)** — The pulsing preview (animate-pulse) is the whole upload feedback; it stops with no sound or message when done. [code + seen]
- **MISSING (high)** — No way to remove a product photo (only Change). A wrong photo found live can only be replaced, and the wrong file stays in the library until someone deletes it from the Photo library (P14), which refuses if it is still used. [seen P04 buttons; code]
- **MISSING (low)** — No "use the photo of another item" shortcut in the product editor. [code]
- **WORDS (low)** — "Choose photo" vs "Change photo" vs "Upload a new photo" vs "Use this photo"; the library heading is missing from the product's picker. [code]

---

## P13 Photo crop screen — `live-editor/editors/photo-crop-screen.tsx`

1. **For**: the owner framing a photo for a product card and for the item window.
2. **Everything on it**: native dialog; title "Crop photo" or "Crop for the item window"; hint (window crop): "This wide crop shows when a customer opens the product."; the photo with the frame; buttons "−", zoom %, "+", "Reset", "Cancel", "Confirm" (disabled until the picture loads).
3. **States**: loading (Confirm disabled); normal; zoomed; reset; cancelled (back to picker, no upload).
4. **What happens by itself**: nothing.
5. **Findings**
- **SPEED (high)** — Two crops for each product photo; the second crop starts centred on the first crop (the owner may not know why there are two). [seen P04: 02-crop-window-en.png]
- **PURPOSE (medium)** — The crop does not show what the card and the item window look like on the guest page; the hint is one sentence only for the second crop. [seen P04]
- **MOTION (low)** — Dialog opens and closes with no motion beyond the browser default. [code]
- **Not seen** — pinch and drag on a phone (code only: pointer events, wheel, arrow keys).

---

## P14 Photo library screen (Media) — `screens/media.tsx`

1. **For**: the owner checking the photos kept for the page, and deleting unused ones.
2. **Everything on it**: header "Media" with description "Add a photo from where it goes (an item, the cover, the logo) so it gets the right crop. Here you can see your photos and delete the ones you don't use."; notice line; frame "Photo library"; grid of photos (2 columns at phone width): thumbnail, use name (from size: "Item photo", "Cover photo", "Logo", "Gallery photo" ...), "<KB> · used in N places" / "not used on the page"; "Delete" button only on unused photos.
3. **States**

| State | How it happens | What the person sees | Picture |
|---|---|---|---|
| Empty | no photos | "No photos yet" / "Photos you add to items, the cover, the logo or the gallery show here." | shots/p05/01-media-empty-en.png (seen) |
| Loading | opening | "Loading photos" | [code] |
| Load failed | error | Error state with retry ("media_load_failed") | [code] |
| Six photos | uploads | "Item photo / 16 KB · not used on the page / Delete" | shots/p05/02-media-six-en.png (seen) |
| Eight used photos | products use them | "Item photo / 8 KB · used in 1 place", "... used in 2 places" — no Delete button | shots/p05/04-media-used-en.png (seen) |
| Deleting | Delete then confirm | Browser's own confirm "Delete Photo 1 (AVIF)? This can't be undone." then "Photo deleted." notice above the grid | shots/p05/03-media-after-delete-en.png (seen) |
| Deleting failed | server refuses | notice with the error text | [code] |
| Arabic | language | Arabic labels (seen the screen) | shots/p05/05-media-used-ar.png (seen) |

4. **What happens by itself**: nothing.
5. **Findings**
- **MISLEADING (high)** — Every photo has the same name "Item photo" in the grid, so the owner cannot tell which is which. The confirm dialog names it "Photo 1 (AVIF)" — a name the grid does not show — and that number changes as photos are deleted (it is the position in the list). [seen P05: 8 items all "Item photo"; confirm "Delete Photo 1 (AVIF)?"]
- **MISLEADING (medium)** — "used in 2 places" does not say which places; the owner cannot find them from here. [seen P05b]
- **MISSING (high)** — Delete is hidden for used photos without a word why, and no link to where the photo is used. [seen P05b: DELETE_BUTTONS_ON_USED 0]
- **MISSING (medium)** — No upload here; the description says upload from where the photo goes. A new owner looking for "upload" finds none on this screen. [code; description text]
- **FEEDBACK (medium)** — "Photo deleted." appears in a line above the grid, not at the photo. [seen]
- **MOTION (low)** — The browser's native confirm dialog, not the app's dialog (the app's own confirm style is not used). [seen]
- **LAYOUT (low)** — Thumbnails are 4:3 "contain" images; small photos show as thin strips. [code]

---

## P15 Product editor in the page editor (live editor dialog) — `live-editor/editors/catalog-products-editor.tsx`

1. **For**: the owner who edits a menu item from the page's own preview (tap an item in the preview, or "+ Add" on a section).
2. **Everything on it** (in order): Photo (P12); Name (page-UI language) and the other-language suggestion field (suggested by translation); Description (2000, optional); Price "(currency)" with "Leave empty to hide the price."; Ready in (P9); Categories chips ("Choose at least one category before saving."); tags (P10); size chart (P17, only for clothing pages or when a chart exists); option groups (P16); offer fields with dates (`OfferFields dates`); "Show on the page" switch; Sold out today (existing items only, P8); error line; footer Done / Cancel / Delete (with the delete warning text when the product is part of an offer or a choice).
3. **States**: loading ("Loading product"); load failed ("Products could not load. Close and try again."); normal; new item; errors: "Enter the product name.", "Choose at least one category.", "Enter a price such as 150 or 12.50.", "Each option needs a name and at least one choice.", size-chart problem, "The item is saved, but another offer already covers it at these times..." (schedule overlap), "This catalog changed in another tab. Close and open the product again.", "You've reached the photo limit for your plan..."; "A catalog can have up to 300 products."
4. **What happens by itself**: nothing.
5. **Findings**
- **BUG (medium)** — Delete ends the item's offer first, then saves the catalog; if the catalog save fails, the offer has already ended. [code: remove() in catalog-products-editor.tsx]
- **BUG (medium)** — Save also writes the offer after the catalog save; a failure in the offer step leaves the product saved but the offer unsaved, with a generic error. [code: save()]
- **DUPLICATE (high)** — Two product editors (P1 row editor and this dialog) with different fields: "Show on the page" here vs "Hidden from customers" on P2; offer dates and size chart only here; option Selection, Required, choice price add-on and choice Sold out only on P2 (P7); Ready in both. [code]
- **WORDS (medium)** — The Name field is in the owner's app language, not the page language. The server needs the page-language title. An Arabic-UI owner on an English page could leave the required title empty. [code; not run in browser: unsure]
- **Correction (round 2)** — The dialog opened in round 1 (`shots/p12/01-SERVICE-card-not-product-en.png` (renamed from 01-live-product-editor-en.png)) was a SERVICE card (fields Service, Price, Back of the card, Book now), not a product. The product window is now seen; see Round 2 section below. Earlier text: the page-editor product list is reached by tapping items in the preview (`data-edit-item`, 22 items in the classic template); the tap did not open the dialog in the test harness (3 attempts), so the dialog's visual states are code only.

---

## P16 Option groups editor (live editor) — `live-editor/editors/option-groups-editor.tsx`

1. **For**: the owner adding choices for an item or a combo offer.
2. **Everything on it**: "Options" heading; per group: Option name (+ other language box), Choices field (type and press Enter), "Add an item from your menu as a choice" select, per item-choice a price select ("Adds the item's price", "Included, no extra", "Adds <price>"); per typed choice: Choice and Choice in other language, a photo for that choice (P12), "Remove this photo"; chips to remove choices; "Remove option"; "+ Add option".
3. **States**: none; one group; item-as-choice; choice with photo; choice photo removed.
4. **What happens by itself**: nothing.
5. **Findings**
- **DUPLICATE (high)** — No "Required", no "Selection" (single or multi), no "Choose up to", no per-choice "Sold out", no price add-on for typed choices here; these exist only on P7. The same option group can therefore be edited differently in the two places. [code]
- **WORDS (low)** — "Add an item from your menu as a choice" plus the item price choices is long; the price select labels differ from P7's "Price add-on". [code]
- **MISSING (medium)** — The owner cannot make a choice group required or limited from the page editor. [code]
- **Not seen** — items as choices in the browser.

---

## P17 Size chart editor — `live-editor/editors/size-chart-editor.tsx`

1. **For**: clothing items (page type "clothing", or any item that already has a chart).
2. **Everything on it**: "Size chart" heading; start from a ready chart (four templates: tops, trousers, shoes, kids); "Remove chart"; "Measured in" cm / inches; a grid of sizes and measurements (add or remove a size or measurement); "Add a size"; "Add a measurement"; switch "Use this chart on all products in the same categories".
3. **States**: none (templates); a chart; problem ("Size chart: fill every box, or remove the empty size or measurement.").
4. **What happens by itself**: nothing.
5. **Findings**
- **BUG (medium)** — Removing the last remaining size row, or the last measurement column, deletes the whole chart with no confirm. [code: removeRow / removeColumn return null when one is left]
- **MISLEADING (medium)** — The shared switch "Use this chart on all products in the same categories" overwrites other items' charts when saved; no preview of how many items change. [code: products = edited.map ...]
- **Not seen** — browser run of the editor.

---

## P18 Category editor (live editor) and category photo — `live-editor/editors/catalog-categories-editor.tsx`, `category-photo-field.tsx`

1. **For**: the owner renaming and reordering menu sections from the page editor.
2. **Everything on it**: per category: name (page-UI language), Up and Down arrows, chip photo (upload, choose, "Remove photo", "Choose from your photos"); "Add category"; Done / Cancel.
3. **States**: loading; normal; a category with no name ("Each category needs a name."); other-tab change ("This catalog changed in another tab. Close and it open again.").
4. **What happens by itself**: nothing.
5. **Findings**
- **MISSING (high)** — The page editor cannot delete a category at all (canDelete false), while the Products screen can. The two places disagree. [code: `canDelete={false}`]
- **WORDS (low)** — Error "Each category needs a name." only checks the owner's language; the other language may stay empty. [code]
- **DUPLICATE (medium)** — Same as P6, with different rules. [code]
- **Not seen** — browser run (the preview's chip marker `.nextap-editor-add-chip` was not clicked; test timed out).

---

## P19 Import (file, text, photos) — `live-editor/editors/catalog-import-editor.tsx`, `catalog-import-preview.tsx`, `flavour-merge.tsx`

1. **For**: the owner adding many items from a spreadsheet or a menu photo. Reached from the page editor's Products section ("Import catalog" button) and the onboarding menu step (cards mode).
2. **Everything on it**: "Template (.xlsx)" and "Template (.csv)" downloads; "Choose spreadsheet" (accepts .xlsx, .csv; .xls refused with a message); a preview (table on desktop, a card per row on the onboarding phone); add-on note ("N add-on groups ... go on M items"); "Import valid rows" button; section "Product photos (named after the product)": "Choose photos", per photo: name, "Matched: <item>" or "Assigned: <item>" or "No product yet", "Change product"/"Choose product" (search by name), Remove; "Upload N photos"; message line; Cancel. Onboarding: flavour merge cards "Merge N items into one ... with choices?" with Merge / Keep separate.
3. **States**: empty (no preview); a file read (rows with problems marked red, warnings yellow, AI translation in blue); wrong file type ("Choose a .csv or .xlsx file. Save an old .xls file as .xlsx first."); over 5 MB ("This file is over 5 MB. Split the menu into smaller files."); unreadable file ("The file could not be read."); fix rows ("Fix the highlighted rows before importing."); partial import ("N products imported. M rows were not saved and stay in the list: <reason>"); rows left out ("N products imported. M rows need fixing and were not imported."); photos uploaded / failed ("Could not upload: <names>. Try them again.").
4. **What happens by itself**: nothing; batches save one after another.
5. **Findings** — all [code]; not run in the browser (the preview route to the Import section was not reached).
- **MISSING (medium)** — The import is only inside the page editor (and onboarding); the Products screen has no import entry. [code]
- **SPEED (medium)** — Bulk photos are matched by file name; a wrong match has to be changed one photo at a time. [code]
- **FEEDBACK (medium)** — The import result text sits at the bottom of a long screen above Cancel; after a full success the editor closes (onSaved). [code]
- **BUG (low)** — Imported photos get no crop: the card and item window are cut from the centre of each photo, so a photo with the item off-centre is cut badly; the owner cannot fix it here. [code]

---

## P20 Planned changes screen (Schedules) — `screens/schedules.tsx`

1. **For**: the owner planning a change ahead (opening hours for a week, a closed day, a banner text, an offer over a time).
2. **Everything on it**
- Header: "Planned changes", "Plan changes to your page ahead of time, so they go live on their own." and "New schedule".
- Frame "Scheduled updates": rows per schedule: kind name, time line ("Every week", "No end date", or a date range in the schedule's own time zone), state badge, "Edit" and "Cancel schedule" (not on closed ones).
- Editor frame (opens below the list): title "New schedule" / "Edit schedule"; "Schedule type" dropdown (Weekly hours, Open or closed for dates, Announcement, Offer; kind cannot change when editing); "Time zone" text box (default Africa/Cairo); "Starts" and "Ends" (date and time, not for weekly hours); "All day" checkbox; the kind's fields: weekly hours (7 day rows: checkbox, start, end), open or closed (select), announcement (English and Arabic text), offer (the offer form from the product offers); note "Saving checks the times and time zone. Nothing changes on your page until you publish."; problem line; overlap warning (announcements); "Save draft"; "Publish schedule"; "Close editor".
- Cancel dialog: "Cancel this schedule?" / "Cancellation is recorded and any pending schedule work is stopped." / "Keep schedule" / "Confirm cancel".
3. **States**

| State | How it happens | What the person sees | Picture |
|---|---|---|---|
| None | new café | "No scheduled updates" / "Tap New schedule, choose what changes and when, then publish it."; "New schedule" button (second copy of the header button) | shots/p07/01-schedules-empty-en.png (seen) |
| Draft | Save draft | Row "Announcement / No end date / Draft" with Edit and Cancel schedule; notice "Schedule draft saved." | shots/p07/02-announcement-saved-en.png (seen) |
| Published (live, no dates) | Publish schedule | "Schedule published. Guests see it now." | shots/p07/03-announcement-published-en.png (seen) |
| Waiting for Publish | saved but the page was never published | "Saved. Guests see it once your page is published." / badge "Waiting for Publish" | [code] |
| Scheduled (future start) | publish with a later start | "Saved. It will show by itself when its time comes." | [code] |
| Clash | second announcement overlaps a scheduled or live one | "This overlaps “<text>”. Your page shows one announcement, so while both run, guests see the one that starts later." (saving still allowed) | shots/p07/04-clash-warning-en.png (seen) |
| Problem | no dates for an offer; empty announcement text | "Enter a start and an end first." / "Write the announcement text first." | shots/p07/05-offer-form-en.png (seen: "Enter a start and an end first.") |
| Cancelled | Confirm cancel | notice "Schedule cancelled. The live page no longer shows it." row removed from the open list | shots/p07/07-after-cancel-en.png (seen) |
| Ended | end time passed | Badge "Ended", no Edit or Cancel | [code] |
| Refused (server) | e.g. announcement too long, all-day with times | Specific text (e.g. "The announcement is too long. Keep it to 500 letters.") | [code] |
| Load failed | error | Error state with retry | [code] |
| Publish slow | over 8 s | "Still publishing. Keep this screen open." | [code] |
| Publish unconfirmed | no answer | "We couldn't confirm that it was published; it may have worked. Check your page, or publish again." | [code] |

4. **What happens by itself**: a scheduled change goes live at its time without a tap [code]; a running one ends at its end time (badge "Ended") [code].
5. **Findings**
- **MISLEADING (medium)** — A banner announcement saved without dates shows "No end date" and stays live until someone cancels it; the row does not say it will run for ever when published. [seen: "No end date"]
- **MISSING (high)** — Repeat: only weekly hours repeat ("Every week"). A weekly announcement or a repeated offer cannot be made. [code]
- **SPEED (medium)** — Time zone is a free text box with the IANA name (Africa/Cairo). A typo is refused only at save. [code schedules.tsx 367-374; error text invalid_timezone]
- **FEEDBACK (high)** — The editor opens below the whole list; Edit on the first row is far from the form (the list is about the screen height when several items exist). The screen does not scroll to the form when Edit or New schedule is tapped (only publish and save results are scrolled to). [code: editor Frame after the list; scrollToResult only for results]
- **DUPLICATE (medium)** — "New schedule" appears twice on the empty screen (header and empty state). [seen EMPTY_TEXT]
- **WORDS (medium)** — The states "Draft", "Scheduled", "Live", "Waiting for Publish", "Ended" are not used on the Products screen ("Published", "Sold out today"); the publish words differ between the three publish places (P4). [code schedule-labels.ts]
- **WORDS (low)** — Kind names: "Open or closed for dates" and "Availability for this date range" differ from each other. [code]
- **MISSING (medium)** — No preview of what guests will see for a schedule before publish. [code]
- **FEEDBACK (medium)** — The Save draft success line "Schedule draft saved." is written at the bottom of the editor (after the form); the list row is updated below. [seen notice placement]
- **Not seen** — "Ended" state, "Waiting for Publish", "Scheduled" for future start, repeat for offers, the Arabic layout of this screen (only empty state seen).

---

## P21 Schedule labels and save words — `schedule-labels.ts`, `schedule-editor.tsx`, `schedule-time.ts`

Covered above (P20). Findings unique here:
- **BUG (low)** — Weekly hours "All day" sets 00:00 and 00:00 times; the refusal text asks for "00:00" times (refusals). [code]
- **MISLEADING (low)** — Announcement overlap is checked only against announcements; an offer overlapping another offer is not warned here (the offer screen has its own check). [code]

---

## Cross-cutting findings (my area)

- **MISLEADING (high)** — "Published" / "Your customers see it now" on an empty or unsaved state (P4).
- **MISLEADING (high)** — Sold-out default sentence on every product (P8).
- **MISLEADING (high)** — Typed prices and photos look live but are not (P2), and leaving drops them silently (P2).
- **MISLEADING (high)** — Photo names all "Item photo", and the delete confirm names a number the grid does not show (P14).
- **BUG (high)** — Non-image file opens a crop screen that cannot be confirmed (P12).
- **DUPLICATE (high)** — Two product editors and two category editors with different rules (P1, P15, P6, P18, P16, P7).
- **MISSING (high)** — No undo; no search; no bulk price; no sold-out time choice; no remove product photo; no repeat for schedules; no delete for categories in the page editor.
- **SPEED (high)** — One price: 4 taps + publish; one photo product: 8 taps; one sold-out: 2 taps.

---

## Missing screens (who, when, what happens today, how often)

Method: searched the app for each need. "Not in app" means no screen, message or action found in code or browser.

1. **Shop owner, first hour: "is my menu live?"** — After a first publish, no single place says "N items live, M hidden, K with no category, J sold out" (Products screen shows rows only). Today: the owner opens the guest page through "Open the live page" (after publish) to check. Frequency: every first publish. [Not in app; partly from the publish result line]
2. **Owner, busy hour: "an item ran out"** — Sold-out switch exists (2 taps), but after mark-as-sold-out the owner cannot see a list of all sold-out items for the day, nor clear them all at once at 4 AM or at close. Today: open each row. Frequency: several times a day. [Not in app]
3. **Owner, busy hour: "a price changed on the supplier's list"** — No bulk price edit; no CSV re-import from the Products screen (only in the page editor). Today: 4 taps per item. Frequency: weekly or more. [Not in app; import only in page editor]
4. **Owner, something goes wrong: "I deleted an item by mistake"** — No undo, no trash, no "recently deleted". The only way back is to re-add it with a new code and photo. Frequency: a few times a month. [Not in app]
5. **Owner, something goes wrong: "a wrong photo on an item"** — No remove-photo button; the library cannot tell which photo is which; deletion of a used photo is refused with no link to where it is used. Today: change the item photo, then find and delete the old file from the Photo library, which may still be used elsewhere. Frequency: occasional. [Not in app]
6. **Owner, something goes wrong: "two phones edited the menu"** — Conflict message says "reload" but no reload button; typed changes lost on reload. Today: copy typed text by hand. Frequency: when two staff use the owner app. [Not in app: no Reload action]
7. **Owner, end of day: "I closed the laptop with unsaved edits"** — No leave prompt, no "unsaved changes" mark on the Products screen. Today: edits lost silently. Frequency: daily for some owners. [Not in app]
8. **Owner, new employee: "what will guests see from this?"** — The products screen has "Show me this page" help only; no preview of a product as guests see it on the Products screen (the live editor's preview is on another screen). Today: open the guest page in a new tab. Frequency: each new staff member. [Partly: live editor preview exists elsewhere — not on this screen]
9. **Owner, any day: "an item is only for lunch / for an evening"** — Items can only be hidden (on or off). Time-limited items exist only as an offer with dates in the page editor (P15), not on the Products screen; a sold-out lasts until 4 AM. Today: create an offer in the page editor with dates, or hide and show by hand. Frequency: weekly. [Partly: offer dates in page editor]
10. **Owner, plan limit: "I have 300 items and want to add more"** — The limit is not shown before the add fails, and the message is generic. Today: nothing says what to do (delete some, or ask NexTap). Frequency: rare, but it is a dead end. [Not in app; message generic]
11. **Owner, schedules: "this banner repeats every Friday"** — Only weekly opening hours repeat. Today: create one banner per date by hand. Frequency: weekly for some cafés. [Not in app]
12. **Owner, schedules: "my time zone is wrong"** — Free text box; a typo is refused at save with the generic message. Today: retype. Frequency: occasional. [code]
13. **Owner, schedules: "a running banner must stop now"** — Cancel schedule is the only way (it asks to confirm; the wording "Cancel" is not "end now"). Today: cancel then the banner is gone; no "end now, keep the record" option. [partly: Cancel exists]
14. **Owner, category with products: "move these items to another section"** — The delete block says "Reassign them before deleting it" with no link or bulk move. Today: change each item's category by hand (one by one). Frequency: when reorganising the menu. [Not in app]
15. **Owner, Photo library: "which photo is which?"** — Photos are named "Item photo" with no product name. Today: open each item. Frequency: whenever cleaning the library. [seen]
16. **Owner, Products screen: "find one item"** — No search; a long list. Today: scroll. Frequency: daily. [seen]
17. **Owner, media upload from the library** — The Photo library cannot add photos; the owner who looks there finds no upload button. Today: go to the item or the cover to upload. Frequency: occasional. [seen]

---

## Not seen (what could not be checked, and why)

- Live editor product dialog (P15), categories dialog (P18), options (P16), size chart (P17), import (P19), and offers with dates: the page editor's product items were reached in the DOM (22 items), but a tap did not open the dialog in the test harness (three attempts). Code only.
- Save changes success for the option group (the test save failed on an empty choice, a finding itself).
- Search, filter: absent (checked: no search input on the screen).
- Publish "delayed" and failed-with-reason lines: code only (the server did not answer that way in the local harness).
- Slow-publish line "Still publishing. Keep this screen open." appears after 8 s: code only (the screenshot shows the button state, not the line).
- Photo too large (a real large valid photo): not run; only an undecodable 12 MB file was run.
- Photo library with many photos used on products in two places each — run with 8 photos only; 12+ photos in the library not captured.
- Desktop 1280 pictures for screens other than Products (100 items only).
- Arabic states beyond the normal states: empty Products, 12 items, open product, Schedules empty, Media (all seen); failure and conflict states in Arabic not captured.
- "Ended" and "Waiting for Publish" schedules: not made (no time control).
- The "+" quick actions menu contents: not opened.
- Sold-out switch on the page editor: not reached.
- Whether an unsaved price on one item goes live when the sold-out switch republishes the page: not tested.
- Duplicate on a sold-out or tagged item: not tested.
- Filters and bulk actions: none exist in the code.



---

# Round 2 (coordinator follow-up) — page editor windows, save timing, leaving, publish, planned changes, numbers

Specs: `p14-page-editor.spec.ts`, `p15-page-editor-actions.spec.ts`, `p16-page-editor-save.spec.ts`, `p17-leave-publish.spec.ts`, `p17c-guest.spec.ts`, `p17d-sidebar.spec.ts`, `p18-actions-soldout.spec.ts`, `p19-save-timing.spec.ts`, `p20-planned.spec.ts`, `p21-weekly-offer.spec.ts`. Logs `products/p14.log` … `p21.log`. Shots `shots/p14`…`shots/p21`. Method: the Edit frame was sent `nextap-editor:select` messages (`section`, `item` = product id from `data-edit-item`, `action`), exactly as the preview's own tap does (`editor-bridge.js` `choose()`). Product ids look like `page-<id>-item-1`; catalog section context is `{"category":"page-<id>-cat-1"}`.

## R1. Page editor windows (seen, English unless marked)

| Window | What is on it (in order) | States seen |
|---|---|---|
| Product (existing) — `P14a` | Close; Import catalog; Photo + Change photo; Name (English), Arabic name; Description (optional); Price (EGP) "Leave empty to hide the price."; Ready in (optional) minutes + long help; category chips (Coffee, Cold drinks, Bakery, Breakfast); Tags chips (Vegan, Vegetarian, Spicy, Gluten-free, Contains nuts, Contains caffeine, Dairy-free, New, Best seller, Halal) + Your tag in English / Arabic + Add tag; Options "+ Add option"; Offer: No offer / % off / New price; Show on the page (switch); Sold out today (switch) with line "Guests see it as sold out and can't order it. It comes back by itself at 4 AM."; Delete; Cancel; Done | Normal (`shots/p14/01-product-window-existing-en.png`, seen). **Wrong value** (name cleared, Done): window stays open, alert "Enter the product name." (`shots/p14/02-product-window-wrong-name-en.png`). |
| Product (Arabic UI) — `P15a` | Same order in Arabic: المنتج, استيراد الكتالوج, الصورة / تغيير الصورة, الاسم, الوصف, السعر (ج.م), جاهز خلال (اختياري), الوسوم, الخيارات | `shots/p15/01-product-window-ar.png` (seen) |
| Product (new) — "New product" | Same fields; Choose photo; no Delete button | `shots/p14/03-product-window-add-en.png` (seen) |
| Options — after "+ Add option" | Group name field (e.g. Milk), other-language name, choice field (e.g. Oat), select "Add an item from your menu as a choice", Remove option, + Add option. **No Selection, no Required, no Choose up to, no per-choice sold out, no price add-on** here. | `shots/p15/02-options-added-en.png` (seen) |
| Offer on this product | Buttons No offer / % off / New price; fields Percent off, Title (optional), Description (optional), Starts ("Empty means now."), Ends ("Empty means 7 days later."); tags Hot deal, New, Limited time, Best seller; Show on the page; Sold out today | `shots/p15/03-offer-percent-en.png` (seen). **The 7-day end default comes from this window's own hint; nothing else in the schedules screen tells the owner.** |
| Categories | "Categories"; for each category a Photo + Choose photo block with hint "Optional. Without one, the menu shows a photo of a product in this category."; Add category; Cancel; Done. **Names and delete are not in the window text** (name inputs and any delete control exist only as inputs; delete not seen) | 4 categories seen; `shots/p14/04-categories-window-en.png` |
| Offers (none yet) | "Offers", "No offers yet.", Add offer, Close | `shots/p14/05-offers-window-en.png` (seen) |
| Add category / rename / delete with items | not run | — |
| Top picks | not run | — |
| Size chart | not seen: the preset restaurant page did not show a size chart (code: clothing pages only) | — |
| Menu import from photo / PDF / file | the window's Import catalog button is on the product window; not opened in this round (AI step not run live) | — |

**Save and Done (page editor), `P16`:** Done closes the window at once (362 ms after click, no success message). The sold-out switch is written to the catalog in about 400 ms (API read). Stored value: `soldOutUntilUtc` = 2026-12-25T02:00:00Z (4 AM Cairo time, UTC+2). Nothing shows a result after Done.

**Typed values, `P14a` and `P19b`:**
- Price "٥٠" (Arabic digits) is kept as "50". Price "abc" becomes "" (letters removed).
- Catalog row price "٧٥٫٥" (Arabic decimal separator) is kept as "75.5".
- Catalog row price "12,50" becomes **"1250"** — the comma is dropped, so the price is 100 times too high. [BUG, high; seen P19b]
- Catalog row price "12.505" is kept as typed (the two-decimal rule is not enforced in the field; the save result for this value was not checked).
- Ready in "٢٥" is kept as "25". Ready in "2.5" becomes **"25"** — the dot is dropped, so 2.5 minutes becomes 25 minutes. [BUG, high; seen P19b]
- Offer percent and size chart numbers: not run.

## R2. Sold out from the top bar — `P18`

- The top-bar "Actions" menu lists: Add product, **Mark items sold out**, Add category, Schedule an offer (under "On this screen"). Not in round 1.
- Tapping **Mark items sold out** does nothing visible: no dialog, no URL change, no row change. The page scrolls down about 400 px (scrollY 0 → 400) and focus stays on the header. [MISLEADING / FEEDBACK, medium; seen]
- So there is no bulk sold-out action in the app today. Marking items sold out is one row at a time: open row + switch = 2 taps (seen, P02).

## R3. Save timing on the Products row — `P19`

Sampled every 100 ms after tapping Save changes (row P002 normal; the others changed the same way):

| Case | Sequence seen | Result line position |
|---|---|---|
| Normal | 0 ms "Save changes" → ~135–165 ms button text not matched (spinner state, label not captured) → 465 ms "Saved" + "Saved. Only you see it until you publish" | line 6 px below the button |
| Slow (server 3 s) | "Saved" only at 3,306 ms; spinner state for the whole wait | same |
| Failed (500) | 445 ms "Not saved. Try again" + "Not saved." (reason text not in the sampled element) | same |
| Offline (connection dropped) | 453 ms "Not saved. Try again" + "Not saved." | same |

Delete timing: not measured this round. Not measured: 5 frames of motion with a screenshot per frame (sampling in the page instead). The result always appears below the button, not at the product title or the top of the page.

## R4. Leaving with an unsaved change — `P17a`, `P17d`

| Route | Prompt? | Result |
|---|---|---|
| Browser back, then forward | no dialog | typed 123 is gone (85.00 on return) |
| Reload | no dialog | typed value gone (85.00) |
| Side menu / Home | **not verified**: the "Toggle Sidebar" button did not respond in 170 s; the "Actions" menu has no Home or Overview item. The sidebar link names were not captured. |

No leave prompt was seen on any route tested. [MISLEADING, high]

## R5. Publish (customer page), `P17b`, `P17c`

- Publish products on an empty menu → "Published. Your customers see it now." (same as round 1).
- Guest page after that (`shots/p17/03-guest-after-empty-publish-en.png`): no product menu is shown; the visible word "Espresso" is in the profile's Services text ("Thoughtful brews — Espresso, batch brew and single origins.") from the template, not from the catalog. [MISLEADING: the owner's "published" hides nothing, but the page shows template sample copy in place of a menu; seen]
- Publish with an unsaved change: not re-run this round. Round 1 (P02): the box showed "Published. Your customers see it now." and "Your newest changes are not included. Save them, then publish again." together. Which version the guest page shows: **not checked**.

## R6. Planned changes, `P20`, `P21`

- New schedule → type Weekly hours: all seven days show "Closed" (checkboxes unchecked). Publish schedule was not clickable within 5 s (probably disabled while every day is closed; not confirmed). [seen]
- Arabic editor fields (seen, `shots/p20/03-ar-editor-fields.png`): Time zone (text), All day, per day "الأحد: مفتوح" checkbox, "يفتح الأحد" / "يغلق الأحد" time fields. Date fields in Arabic were not captured (weekly hours have none).
- Offer 7-day end default: seen in the product offer window only ("Empty means 7 days later.") — see R1. Whether the schedule's offer form shows a default end: not captured (the second half of `P21` did not run because the browser closed twice).
- Not run: repeat weekly announcement, running, ended, cancelled (round 1 cancel is seen), overlapping offers (round 1: clash warning seen for announcements only).
- Missing: no repeat for announcements; no "running now / ends at" text was seen in round 1.

## R7. Element table and taps

Open product row (Catalog screen), top to bottom (en/ar words; need: E = every change, S = sometimes, R = rarely; height = screens of 844 px at 390 wide, rough):
Photo (Change photo) S; English title E; Arabic title E; English description S; Arabic description S; Price E; Category E; Ready in S; Hidden from customers R; Sold out today E (on busy days); Product details (tags, includes, facts) S; Options S; custom fields R; Save changes E; Duplicate R; Delete R; Up / Down S. Overall open row height ≈ 1.8–2 screens (estimate from the Save position in `shots/p13/02-product-open-ar.png`, not measured).

Taps (counted from seen flows):
- Change one price: open row (1), price box (2, then type), Save changes (3), Publish products (4). **4 taps + typing**. Round 1 wording in P02 said 3 taps + Publish; the Publish tap is the 4th.
- Mark one sold out: open row (1), Sold out today switch (2). 2 taps, live at once (P02).
- Add one product with a photo: Add product (1), open row (2), Choose photo (3), file pick (4), card crop Confirm (5), item-window crop Confirm (6), Save changes (7), Publish products (8). 8 taps + typing.
- Hide one: open row (1), Hidden from customers (2), Save changes (3), Publish (4). Not run in browser; counted from the form.
- Move one from place 40 to place 1 in a list of 100: Up or Down moves one place per tap and saves the whole draft each time. 39 taps, not run in browser (round 1 measured Up/Down only on a 12-item list).

## R8. Number fields and Arabic digits (summary)

| Field | Typed | Kept |
|---|---|---|
| Catalog row price | ٧٥٫٥ | 75.5 |
| Catalog row price | 12,50 | 1250 (BUG) |
| Catalog row price | 12.505 | 12.505 (two-decimal rule not enforced in field) |
| Catalog row Ready in | ٢٥ | 25 |
| Catalog row Ready in | 2.5 | 25 (BUG) |
| Page editor price | ٥٠ | 50 |
| Page editor price | abc | "" |
| Offer percent, offer price, size chart | — | not run |

## Round 2 — not checked (honest list)

- Categories window: add, rename, photo, order, delete with items (only opened and listed).
- Top picks window; offers with dates saving; size chart (no size chart on this preset).
- Menu import from photo / PDF / file up to the AI step (not opened).
- Save failed inside the page editor (no failure route set for the page editor save).
- Side menu and Home navigation (sidebar did not respond); publish with an unsaved change and what the customer page shows.
- Planned changes: repeat, running, ended, cancelled, overlap in browser; date fields in Arabic; the schedule's own offer end default.
- Hide one and move 40 → 1 in browser; Delete timing.
- Some Playwright runs closed their page in the middle (seen in p15b, p18, p21); the last steps of those runs were redone where stated.
