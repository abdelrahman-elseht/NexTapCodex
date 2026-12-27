# Move or hide parts on the real page

Parent: [live editor](../INDEX.md). This folder owns the owner app's side of the Pages view `?view=edit`: the page as guests see it, where a press moves, hides or changes a part (design in `docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md`, "Ordering, About, Wi-Fi and parts"). It excludes what is drawn inside the page (`workers/phase1-foundation/public/profile-assets/editor/`), the preview frame and the part windows.

- `use-arrange.ts`: a press on the bar or a strip, saved at once, with Undo; tells the preview the new order, and when it has to load again.
- `arrange-model.ts`: the order after a move past a neighbour, and arrangement versus content changes.
- `arrange-bar.tsx`: the line with Done above the page, and the Undo line.
