# Handoff, 2026-12-25: UI/UX refactor

Purpose: everything a new agent needs to continue the UI/UX refactor on `claude/uiux-refactoring` from this repository alone.

Boundary: documents, drawings, test reports and copies of helper scripts. Nothing here is built, served or tested by the product. Names, numbers and addresses are made up.

- [PROMPT.md](PROMPT.md): paste it into a new session. State, open work in order, limits, how to run.
- [PICTURES.md](PICTURES.md): every drawing and whether it is approved, built or still open. Unbuilt first.
- `reports/`: the handover and test notes of 2026-12-25. Read the one for your page. Some findings in them were fixed later: PROMPT.md section 7 is the current list.
  - [account and sign-out](reports/account-build.md), [cashier, build](reports/cashier-build.md), [cashier, test](reports/cashier-test.md), [move and hide, Wi-Fi](reports/move-hide-build.md), [offers at checkout, build](reports/checkout-offers-build.md), [offers at checkout, test](reports/checkout-offers-test.md), [offer choices](reports/offer-options-test.md), [lists and phone Back](reports/lists-test.md), [page style and words](reports/page-style-test.md), [staff app, state](reports/staff-app-build.md), [staff app, test](reports/staff-app-test.md)
- `tools/drawing/`, `tools/testing/`: scripts saved as `.txt` so no check picks them up. Copy them to a scratch folder outside the repository, drop `.txt`, and fix the paths at the top.

Older handoffs ([2026-12-24](../handoff-2026-12-24/INDEX.md), [2026-12-23](../handoff-2026-12-23/INDEX.md)) are history.

Parent: [runbooks](../INDEX.md).
