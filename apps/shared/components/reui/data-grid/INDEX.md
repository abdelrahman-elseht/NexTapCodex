# ReUI data grid

Parent: [shared ReUI components](../INDEX.md). This folder owns the installed ReUI Data Grid implementation and its table, pagination, scroll, filtering, selection, and virtualization parts.

The root and table contexts live in `data-grid.tsx` and `data-grid-table.tsx`; supporting files export the corresponding controls. Use TanStack React Table v9 `useTable` with `dataGridFeatures` as documented by ReUI.

Five upstream files carry a narrowly scoped `@ts-nocheck` compatibility note because this repository's `exactOptionalPropertyTypes` and strict undefined checks reject upstream optional-prop forwarding and cleanup/index patterns: `data-grid-cell-selection.tsx`, `data-grid-table.tsx`, `data-grid-table-dnd.tsx`, `data-grid-table-dnd-rows.tsx`, and `data-grid-table-virtual.tsx`. Application call sites and the pagination example remain typechecked; do not extend these suppressions to consumer code.
