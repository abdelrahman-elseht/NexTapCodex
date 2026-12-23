# Catalog screen

Owns the owner catalog editor UI and pure draft transformations. The route entry remains `../catalog.tsx`; `index.tsx` coordinates catalog API requests and state, while the focused components render product, category, and suggested-field controls. `catalog-model.ts` contains API-safe payload mapping, reorder/duplicate behavior, and inline validation.

The editor uses the owner catalog endpoints and revision contract from `workers/phase1-foundation/src/routes/owner-catalog.ts`. "Sold out today" is the shared live switch (`../live-editor/editors/sold-out-switch.tsx`, saved at once, not part of the draft); the old Availability list (`statusLabels`) is gone from the UI and its saved labels are ignored. Definitions are managed through the existing custom-field endpoint.

- `product-advanced.tsx`: edits product option groups, choice pricing and availability, facts, and combo includes. Tags use the shared `ProductTagsPicker` from `../live-editor/editors/product-tags-picker.tsx`.

- `save-changes.tsx`: each product's Save changes button, which changes in place (idle, saving at least 400 ms, saved, failed with the reason) in one size, over a line that keeps its space; `useProductSaves` holds the state per product. A product save says nothing in the page notice (other actions still do). A save always sends the whole draft, so it also clears other products' "failed", and a publish removes "Only you see it until you publish".
- Lesson markers (`data-help`): `catalog.list`, `catalog.empty`, `catalog.product` (with `data-help-item`), `catalog.product.open`, `.price`, `.save`, and `catalog.publish`. `data-help-state`: save `idle | saving | saved | failed`; publish `idle | publishing | published | sent | failed`, "published" only when the publish answer says `referenceStatus: "active"`, back to `idle` at the next catalog change. See `docs/specs/HELP_AND_LESSONS_SPEC.md`.
