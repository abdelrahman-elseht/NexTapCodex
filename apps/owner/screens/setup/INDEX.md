# New café setup (being built)

Parent: [owner screens index](../INDEX.md). Spec, approved design and build status: [ONBOARDING.md](../../../../docs/specs/ui-refactor/ONBOARDING.md). It opens at `/owner/businesses/:b/pages/:p/setup/new` and replaces [onboarding/](../onboarding/INDEX.md) when every screen is built. It reuses that folder's draft saving, previews and field rules without changing them.

- `setup-route.tsx`: the route. `use-setup.ts`: the state and saving. `flow.ts`: which screens a plan has and how they are walked (pure; the names are the Worker's `domain/setup-screens.ts`).
- `frame.tsx`: header, bottom bar and the list of steps. `step.tsx`: what a screen is given (`useSetup`) and what it tells the frame (`useStepFrame`).
- `checkpoint.tsx`, `published.tsx`, `page-preview.tsx`: the end of a part and the real page. `home-card.tsx`: Home's "Finish setting up", off until piece P (`NEW_SETUP_LIVE`).
- `reading.tsx`: the photos and what was read from them, held above the screens (the shape is below). `reading-store.ts`: the browser's copy of it. `reading-files.ts`: size and count limits, what counts as a photo, PDF pages as photos.
- `reading-notice.tsx`: the one line the frame shows on any later screen when a photo was unclear, a reading failed or a reload lost picked photos; it opens "send", whose button then reads and returns. It stays until the photo is read, replaced or removed, or is closed.
- "send" (piece A): `screens/send.tsx` (the owner's name, the four tiles, what went wrong), `screens/send-tile.tsx` (a tile, its small pictures, the list of picked photos), `screens/send-copy.ts` (words).
- `copy.ts`: the frame's words. A screen's words live with the screen.
- `screens/`: one file per screen, plus `index.ts` (the list) and `not-built.tsx` (what an unbuilt screen shows).
- "cafe" and "look" (piece B): `screens/cafe.tsx` with `cafe-parts.tsx` (rows, boxes, the logo and cover) and `cafe-name.ts` (the name in two languages); `screens/look.tsx` with `look-colours.ts` (pure: which colours are offered and which looks are near one) and `use-look-colours.ts` (reads them on the phone). A look has its own colours, so a colour only narrows which looks are shown. A logo or cover changed here uses the page editor's photo field, which reads nothing. The colours and the pick are kept in that browser.
- "hours" and "reach" (piece C) keep their rules apart: `screens/hours-pick.ts` (which days, what is written, the week in words) and `screens/reach-contacts.ts` (the main number, the groups, adding), both pure, with `screens/reach-place.tsx` (address, branches, Wi-Fi) and `screens/setup-row.tsx` (the one-line row). `screens/reach-held.ts` keeps what is typed and cannot go on the page yet (a half-typed branch, a short number) in this browser, off the draft.
- "services" and "questions" (piece E): `screens/services.tsx` with `services-list.tsx` (the list), `service-view.tsx` (one card, front and back), `word-cards.ts` (the wording of found cards, up to three per request) and `services-data.ts`; `screens/questions.tsx` with `question-sheet.tsx` and `questions-data.ts`. Both use `part-picture.tsx` (a piece of the real page, drawn in the browser) and `ticks.ts` (what the owner unticked, kept on the phone).
- "sections" and "flavours" (piece G): `screens/sections.tsx` with `sections-add.tsx` (nothing read), `menu-section-list.tsx`, `menu-chips.tsx` (the guest page's category row), `menu-sheets.tsx` and `menu-fields.tsx`; `screens/flavours.tsx` with `flavour-sheets.tsx`. Rules, pure: `menu-model.ts` (a reading into sections and items, pasted lists, moving and merging), `menu-lists.ts` (section ideas), `menu-ready-sections.ts` (ready café sections), `menu-flavours.ts` (joining and keeping apart). `use-menu.ts` loads and saves.
- "voice" and "words" (piece D): `screens/voice.tsx` (the voice cards, own way, guest language) with `voice-pick.ts` (the pick, kept on the phone, also read by `word-cards.ts` so the card wording gets the voice), `voice-apply.ts` (writes About, titles, bottom line and message words on the page with no request; only empty or voice-written texts; also the both-languages press and its Undo), `bottom-line.ts` (the line at the bottom in each language), `voice-lines.ts` (ready lines per voice) and `voice-copy.ts`. `screens/words.tsx` (buttons and titles) with `words-messages.tsx`, `words-bottom.tsx` (bottom line, links, logo, saved contact), `words-data.ts`, `words-line.tsx` and `words-row.tsx`. Both use `setup-sheet.tsx` (the bottom window).
- "prices" (piece H): `screens/prices.tsx` (the list: a tab per section, hard-to-read prices first) with `prices-row.tsx`; `prices-item.tsx` and `prices-item-sheets.tsx` (one item: the Products screen's group boxes, group window, tags lines and more photos); `prices-guest.tsx` (the guest page drawn in the browser with the item's window open); `prices-add.tsx`; `prices-several.tsx` (move, price, hide, delete, with Undo). Rules, pure: `prices-model.ts`. `prices-typed.ts` keeps every letter typed in this browser (`nextap.setup.prices.<business>.<page>`) until it is saved, so a value the Worker would refuse stays as typed and nothing is lost on reload, Back or "Finish later".

- "choices" (piece I): `screens/choices.tsx` with `choice-parts.tsx` (section tabs, a group's card and price boxes, "which items get these?"). Rules, pure: `menu-choices.ts` (which groups a section has or is offered, ticking, prices, the group window, which items) and `choice-ideas.ts` (the offered groups: the fixed rules run on the phone, the writer's answer for a section no rule knows). `use-choice-ideas.ts` asks the writer once per such section (one request) and keeps what was unticked, with each item's prices, in this browser (`nextap.setup.choices.<business>.<page>` under `nextap.owner`). A group's option id says where it came from (`setup-xtra-`, `setup-sug-`, `setup-own-`; anything else is from the menu); only the first three follow "which items". Add-on groups read off the menu that no item has (`useReading().addOns`, e.g. a page added later) are offered unticked in every section.
- "times" and "menu-ready" (piece K): `screens/times.tsx` (one time per group of sections, written as the guest page's "Ready in" line on each item) with `times-model.ts` (the groups and every change, pure), `times-sheets.tsx` (move a section, an item that takes longer) and `times-picture.tsx` (the head of the guest page's item window). A pressed time saves at once; a proposed one is written only by "These times are right". Which section was moved is kept in this browser (`nextap.owner.setup.times.<business>.<page>`); without it the groups come from the names, and an item whose time differs from its group's shows under "An item that takes longer". `screens/menu-ready.tsx` (the checkpoint's two rows) with `menu-picture.tsx` (the page opened on its menu, in `phone-frame.tsx`, tried full size once pressed).

## What `useReading()` gives a screen

Photos are read when the owner presses "Read my photos" (or adds one from a later screen), and the reading goes on while they move on, so every value can change under an open screen. Only new photos are sent: menu readings are joined (`../onboarding/menu-parts.ts`; a part that lost a read page is read again), and a new screenshot fills only empty page details. `suggestion` is judged from all screenshots together and cannot be joined, so it is asked once. Without the reader, or before that press, it is all empty.

| Field | What it is |
|---|---|
| `suggestion` | `BrandSuggestion` or null: template ids, voice (`tone`), service cards to tick, About options, language |
| `addOns` | every add-on group read off the menu photos (`group`, `sections`, `needsPrice`), kept after `menu` is taken; one with no `sections` or on no item is for "choices" to offer |
| `menu`, `menuPhotoNames` | `MenuReading` or null (rows, add-ons, csv, what each photo gave). Call `menuTaken()` once it is in the menu |
| `busy`, `socialBusy`, `menuBusy` | something is uploading or being read; the screenshots; the menu photos |
| `socialFailed`, `menuFailed` | that reading did not come back |
| `socialCount`, `menuCount` | photos of each kind |
| `logoColours` | hex colours of the logo, read on the phone |
| `socialFiles` | the screenshots as files, this visit only (for colours read on the phone) |
| `found` | page details filled from the photos (`nameAr`, `area`, `phone`, …): the "from your posts" mark |
| `hoursHint` | hours as printed, when they could not be made into a week |

Names, place, numbers and hours are already written into the draft, marked unsure where they are (`fields`), and only where the page was empty. `useUploads()` (the tiles and their adding) is for the "send" screen.

## The menu the setup saves (read before pieces H to K)

It is the ordinary catalog draft the Products screen edits (`GET` and `PUT /catalog`, with its revision); nothing is new in the database.

- A section is a category: `{ id, title: { en, ar }, imageAssetId? }`, in menu order. Ids made here start `setup-`.
- An item's section is `categoryIds[0]`. `priceMinor` is null until someone types it (a price is never guessed). A published item with no price shows none.
- Either name can be missing when it is not known; the page's language is always there.
- Flavours are the option group with id `flavour` (`FLAVOUR_GROUP_ID`): single, required, each choice `{ label, priceMinorDelta?, imageAssetId?, soldOut? }`. The item's `priceMinor` is the lowest flavour's; a delta is what a flavour costs above it.

Use `useMenu()` (`screens/use-menu.ts`): `menu`, `change(fn)` (shows at once, then saves; `fn` must give the same result when run again on a newer menu), `flush()` before moving on, `marks` and `mark(fn)`. Only one mounted component may use it. It also takes a waiting photo reading into the menu, whichever screen is open.

`marks` live only in this browser (`nextap.owner.setup.menu.<business>.<page>`), so no screen may need them to work: `unsure[itemId]` lists `"price"` and `"name"` the reader doubted (the prices screen shows these first); `joined` holds the items each joined item was made of; `apart` the families kept apart, or only offered because their shared name is a general word such as "plate"; `dismissed` the section ideas the owner merged or deleted.
