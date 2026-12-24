# Design Documents

Parent: [repository folder map](../../FOLDERS_INDEX.md). This index defines the boundary for `docs/designs`.

This directory contains approved product and architecture designs that are awaiting or guiding implementation. These documents refine the authoritative product and phase contracts; when a design records an owner-approved change, update the affected source contracts before coding.

## Documents

* [Owner-selected analytics and branch catalog publication](OWNER_SELECTED_ANALYTICS_AND_BRANCH_CATALOG_PUBLICATION.md) — selective static catalog publication (current). Its GA4 tracking sections are history: NexTap's own tap counter replaced GA4 on 2026-12-13 (`workers/phase1-foundation/src/domain/taps.ts`).
* [Onboarding: the first screens](onboarding-first-screens/INDEX.md) — the split of the wizard's page step into name, hours and style (chosen 2026-12-23, built).
* [Help, lessons and page tours](help-and-lessons/INDEX.md) — the owner's chosen pictures (2026-12-23) for the Help center, guided lessons, page tours and the Save button in Products.

This folder excludes implementation source, dated research evidence, and generated design exports; those remain in their documented sibling folders.
