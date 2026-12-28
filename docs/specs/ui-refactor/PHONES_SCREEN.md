# Connected phones page (the owner's "Pager devices")

Purpose: The shape the owner chose for the page where staff phones are connected and order settings live (O-36, O-40), and how it was built.

Boundary: Built on 2026-12-25, not live. Tasks: section 2 of [TASKS.md](TASKS.md). What the page held before: [waiter and pager](inventory/waiter-and-pager.md). Code: `apps/owner/screens/pager-devices.tsx` and `pager-sections.tsx`.

## Chosen on 2026-12-24: two tabs

Two other shapes were shown and not chosen: one page with phones first, and a table grid first.

- **Phones · count** tab (opens first): one line per phone with its name and its tables. Under the list, "Send a test ring" as text. One large button at the bottom, "Connect this phone".
- **Order settings** tab: one quiet line per setting with its value: Stop orders, Counter mode, Tables, Ready time, Late after, Order limits.
- A pressed phone opens on its own: back link, name, the tables it rings for (chosen numbers dark), one "Save", "Remove phone" as red text.
- No cards inside the page. The tab shown is dark with white text.

- While a just-stopped delivery or pickup can still arrive, the line saying until when also shows under the closed "Stop orders" row (chosen 2026-12-25, `design/team/stop-line-en.png`; not chosen: only inside the open row).

## Where everything went

| Before | Now |
|---|---|
| Connect this device | Phones tab, the one large button "Connect this phone"; quiet "Connect again" once connected |
| Why it cannot connect (iPhone, blocked, unsupported, plan) | Next to that button |
| Connected devices, tables, date added, Remove | One row per phone with its tables; the date, name, tables, Save and Remove open in the phone's own view. Back returns to the list, and so does the browser's Back. With something typed and not saved, leaving that view asks first |
| Send test ring | Phones tab, as text under the list |
| Shared and uncovered tables | Under the list, with which phone rings |
| Keep within your plan | Top of the Phones tab |
| Stop orders, counter mode (sound, choices), number of tables, ready time, late after, order limits | Order settings tab, one line each with its value; one opens at a time, in place, with its own Save. Leaving the page with a number typed and not saved asks first |
| + button: Connect this device, Send test ring, Counter mode | On wider screens, same entries; each opens the right tab. Phones have the bottom bar instead, and the page's own buttons |
| Lessons and page tour | Updated to the two tabs, with new pictures |

A cashier phone is in this list only once its order alerts are on. One line under the list says so and opens the Staff tab of Loyalty, where every cashier phone is listed (2026-12-27, full-test fix).

## Which phone rings

Below tier 4 only one phone rings: the cashier phone's, else the oldest (`phonesForTier` in the Worker). The list names it and marks the others "Not ringing on your plan"; the Worker sends that mark with the list it already returns, so there is no new request. On tier 4 every phone rings, split by tables once one has its own; delivery and pickup ring all.

## Built as proposed, the owner may change it

- A settings line opens in place, one at a time.
- With no phone: "No phone is connected", one sentence on why, and the same large button.
- Removing the last phone says that no phone will ring after it.

## Not decided

- The page name "Staff phones" in place of "Pager devices" (Arabic «هواتف الفريق»). The page keeps today's name. The page, its lessons and its tour read it from `apps/owner/pager-name.ts`; the menu, Home and the + button still write it themselves.
- Seeing which phone rang, or that another phone stopped (O-41).
