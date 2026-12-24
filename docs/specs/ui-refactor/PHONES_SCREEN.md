# Connected phones page (the owner's "Pager devices")

Purpose: The shape the owner chose for the page where staff phones are connected and order settings live (O-36, O-40).

Boundary: A design choice, not built. Tasks: section 2 of [TASKS.md](TASKS.md). What the page holds today: [waiter and pager](inventory/waiter-and-pager.md) and `apps/owner/screens/pager-devices.tsx`; nothing there may be lost.

## Chosen on 2026-12-24: two tabs

Two other shapes were shown and not chosen: one page with phones first, and a table grid first.

- **Phones · count** tab (opens first): one line per phone with its name and its tables. Under the list, "Send a test ring" as text. One large button at the bottom, "Connect this phone".
- **Order settings** tab: one quiet line per setting with its value: Stop orders, Counter mode, Tables, Ready time, Late after, Order limits.
- A pressed phone opens on its own: back link, name, the tables it rings for (chosen numbers dark), one "Save", "Remove phone" as red text.
- No cards inside the page. The tab shown is dark with white text.

## Proposed, not yet answered

- The page name "Staff phones" in place of "Pager devices" (Arabic «هواتف الفريق»).
- A settings line opens in place, one at a time.
- With no phone yet: "No phone is connected", one sentence on why to connect one, and the same large button.
- Once this phone is connected, the large button gives way to a quiet "Connect again".

## Not drawn, must still have a place

This phone's other connect states (iPhone needs the home screen, blocked, not supported) with their reason next to the button (O-39); plan locks and the "keep within your plan" notice; the counter mode sound and ring choices; the note on shared tables (O-40); the date a phone was added; the question before removing; the stop orders steps; what each Save answers.
