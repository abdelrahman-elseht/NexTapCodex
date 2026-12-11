# Catalog screen

Owns the owner catalog editor UI and pure draft transformations. The route entry remains `../catalog.tsx`; `index.tsx` coordinates catalog API requests and state, while the focused components render product, category, and suggested-field controls. `catalog-model.ts` contains API-safe payload mapping, reorder/duplicate behavior, and inline validation.

The editor uses the owner catalog endpoints and revision contract from `workers/phase1-foundation/src/routes/owner-catalog.ts`. Availability is represented by bilingual `statusLabels`; definitions are managed through the existing custom-field endpoint.

- `product-advanced.tsx`: edits product option groups, choice pricing and availability, facts, and combo includes. Tags use the shared `ProductTagsPicker` from `../live-editor/editors/product-tags-picker.tsx`.
