# Orders that ring no phone, spec

Status: **approved by the owner on 2026-12-24; built the same day after the cashier page** ([CASHIER.md](CASHIER.md)), because both change the same screens; not live. Task F-4 in [TASKS.md](TASKS.md).

## Today

The push reaches no phone (none connected, or every one fails). The Worker deletes the order's row and answers 503 `staff_unavailable`. The customer reads "Not sent. Show this to your waiter". Nobody at the café learns of it.

## What the owner approved

1. The order is kept and the customer reads that it was sent, and to tell the waiter too.
2. A window tells the cashier first. The owner's app shows it when nobody answered within 3 minutes, or when no cashier phone is set up.
3. One window for any number of orders. It waits while the cashier is in the middle of something; a small line shows meanwhile.
4. Lowest cost: no repeated checks. The open screen keeps one sleeping live connection, as the customer's page does.
5. The server may hold the order's content until a phone picks it up, 24 hours at most.

## How

**Server**
- Push delivered: nothing is held. This is every normal order (the open screens' ring is below).
- No push delivered, or push not configured: the order's row stays `waiting` and the page's order book holds the same content the push would have carried. The answer is 202 with `unrung: true`.
- Order book: one new schema entry (entries only add), content in a place of its own. It goes when a cashier phone says it saved it, when anyone answers or the customer cancels, and after 24 hours. The owner opening the order does not remove it, so a cashier phone that connects later still gets it (decided 2026-12-24 by the project's coordinating assistant, after a test found that nobody might make such an order). The object's alarm becomes the earlier of the nightly run and the oldest content's 24 hours; the nightly run is already safe to repeat.
- Live connection for staff: one route on the owner side and one for the cashier phone, behind the same sign-in and page checks as their other order reads, with an `Origin` check. Accepted with the Hibernation API, tagged apart from customers' sockets. On connecting it sends what is held; later only a new held order and "answered".
- Without the order book object (tests, a Worker with no binding) today's 503 stays.
- No order content in logs, D1, analytics or backups.

**Cashier and owner apps**
- Connect only while the app is on screen, signed in and on a plan and page that takes orders. Reconnect with growing waits. Never poll.
- A held order is written to this phone's order history by the same code path as a push, once per order id, and joins New. The cashier app then says it is saved.
- The owner's app keeps the 3-minute wait itself and drops the order when "answered" comes.
- Window: "N orders are waiting", why nothing rang, the oldest one, "See the orders", and "Turn on alerts" (cashier) or "Connect a phone" (owner). It rings when sound is allowed.

**Customer page**
- Same receipt, stamp and motion. Only the words change for a table order: "Order sent. Please tell your waiter too." and, on the waiting card, "Please tell your waiter too." until staff answer. Delivery and pickup already hand the order to WhatsApp; check their words stay true.
- No animation is dropped or re-timed.

## Must not break

- A normal order: same requests, same stored rows, same answers, same speed.
- The same order sent twice is one order. Limits per table and phone, spam flags, stamps, group stamps, nightly totals and busiest hours keep their rules.
- Two phones answering at once: the first wins, as now.
- An older app or customer page with a newer Worker, and the reverse, still work: an old page treats the 202 as sent.
- Release order: the Worker that owns the order book first, then the owner Worker and the apps.

## How it was built

- Server: `order-book-unrung.ts`, `domain/order-held.ts`, `routes/order-live-staff.ts`. Apps: `apps/owner/unrung/`.
- The staff connection says `hello` (whether a cashier phone is set up, and the unanswered orders), then `order` and `answered`. Of these orders only the cashier app answers, with `saved <id>`; both apps also send `want` and `check` (below). The owner app remembers on its own device which orders the owner opened, and does not bring the window back for them. A new order on a connection older than a minute closes it with code 4001, so the app signs in to it again before it gets content.
- Since 2026-12-28 the same connection carries the staff's order taps (Confirm, Ignore, Ready, the check, Cancel, stamps) in place of a request each: `call {n,path,headers,body}` from the app, then `got` and `answer` from the Worker (`order-book-staff-calls.ts`, `apps/owner/unrung/line.ts`). Each runs through the same routes and is checked against the sign-in again. The app sends the request itself when the connection is not there, says nothing for 1.5 seconds or closes, and when the tap is refused by sign-in or fails. `hello` says `calls: true` when the Worker takes them; `STAFF_LINE="off"` on the Worker the app talks to turns it off.
- A refused connection (signed out, no right to the page's orders, a plan without it) is not tried again until the app is next shown or the network returns. A WebSocket tells a page nothing about why it failed, so after a first failure the app asks the same address once as a plain request: the Worker runs the same checks and answers 426 when the connection is allowed. Only then, or when the Worker cannot be reached, are the tries repeated, with growing waits. The owner app does not open the connection for a team member without the page's edit right.
- The window shows the oldest order. Staff are "in the middle of something" while a field is in use, something they typed (a number, a phone number, long text) is not yet saved, a dialog or the camera is open, an answer is held for Undo, or for 4 seconds after a tap. A tap outside the window or Escape leaves the small line.
- An order saved this way stays in the cashier's New for 24 hours, not the 12 hours of a pushed one.
- The owner app watches the page on screen only.
- The customer cart script's size limit went from 11,778 to 11,870 bytes for the new words (2026-12-24; the owner approved it the same day).

## Open screens ring at once (2026-12-30)

An open cashier app must not wait for the push: a push service can accept a message and deliver it a minute late. Every accepted order that is not booked for later now also goes over the staff's live connection as the order is written (`{type:"ring", id, order}`, the push's own content), also when the push is delivered.

- Who rings (`domain/staff-ring.ts`): a phone the push rings, or leaves out (waiter sections, the plan's one phone below tier 3), is treated the same. A screen whose phone has no alerts goes by its staff member's own tables. "Ring for table orders only" travels in the content (`q: 1`): the screen keeps and lists the order and does not ring. The owner app names its alerts' id in the connection's address (`d`). When the page's phone list can't be read, who the push would leave out is not known: every open screen of the page rings, and the order's row keeps that, so catch-up names it too.
- Sign-in freshness is unchanged: no content to a connection older than a minute. It is closed with 4001, signs in again, and gets the order on connect.
- Nothing is written for it. A screen that connects within 5 minutes of the order is rung it again as it connects, built from the order's own row (below). Table `order_ring` (object schema version 11) is no longer written; version 13 empties it.
- Every open screen is told `answered` when any order is answered or cancelled, however long after it came.
- The app keeps it in the phone's order history by the push's code path and rings. It is not an order that rang no phone, and gets none of those words. The push that follows is the same order: listed once, rung once, its notification silent when the app is on screen (or the order was already answered).
- Cost per order, with no staff screen open: nothing beyond one column on the order's row. Per open screen: nothing is written; when its connection is older than a minute, one reconnect (one Worker request, one order book request, and the sign-in check's D1 reads: 2 queries in one D1 call on the cashier phone, 3 queries on the owner app). No D1 write, no polling.

## Catching up a screen that connects (2026-12-31)

A phone that was away (app closed or hidden, a dead connection, off line) ends up with every order still waiting that it should have, and drops the ones answered meanwhile ([problems 1 to 7, 11 and 12](../../known-issues/orders-reaching-the-cashier.md)). It works for any order still waiting and less than 24 hours old.

- Kept for that: column `ring` on the order's row (object schema version 13): which phones ring, the business and page ids, the card's standing with the name of its ready gift, the gift used or missed, and "do not ring". The rest of what the push said comes from the row's record. No row is added, no D1 read or write, and nothing is logged. A booked order has none: it rings at its time, from the list of booked orders.
- An app that can catch up adds `c=1` to the connection's address. Its `hello` then has `waiting: [{id, age}]`: the waiting orders this screen rings for (the sections above) that are not sent on this connection, plus any order that rang no phone and was saved by another phone. Oldest first, 200 at most (the newest). The newest 10 of the last 5 minutes come at once as `ring`.
- The app sends `want <id> …` (10 at most) for those it does not hold, and gets `{type:"missed", orders:[{id, age, order}]}`, then asks for the next 10. `order` is what the push carried (a very long order is cut as in a push), with `at` the time the order came. Content goes only on a connection opened in the last minute; an older one is closed with 4001, signs in again and goes on from there.
- A missed order is kept by the push's code path with `missed: 1`: listed in New for its 24 hours. Only one sent within the last 60 minutes is rung, once per phone, also if the app has just left the screen (no push will ring for it); an older one is listed without ringing. "Ring for table orders only" still applies.
- The app sends `check <id> …` (100 at most) for the orders it keeps as new that were not named, and gets `{type:"settled", answered:[…], cancelled:[…]}`: ids only, so no sign-in age applies.
- An app from before this sends no `c=1` and is sent what it was before: every order of the last 5 minutes as `ring`, and no `waiting`. A newer app on an older Worker gets no `waiting` and asks nothing.
- Late counts from when the guest sent the order, on the ringing screen as in New.

## "I got it" on open screens (2026-12-30)

When the order book first stores a customer's "I got it" (by request or over their connection), it sends each open staff screen `{type:"picked", id, age}`: the order's id and how long ago in ms, nothing of the order. As `answered` and `later`, it also goes on a connection older than a minute, which is not closed. A repeated tap sends nothing. The app marks the order it has kept (an order it does not have is ignored), so an open Ready tab moves it at once; "Not picked up" still wins.

A screen that was not connected learns of it as before, when the app or the order is opened: the late-minutes read (`receivedAges`, by id), the check of one order and the Ready answer (`receivedAge`) carry the same age. The app counts it back from its own clock, so a wrong phone clock never gives more than the 5 minutes left, nor takes an order off early. A tap already 5 minutes old goes straight to history. An older Worker sends no age: the 5 minutes start as the phone learns of it. The time is when the server stored the tap. No polling, D1 read or write, or extra row write; an outgoing WebSocket message is not billed.

## A dead connection (2026-12-30)

iPhones drop a connection without saying so. On screen the staff app pings every 20 s and replaces a connection that sends nothing back within 8 s, or does not open within 10 s. Back on screen it opens a new one; with a tap still in flight it pings the old one instead, and if nothing comes back the tap goes out as its request. The runtime answers pings without waking the order object. Cost per screen on screen 12 hours a day: about 2,400 more billed request units a month than at the former 75 s (WebSocket messages are billed 20 to 1).

## Known limits

- A screen is caught up when it connects. Closed or hidden, it learns nothing: its notification is still what rings it.
- Over 200 waiting orders, a screen is named the newest 200; the rest come at a later connection, as those are answered.
- An answered order stays in New on a phone that is not connected, until it connects.
- An order opened in the owner app on one device can still show the window on the owner's other device until someone answers it.

- With every app closed nobody at the café is alerted; the customer's message is the safety net.
- A push service that accepts the message for a phone that is switched off counts as delivered, as today.

## Proof wanted

Unit and integration tests for each rule above, one test that a normal order stores no content and makes no extra call, expiry at 24 hours, access refused to another business, another page, a signed-out phone and a foreign origin, and a browser run of the whole path in both languages: no phone, order, window, confirm, customer's page updates.
