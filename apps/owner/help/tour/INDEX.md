# Lesson and tour host

Parent: [Help](../INDEX.md). Everything here except `engine.ts` needs a browser to run fully.

- `engine.ts`: pure state machine (no React, no DOM): events in, next state out, and `view` for what the bubble says. A step that leads to a screen (`opens`: every side menu step) is never sent back to an earlier step. A `done` step also completes on `offline` (published, but the page never was); the Done sheet then says to publish the page (`endingTitle` in `words.ts`). A `done` step with a `later` line is a publish step: once the lesson saved something (and not while publishing or after a failure) the bubble offers "Not yet"; the Done sheet then says "Saved. Only you see it", leaves that step unticked and shows the line.
- `host.tsx`: the lazy chunk: runs the engine, draws the dimmed page, moves focus, saves the place.
- `watch.ts` (measures the page after a change; no polling) and `listen.ts` (the owner's taps and finished fields; a field the owner went into and left unchanged counts as filled unless it is empty or refused).
- `swallowTaps` in `listen.ts`: after a button of Help that changes the page ("Read the steps instead", "See example orders", Done of an example), taps are ignored for half a second, so a double tap presses nothing on the next page.
- A topic with `examples` has "See example orders" in its last bubble, above "Read the steps instead"; one with `example` has no written steps and reports its end (`onExampleDone`). A label marked `data-help-top` stays lit and nothing is drawn on or above it (`Area.ceiling`).
- `preview.ts`: the parts of the Pages preview (a same-origin iframe) by the markup its editor bridge already reads: which are there, the tab they are on, where they are on the owner's screen, the owner's taps in the frame across reloads. It only listens and reads; the page guests get is untouched.
- `dom.ts`: finds markers and the page's own dialogs. Inside the editor window (a native modal) Help moves into the window, which ends above the lesson bar. `place.ts`: hole, blocked areas, bubble and scrolling geometry (over a list taller than the screen the bubble sits on the dimmed top bar when it fits).
- `pieces.tsx`, `tour.css`, `words.ts`: bubble, bar, sheets, Continue card. Plain CSS so none of it lands in the app's first stylesheet. In a sheet or a bubble the words (and steps) scroll; the buttons stay in view with large text.
- `storage.ts`: in `localStorage`, the lesson left midway (per business and page) and the screens whose tour was offered (one list for the whole phone).
- `offer.tsx`, `offer.css`: the offer of a screen's tour, its own lazy chunk. Once per screen on this phone and once per app opening; only with 2 or more parts present; never while a lesson or tour, a window, an order that rings or waits, the Products screen's bottom buttons, a save, a failure, loading or typing has the floor; none when storage is off, and none on the cashier phone. A tour opened any way counts as offered.

Page tours ([`../topics/tours.ts`](../topics/INDEX.md)) use `read` steps only. The engine walks just the parts that are on the screen (`partsOf`), so the count is this owner's count; a part that goes away is left, and leaving the screen ends the tour. In a window Escape ends the tour alone, and the window stays open. A full-screen page inside a route is a page of its own (`World.sub`, read from `data-help-sub` on its "?"; [`sub-tours.ts`](../topics/INDEX.md)). "Read the steps instead" in the first and last bubble opens the topic's `help` screen. The owner app's own bars at the bottom count as the end of the screen (`floorFor`), so no lit control is behind them. While the part about the floating + button is lit (`data-help-bar="quick"`), the button moves above the bar.

What the bubble does beyond lighting the step's control:

- The bar shows one circle per step; when they do not fit on its one line (many steps, a narrow phone, large text) it shows the current circle and "3 of 8" (`Ticks`).
- A step's `light` is lit in place of its `anchor`: a whole list, so any row's button can be tapped; the step still follows the `anchor` (the tapped row's, by `data-help-item`).
- A step with `room` lights a whole screen: the screen ends above the bubble too, so the bubble covers none of its buttons (not while the keyboard is open).
- A `tap` step with `next` and `until` keeps its own words, with no Next, until that marker is there (the offer's start date).
- A step's `or` also ends it, as saved and not published: what the app says to someone who may not publish, where the button would be.
- A step's `via` is lit while its `anchor` is not on screen; with `over: true` it is lit while the via itself is on screen (the X of a window that covers the anchor). A lit way there hides the step's `fine` line.
- A step's `ask` is lit while the app's own question is up (a sheet before Publish), with its words; the whole sheet is the marker, so each of its buttons can be tapped.
- A step's `lack` ends the lesson on the "nothing to work on" sheet when the lesson has reached that step (Publish with nothing new to publish).
- A step with `holds` is never sent back to an earlier step while its control is away: a Save that shows only after a change (also right after the tap that makes the change, before the page redraws), or a Publish that waits for a delete's Undo. Its `via` says what to do.
- After a failure nothing is blocked and no warning of a risky step is shown: the step's `failed` words and the app's own message are.
- The "nothing to work on" sheet (`missing`) also shows inside the editor window, and is not shown when this lesson's own job removed the last thing.
- While the screen a step opens is loading, nothing is lit.
- A step with `leaves` (cashier mode) is not kept to continue later once it is saving.
- A button that closes its window before the save answers reports through `followDone(answer, anchor)` (`live-editor/editors/done-result.tsx`); one that may be gone by then renders a hidden `data-help-report` (`screens/catalog/index.tsx`, `screens/loyalty.tsx`).

Layers: z 60 (over the app's dialogs), z 40 when the page opens its own dialog that the step is not in; the counter ring (90+) stays on top. The counter's corner button (orders not confirmed) sits above the lesson bar, and under a Help sheet while one is open (`tour.css`).

While a lesson runs, `html[data-help-bar]` leaves room under every screen (and the Pages preview) for the bar.

## Steps to copy

Only the parts that differ are shown: every step also has `title`, `short` and `say` (both languages) and its `screen`. Order matters: the engine skips a step whose goal is already there, and goes back to the step that opens a control that is gone.

| Step | When it is done |
|---|---|
| `{ kind: "see", anchor: "page.profile-hero", appears: "field.hero-name" }` | the window of a preview part opened |
| `{ kind: "fill", anchor: "field.hero-name" }` | the field changed and was left |
| `{ kind: "tap", anchor: "hours.same" }` | the control was tapped |
| `{ kind: "done", anchor: "editor.done", busy, failed }` | Done saved, whether its window stayed or closed |
| `{ kind: "done", anchor: "pages.publish", busy, failed, later }` | published; `later` offers "Not yet" |
| `{ kind: "see", anchor: "catalog.category.add", appears: "catalog.category", fresh: true }` | a NEW row, however many there were |
| `{ kind: "see", anchor: "editor.close", gone: true }` | that control is gone (the window was closed, by any button) |
| `{ kind: "tap", anchor: "share.copy", next: { en: "The link is copied. Then tap Next.", ar: "…" } }` | the owner's Next after the tap: for what cannot be seen (share sheet, print, download, WhatsApp, photo picker, `window.confirm`) or picking several. Never say it was finished. |
| `{ kind: "read", anchor: "catalog.list" }` | Next (page tours) |
| `{ kind: "read", anchor: "editor.fields" }` | Next, in a lesson: the owner changes what they like. No Next while the `done` step after it has its control switched off (something is missing or uploading) |

## Parts of the preview

| Anchor | What is lit |
|---|---|
| `page.<section>` | the part and its Edit or + Add pill (`PAGE_SECTIONS` in `anchors.ts`): `profile-hero` business name, `opening-hours`, `contact-actions`, `add-contact`, `top-picks`, `catalog-offers`, `gallery`, `catalog-products`, … |
| `page.<section>.add` | the + Add card: only `social-links`, `faq`, `payment-options`, `catalog-categories` |
| `page.toolbar`, `page.toolbar.up`, `.down`, `.hide` | the toolbar, or a button of it, for the part tapped last |
| `page.tab.<home\|catalog\|cart>` | the preview's bottom tabs |

A part on another tab, or behind Customer view, needs no extra step: the bubble leads there ("Tap this tab at the bottom.", "Tap Back.").

- A tap on the gallery opens the Photos screen (`photos.add`), not a window.
- Services, reviews and locations keep their + Add card at the end of a swiped row, where a mouse drag opens a card. Tap the section instead: its list screen opens, with its own Add button: `{ kind: "see", anchor: "editor.add", appears: "editor.fields" }`, then `editor.done`, which goes back to the list (nothing to close).
- Editor windows: `field.<id>` (the `Field` id), `photo.<slot>`, `editor.done`, `editor.close`.

On the cashier phone (`counter`) the host has only that phone's lessons and tours. A tour there also gives way to `tourAside` (Undo, an order in New, "Time to start": `screens/counter/cashier-work.tsx`), comes back to the same part, and has "Read the steps instead" in its first and last bubble. While `aside` (an order waiting or open, or the Help pages on screen) it draws nothing, blocks no tap, and the lesson waits where it is.
