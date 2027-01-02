# Team, sign-in and Help

Purpose: What the owner chose for the People & access page, sign-in messages, the account page and Help (T-1 to T-4, G-1 to G-4, K-1 to K-3 in [TASKS.md](TASKS.md)).

Boundary: The Team page, a person's page and T-5 are built (`apps/owner/screens/collaborators.tsx`, `screens/team/`), not live. Signing in over an open page (G-2) and the sign-in messages (G-1) are built, not live, and so are the account page, the phone picker and the lesson after a failed save. What the pages hold today: [loyalty, team, help, sign-in](inventory/loyaltyteam.md).

## Where this stands (2026-12-25)

- Approved: T-5 phone removal, the Team page, one person's page with roles (built).
- Built (2026-12-25), not live: G-2, sign-in opens over the page so typed text stays, and G-1, the sign-in messages (both below).
- Built (2026-12-25), not live: G-3 account page, G-4 cashier phone picker, K-2 lesson after a failed save (all below). K-1 already works.
- Chosen, to build: K-3, formal Arabic for the older words (below). The new words above are already formal.
- Built (2026-12-25), not live: T-4, access turned off while working (below).

## Access turned off while working (T-4), chosen by the owner 2026-12-25

Run 2026-12-25 on a local copy: with a helper's access all turned off, Save said "Your access was just updated. Reload and try again" however often it was tried, and after a reload Home blamed the internet connection.

Drawn (the project's `design/team/helper-access-en.png` and `-ar.png`): 1, one clear screen; 2, better words on the same screen. The owner chose both together. Read as: the clear screen first, then "Back to what I typed" shows the same screen with the better words.

- The clear screen: "You no longer have access", which business, "Your last change was not saved" after a refused save, one main button "Ask the owner" (WhatsApp with a ready message naming the business and the helper's email; the helper picks the chat), and "Check again".
- "Back to what I typed" (only with something typed): the page as it was, with a bar at the bottom: "The owner turned off your access.", "Ask the owner" and "Check again". The bar sits above the bottom menu and the page, sheets and windows end above it, so it covers no Save button. It is said once: a refused save in the page says only "Not saved.". Another screen brings the clear screen back. Once the access is given back, "Check again" (on either) closes it and the typed text can be saved.
- Opened again: "You don't have access any more", the email, the same two buttons. This also replaces "This email has no business yet" for a helper on the phone that had seen their access.
- Added while building, not drawn: "Sign out" at the foot (the screen covers the menus) and "Open another business" for a helper with another page.
- Turning off only some switches is unchanged: each screen already says there is no access.

As built (`apps/owner/access-off/`): no server or database change and no new request. The phone notes which pages the person held as a helper, from the discovery list; a page leaving that list is what shows the screen, so an owner never sees it. Sign out forgets the note. A phone that never saw the access (another phone, or cleared storage) shows today's screens.

## Signed out while typing (G-2), approved by the owner 2026-12-25

Run 2026-12-25 on a local copy: a product description was typed, "Save changes" got 401, and the sign-in screen replaced the page. Signing in reloads the app (`onSignedIn` in `workspace.tsx`), so the text is lost.

- Keep the screen mounted and cover it completely (opaque, above every open window, not clickable). Nothing is written to the phone.
- The cover is today's emailed-code sign-in with "You were signed out. What you typed is still here." and the email filled in.
- Same email: the cover closes, a line says to press Save. Nothing saves or publishes by itself.
- Another email: reload, so nobody sees the last person's page. Sign-in itself does not change (same code, same 30 days).
- Needs one small server addition, no database change: `/owner/discovery` returns the signed-in email, so the app can compare.
- Text is still lost if the app is closed or reloaded while signed out.

As built (2026-12-25, `apps/owner/signed-out-cover.tsx`, `session.ts`), beyond the above:

- While signed out the app sends nothing. Back and forward are undone, and Escape does nothing.
- "Signed in again. Press Save changes." stands above a product's Save button. Other screens say a general line at the top for 8 seconds.
- With nothing typed and no save refused on the screen now open (only its reads failed), signing in loads the app again instead.
- With nothing open yet (first visit), the sign-in is the whole screen, as before.
- A ringing counter-mode phone gets a "Stop the ring" button on the cover.

## Sign-in messages (G-1), built 2026-12-25 (words only, no drawing)

- The page chooser says its own cause: "This email has no business yet" (with "Use another email" and "Try again"), or "Your businesses didn't load" (with "Try again"). "Sign-in is managed by your business" is gone.
- An invitation that got no answer says "We couldn't reach NexTap" and that the invitation is not lost; a server fault says "NexTap had a problem". Only a refusal says the invitation does not work.

## Build first: level 1 fix, taking orders away must take the phone too (T-5)

Confirmed 2026-12-25 on a local test copy (real routes, real migrations, pushes captured): a helper with `page:edit` connected a phone; the owner removed all access. The helper was then refused history and could not connect again, but **the next order was still pushed to that phone**. Removing the phone with `DELETE /owner/businesses/:businessId/pages/:pageId/pager/subscriptions/:id` stopped it.

The design, with no database or server change:

- After a save that takes "Orders, money, edit page" away (by a switch, a role or "Stop all access"), a sheet opens: "Remove their phone. It keeps getting orders until you remove it here."
- The app cannot tell whose phone is whose (a subscription stores no person), so it lists every connected phone with its name and date and a "Remove" button. The owner's own phone is shown as staying. "Done" closes.
- It uses the existing list and remove requests, only when this happens. With no other phone connected, the sheet does not open.
- A phone can keep ringing for up to a minute after removal (`sendPager` keeps its list 60 seconds).
- An owner app left open hears of orders that rang no phone for up to a minute more: an older live connection is closed and must pass the checks again (`order-book-unrung.ts`, read in code). What a phone already saved stays on it.

## Team page

Chosen 2026-12-25: the people first, with one large "Invite someone" button that opens the email box. Not chosen: the email box kept on top of the list.

The owner then asked for it to be clearer, and accepted this on 2026-12-25:

- Title "Who helps you?", then the count of helpers and of people waiting to join.
- One line per person: what they can change, and whether they see orders and money.
- "Waiting to join" apart from "Did not join in time". An ended invite offers "Send a new invite" (the existing invite request; the Worker refuses Resend once it has ended).
- Someone who is not the owner and opens this page's address sees "Only the owner can invite people", "Ask the owner" (WhatsApp with a ready message) and no form. The Worker refuses them everything on it (`tests/integration/phase2-contracts/owner/owner-collaborator-invite-denials.test.ts`).
- Revoked and accepted invites under one closed line. The result of Send again and Cancel invite shows on its own row.
- A removed membership (`active` = 0) stays listed and says so.

As built (2026-12-25), beyond the choices above:

- "?" at the title shows the page's tour, which leads to the written steps. "Invite someone" opens a sheet with the email box.
- A person with orders reads "Sees orders, money and customers' numbers"; with Wi-Fi sign-ups only, "Sees Wi-Fi sign-ups. No orders or money".
- A role reads as turned off up to 3 switches for Admin and 2 for Menu; beyond that it is "Custom", naming what is on.
- Save keeps the person's page open and says "Saved". Leaving with a moved switch asks first.
- "Stop all access" is for this page; a helper with access on another page is told so.

## One person's page

Asked and approved by the owner 2026-12-25: switches, so one person does not get everything, and roles that switch them on, each still changeable.

- Three roles on top: **Admin** (all 13 permissions), **Menu** (menu items, categories, offers, photos), **Look only** (see the page). Picking one sets the switches.
- The switches: "Orders, money, edit page" (`page:edit`), "Publish changes", "Menu items", "Menu categories", "Offers", "Photos", "Loyalty stamps", "Stats", "Planned changes", and "Wi-Fi sign-ups" with See, Download, Delete. "See the page" (`page:read`) is on whenever anything else is.
- A role is not saved: it is worked out from the switches (no database change). A role with some switched off reads "Admin, 1 turned off"; any other set reads "Custom". The Team page line shows the role and whether the person sees orders and money.
- "Loyalty stamps" turns "Orders, money, edit page" on, as the Worker requires.
- "Offers" opens the schedule requests for offers only (`routes/owner-schedules.ts`). Without "Publish changes" a helper makes and changes offers that start now and reach customers with the next Publish; a later start, and ending or re-dating an offer customers already see, need "Publish changes" (2026-12-25, the strict reading; the owner can loosen it). Nor can anyone without it move the end of a published planned change. Each refusal says its own reason. Offers are made on Products, so the person also needs "Menu items".
- A waiting invitation whose email did not go out says "Email not sent" instead of "Sent".
- "Save" (the existing request) and "Stop all access" (saves an empty set). Inviting people, cashier PINs, cashier phones and removing a guest's card stay the owner's.

## Who gets orders (read in code, 2026-12-25)

- Order history, Sales, money, Stop orders and Pager devices need `page:edit` on the page. A helper without it gets none of them.
- A helper with `page:edit` reads the same server copy as the owner. Nothing is stored again per person. Their phone keeps its own copy only if it is connected to ring.
- Below tier 4 only one phone rings (`phonesForTier`), so a helper adds no ring. On tier 4 each connected phone adds one push for each order it rings for.
- A connected phone is not tied to a person (`pager_push_subscriptions`): see T-5 above.
- A permission for orders apart from page editing needs a database migration (the CHECK list on `owner_page_grants`) and a server change.

## Arabic in the app and Help (K-3), chosen by the owner 2026-12-25

Formal and simple Arabic, everywhere. Help, lessons and tour cards are rewritten from everyday Egyptian, and any everyday wording left in the app is made formal. Not chosen: everyday Egyptian. Example: «كيف نساعدك؟», not «محتاج مساعدة في إيه؟».

## Account page (G-3), chosen by the owner 2026-12-25

A page of its own. Pictures: `account-1-own-page-en.png` and `-ar.png` (the project's `design/account-help/`). Not chosen: a few lines at the bottom of More with no new page.

- The first line of More shows the name and email (with no name: the email) and opens "Your account".
- "Your name": a box with a pencil. It saves by itself, with "Saved" and Undo (today's `PUT /owner/profile-name`).
- "Email you sign in with": shown, not editable. "To use another email, message NexTap." with the Contact NexTap link. No screen changes an email, so NexTap does it by hand. An account holds no phone number.
- "Lost a phone?" opens a sheet: "Sign out your other phones? Every other phone and computer signed in with EMAIL is signed out. This phone stays in." Buttons "Sign out the others" and "Cancel". After it, a short note: "Only this phone is signed in now."
- The owner also reads in that sheet: "Your cashier phones are signed out too. Sign in on each one again." A cashier phone works on the sign-in of whoever set it up (`requireCounter` in `routes/owner-counter.ts`, read in code, not run).
- "Sign out of this phone" is today's sign-out. Sign out in the café-name menu stays.
- Needs one small server addition, no database change: end every other session of this email (`owner_sessions`). The email comes from the same `/owner/discovery` addition as G-2.
- Arabic is formal (below).

As built (2026-12-25, `apps/owner/screens/account.tsx`, `POST /owner/sign-out-others`), beyond the above:

- Signing out other phones does not stop order alerts: a phone's alerts are not tied to its sign-in. The sheet says so and links to Pager devices, where the phone is removed. This line was added while building, not chosen by the owner.
- The cashier line shows only when the owner has an in-store page. "Undo" shows only when there was a name before.
- On wide screens, which have no More, "Your account" is a link at the foot of the side menu.
- A cashier phone cannot sign the others out.

## Signing out clears this phone, built 2026-12-25

The coordinator's choice, not yet the user's: they asked which is better for the business and what it costs (neither way costs anything), so it can still be changed before launch.

- What goes, on every way of signing out: kept orders (names, WhatsApp numbers, addresses), the cashier's list of opened orders, sales follow-up numbers and messages, lesson positions, and the unsaved setup draft. Language, counter mode, ring settings and the order-phone connection stay.
- A phone connected for order alerts keeps getting them, with their details, but keeps none in Order history while signed out. A phone not connected has its order notifications closed.
- Sign out on this phone: each order kept on the phone is looked up by its id in the account's Order history answer (one read per page, whatever the order's day). If any is not listed, a sheet says so, says how many orders signing out deletes, and offers all of them as a download (the same list the download reminder uses), then "Sign out". When the answer is whole it says how many are saved only on this phone; when a day could not be read, older days were not in that answer, or the account could not be asked, it says some may not be saved anywhere else.
- Without a connection nothing is removed: the app says the owner is still signed in and nothing was deleted, and stays on the page.
- "Sign out the others": the other phone clears everything when it next opens NexTap. The sheet says so, including the old orders saved only there.
- A session that only ran out (30 days unused) is not a sign-out: guest data goes, but orders older than 44 days and an unsaved setup draft stay for the next sign-in.
- The Worker tells the two apart from the same session row it already reads (`401 unauthorized` with `signedOut: true`): no added query, no migration. An ended session's row now stays until its own end date instead of being removed at the next sign-in.
- Not removed: the phone's browser history can still hold an order's address from a tapped notification. A phone that never opens NexTap again is not cleared.

Code: `apps/owner/sign-out/`.

## Cashier phone picker (G-4), search chosen by the owner 2026-12-25

The list of names with a search box above it. Picture: `picker-1-search-and-list-en.png` and `-ar.png` (the project's `design/account-help/`). Not chosen: search only, with no list.

- The search box appears when there are more than 7 businesses. Typing keeps the matching names; no match says so and offers "Show all". Arabic digits and alef forms match their plain forms.
- Picking a name keeps today's question, "Make this phone a staff phone for NAME?".
- Grouped by type of business, as buttons under the search (chosen 2026-12-25; not chosen: headings in one list). "All" first with its count, then each type with its count: Cafés and food, Markets, Pharmacies, Salons, Clothing, Clinics, Offices, Other. Picture: `picker-3-by-type-en.png` and `-ar.png`, option A.
- The buttons show only when there are at least 2 types among the names. Typing searches all names. Arabic: «الكل، مطاعم وكافيهات، سوبر ماركت، صيدليات، صالونات، ملابس، عيادات، مكاتب، أخرى».
- The type is saved on each page (`business_type_preset_id`; use the page the phone would be set up for) and is not yet in `/owner/discovery`: one more column on that query, no new request, no database change.

Built 2026-12-25 (`apps/owner/screens/counter/staff-place-list.tsx`).

## A lesson after a reload (K-1), checked 2026-12-25

Nothing to design. On a local copy, "Change a price" and "Set up loyalty stamps" were reloaded midway: both offered "Continue: NAME?" with "Continue" and "Stop", also when the app reopened on Home. The old finding did not happen again.

## A lesson after a failed save (K-2), chosen by the owner 2026-12-25

Seen on a local copy: "Set up loyalty stamps" with 99 stamps, Save pressed at the free-item step. The page marked the stamps box in red; the lesson still said "Tap the free item boxes."

Chosen: the lesson goes to the box with the problem. Picture: `lesson-failed-save-en.png` and `-ar.png` (the project's `design/account-help/`), option A. Not chosen: the bubble closes and only the bottom bar speaks.

- At any step, when a save fails and the page marks a box wrong (`aria-invalid`), the lesson lights the first such box and says in red: "Not saved. Fix this number, then press Save program." (the box and the button named as they are on that screen). The bar reads "Fix the number". Arabic: «لم يتم الحفظ. صحّح هذا الرقم، ثم اضغط «حفظ البرنامج».»
- Once the box is fixed the lesson goes back to the Save step.
- A failure with no marked box (no connection, a server refusal) stays as today, on the Save button.
- App only: no server or database change.
- The pictures use today's Loyalty page. The new Loyalty tabs save by themselves; the rule is the same wherever a save fails.

As built (2026-12-25, `apps/owner/help/tour/`):

- The Loyalty boxes no longer have a save button, so a wrong value there saves nothing. Seen in the running app on "Add a product" with a wrong price instead.
- A lesson now reads a box after it has checked itself. Before, "Smallest order for a stamp" said "Saved" for an amount that was refused.
