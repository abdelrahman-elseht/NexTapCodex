# Analytics tracking UI

Parent: [owner screens index](../INDEX.md). This folder owns the "What to track" option model and its presentation inside the Analytics screen. It excludes report queries, the save transport (the container calls the owner API), and option eligibility, which the Worker decides (`workers/phase1-foundation/src/domain/owner-features.ts`).

- `tracking-model.ts`: response types, selection counts, cap rule, toggle routing (products to `productIds`, other options to `actions`), category grouping, and the save request shape.
- `tracking-group.tsx`: one group card with icon and heading; products get a search box and category subheadings with thumbnails.
- `tracking-option-row.tsx`: full-width 44px switch row.
- `tracking-progress.tsx`: sticky "N of cap selected" counter, progress bar, and the plan-limit sentence.
- Container: `../analytics-tracking.tsx` (load, unsaved selection, revision-fenced save, empty state).
