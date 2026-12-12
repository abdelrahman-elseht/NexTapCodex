# Counter mode ring

Parent: [owner application](../INDEX.md). Owns the owner app's counter mode (the user's name for it): while the app is open on screen, a new pager order rings on a loop until staff tap it, and the screen stays on. The Web Push pager (`../public/pager-sw.js`) stays the alert when the app is closed or hidden.

- `flag.ts`: the on/off flag the shell reads at start; the rest of this folder loads only on phones that turned it on.
- `store.ts`: state, the service worker message (`nextap-pager-order`) and its "ringing"/"off" answer, silence, dismiss, notification close.
- `ringer.ts` and `ring-sound.ts`: the looping ring (a WAV built in memory, no sound file) on one `<audio>` element, plus Android vibration.
- `wake-lock.ts`: Screen Wake Lock, asked for again whenever the app is shown.
- `counter-ring-host.tsx`: ringing screen, order list and the "tap to turn the ring on" bar after the app reopens. Each order is laid out by `../screens/order-lines.tsx` (one item per line with its quantity, options under it, address, delivery instructions and note set apart). The list fits the phone's width, can be made bigger, and each order has Open (or "Open to stamp"). Orders staff close (Got it, Hide) move to "Earlier orders" on this phone for 12 hours (at most 30, `nextap.owner.counterHandled`), so they can be opened again and are never counted again on catch-up; Order history links to the full list. An order that arrives before the ring is turned on after a reopen is listed (with its lines) without ringing, and the notification keeps its sound.
- `counter-orders-choice.tsx`: the owner's per-branch choice on the Pager devices screen: counter mode rings for every order, or table orders only (`PUT /pager/counter-settings`, table `page_counter_settings`). Delivery and pickup orders marked `q:1` still come as normal notifications and stay in order history; counter mode neither rings for nor lists them.
- `counter-ring-card.tsx`: the switch on the Pager devices screen. `ring-button.tsx`: the small "Turn on ring" button in cashier mode's header. `copy.ts`: English and Arabic words.

How it avoids two sounds: on each push the worker asks visible owner windows whether they will ring (up to 500 ms). Only an answer of "ringing", sent once the sound has really started, makes the notification silent. The notification is always shown, because iPhone needs one per push.

Catch-up: an order that arrived while the app was hidden (for example ordered from Safari on the same phone) has no open window to ask. When counter mode is on and the app comes back on screen, `catchUp()` reads the owner notifications still in the list (`pager-*` tags, shown in the last 15 minutes, with the order link the worker saved as `data.open`) and rings once for the ones it has not seen.

Not to be confused with `../counter-mode.ts`, which is cashier mode's flag (a phone locked to the cashier screen). The ring host sits above both the owner app and the cashier screen, so a cashier phone rings too.
