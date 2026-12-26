# Onboarding, owner's decisions so far

Status: **part 1 drawn on 2026-12-26 and waiting for the owner; parts 2 and 3 not drawn yet. Nothing is built.** Step 10 in [TASKS.md](TASKS.md). The pictures are not in the repository (project folder `design/onboarding/part-1/`). Where the sections below differ, [Decided on 2026-12-26](#decided-on-2026-12-26) wins.

## Decided

- Start from option 3 of the first round, changed: never ask for the name or location twice, opening hours on the third screen, a larger preview of logo and cover, colour palettes by category with search and more to see.
- Opening hours: several days can be chosen at once.
- Style D, with a preview that can be enlarged and shows the café's own name, logo and cover.
- The whole page is easy to adjust: every step shows what NexTap chose, and the owner keeps it or edits it.

| Step | What the owner asked for |
|---|---|
| A Contact | Shown on the real page's buttons. Several phones, WhatsApp numbers or any other kind; main ones first, "Add more" shows all in order. Not crowded |
| B Services | As customers see them: turn the card over, see what the button does and the WhatsApp message. Services can be added |
| C Menu start | Option 1, plus PDF. Up to 25 photos, tips for good photos and no duplicates; say that product photos come later |
| D Menu check | Looks like the real page, with the item window, categories and "All". Add a category, move items, turn an item into an add-on |
| E Photos | After options and add-ons. Real product cards; see where each photo went, fix it, or mark it as an add-on or flavour |
| F Options | General options per category, untick items, edit and add; looks like the real window |
| G Offers | Option 1, as the customer sees it, with the item window; edit and add |
| H Cart | Option 1. Switch between delivery, on-site and pickup, see the offers, choose whether they add up, suggest opening offers |
| I Publish | Option 1, with a larger page |
| J Live | Option 1, with a printable QR code |

## Topics to include

Questions and answers, announcement, footer words and links, words for an empty cart, Add to contacts, order types, number of tables (tier 3 and up), loyalty (tier 4 only), learning to use every page, and every setting left to the owner, such as extra time on orders and time between stamps.

## Today's setup, checked in the running app (2026-12-26)

A new café on the top plan, made the way the staff app makes one, local copy without the AI reader.

1. Sign-in opens setup in everyday Arabic: owner's name, logo, cover.
2. Name and area: both name boxes are empty, though NexTap already typed the name.
3. Opening hours and About. 4. Style, with a one-time confirm.
5. Contact: one long form. 6. Services: empty. 7. Page preview.
8. Menu: a spreadsheet, product photos by name, or "Open products", which leaves setup (only the phone's Back returns).
9. Photos, menu preview, choices, offers, cart: with no menu they are empty screens; cart still asks about tax and delivery.
10. Final preview, then Publish at the 15th screen. It is grey until there is a name and a phone or WhatsApp number, which nothing required earlier. "Later" leaves the page offline.

With the AI reader (plan 3 and up) the first screen also takes social screenshots and menu photos; the reading itself was not run.

## Decided on 2026-12-26

The owner's words while planning. It replaces the earlier proposed flow and its two open choices.

- **Aim:** an owner alone, with no help, finishes in 15 to 20 minutes. The AI prepares; the owner checks, changes or skips. Every AI step also works without it. The owner can stop and come back.
- **Three parts, each ending at a checkpoint** that shows the real page so far with "Publish now" or "Keep going": 1 your page, 2 your menu, 3 photos and orders.
- **Colours** are suggested from the logo and from the social photos, even when they differ. The owner can still pick any other.
- **Social screenshots:** phones, place and the like are read from the bio; the owner can edit.
- **Words:** NexTap writes Arabic and English (no menu language question). It learns the writing style from the posts, shows a few voices to pick from, and keeps the picked one everywhere.
- **Also asked in setup:** button words, section titles, how the bottom of the page looks, and each button's WhatsApp message.
- **Numbers:** one main number is used everywhere; other numbers and links (a different WhatsApp, InstaPay, Vodafone Cash) are added beside it.
- **Menu (part 2):** the same dish in several flavours is one item with flavours; extras and categories are suggested when missing; a big category is split into smaller groups for uploading photos; preparation time is set per group.
- **Photos and orders (part 3):** an unsure photo is asked about ("this or that?", another item, or type it); offers and loyalty are explained with an example; delivery price; ringing for delivery and pickup; the 5 extra minutes are explained and can be changed.
- **Who works with you (part 3):** add the cashier, waiter and others, explaining who should be admin. Only what the plan includes. Check the Team, cashier and waiter code before drawing it.
- Search and AI-search text is background work for later.

Said in reply and not objected to (not an explicit pick): flavours join by themselves with a "Separate" button; 20 MB at most per photo; rare settings (announcement, questions) in a short list on Home; "Show me how" links where people may get stuck.

## Part 1 as drawn (proposed, not approved)

| Screen | What it does |
|---|---|
| 1 Photos | Owner's name, logo, cover, social screenshots, menu photos or PDF. Menu reading runs while part 1 is done |
| 2 Top of the page | Names in both languages and area, filled in, on the real top of the page |
| 3 Hours | Filled from the bio; every day or some days |
| 4 Look | A (recommended): three looks from the logo and three from the posts under one preview. B: two big looks side by side. "All looks" and search stay |
| 5 Voice | Three voices, each shown in Arabic and English; the picked one writes About and the other words. "Write my own" |
| 6 Contact | One main number, checked by the main button; second phone, address, social, payments, Wi-Fi, "Add another" |
| 7 Services | Found ones ticked, ideas to add; a card turns over to show the message |
| 8 First checkpoint | The real page; press any words to change them (title, button, message, bottom of the page). "Publish now" or "Keep going" |
| 9 Live | QR code, print, share; next is the menu. Home shows "Finish setting up" until the three parts are done |

States drawn: while photos are read, a photo over the size limit, a reading that failed, no AI, coming back later.

**Without the AI reader** (lower plan, or it fails): screen 1 asks for logo and cover only; names, hours and numbers are typed; the look comes from the logo (or "All looks"); the voices are ready sentences with the café's name.

**Where today's steps went:** welcome to 1; name and area to 2; hours to 3; style to 4; About to 5 and 8; quick actions to 6; services to 7; home preview and publish to 8; done to 9. Skip, resume, the language switch and the unsaved copy on the phone stay. Nothing is left out.

**To keep when building:** the one-time "are you sure" on the look; Publish asks for confirmation of any value read but not confirmed, and for a name and a number if screen 6 was skipped; a typed value is never overwritten by a later reading.

**To check before building:**

- Voice: today it shapes the About, services and the main button. Titles, bottom words and messages would come from ready lines per voice, at no AI cost.
- Writing the café's name in the second language when no photo shows it.
- Reading colours from screenshots on the phone (no AI cost) without picking up the app's own white and blue.
- Menu photos: 25 is what the owner chose; the code reads 20. Five more photos cost about half a US cent per new café, once, and only when 21 or more are sent (from the menu reading eval, about 0.8 US cents per ten pages).
- PDF upload, and no database change.
- The page preview with pressable words is new; the words, message and number windows already exist in the page editor.

## Waiting for the owner

1. Screen 4: A or B.
2. Comments on part 1, before part 2 is drawn.
