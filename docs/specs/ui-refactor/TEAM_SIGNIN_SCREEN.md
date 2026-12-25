# Team, sign-in and Help

Purpose: What the owner chose for the People & access page, sign-in messages, the account page and Help (T-1 to T-4, G-1 to G-4, K-1 to K-3 in [TASKS.md](TASKS.md)).

Boundary: Designs only, nothing built. What the pages hold today: [loyalty, team, help, sign-in](inventory/loyaltyteam.md).

## Team page

Chosen 2026-12-25: the people first, with one large "Invite someone" button that opens the email box. Not chosen: the email box kept on top of the list.

The owner then asked for it to be clearer. Proposed, not yet answered:

- Title "Who helps you?", then the count of helpers and of people waiting to join.
- One line per person: what they can change, and whether they see orders and money.
- "Waiting to join" apart from "Did not join in time". An ended invite offers "Send a new invite" (the existing invite request; the Worker refuses Resend once it has ended).
- Revoked and accepted invites under one closed line. The result of Send again and Cancel invite shows on its own row.
- A removed membership (`active` = 0) stays listed and says so.

## One person's page

Proposed, not yet answered: switches in plain words, "Save", and "Stop all access" (saves an empty set; the existing request). Every permission of today stays reachable under "More".

## Who gets orders (read in code, 2026-12-25)

- Order history, Sales, money, Stop orders and Pager devices need `page:edit` on the page. A helper without it gets none of them.
- A helper with `page:edit` reads the same server copy as the owner. Nothing is stored again per person. Their phone keeps its own copy only if it is connected to ring.
- Below tier 4 only one phone rings (`phonesForTier`), so a helper adds no ring. On tier 4 each connected phone adds one push for each order it rings for.
- A connected phone is not tied to a person (`pager_push_subscriptions`). Taking access away does not stop it ringing; someone must remove it on Pager devices.
- A permission for orders apart from page editing needs a database migration (the CHECK list on `owner_page_grants`) and a server change.
