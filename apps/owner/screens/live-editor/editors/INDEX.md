# Live editor section editors

Parent: [live editor](../INDEX.md). This folder owns the dialog bodies for each profile section and card: fields, toggles, pickers, and chips. It excludes saving, dialog motion, and the validation rules (`../validation.ts`).

- `section-editor.tsx`: maps a bridge section id to its editor and dialog title.
- `types.ts`: props every editor receives (`model` working copy, `index`, `onChange`).
- `editor-footer.tsx`: Cancel, Done (gated by validation), and delete with an inline confirm.
- `list-overview.tsx`: list of cards for a list section tapped outside a card; arrow reordering and add.
- `controls.tsx`: switch, segmented, chips, star picker, labelled field, auto-growing textarea.
- `photo-picker.tsx`: private media library and upload via `apps/owner/api.ts` and `apps/owner/media-upload.ts`; `imageUrl` builds preview and bundled asset URLs.
- `photo-crop-screen.tsx`: owner photo crop interaction and normalized rectangle math for slot aspect ratios.
- Profile editors per group: `card-item-editor.tsx` (services, top picks), `review-editor.tsx`, `faq-editor.tsx`, `social-editor.tsx`, `branch-editor.tsx`, `gallery-editor.tsx`, `hero-editor.tsx` (rating via `RatingPicker` in `controls.tsx`), `about-editor.tsx`, `contact-editor.tsx` (phone, WhatsApp, directions), `hours-editor.tsx`, `payments-editor.tsx`, `update-editor.tsx`, `order-charges-editor.tsx` (on-site, delivery, pickup tabs; live 100 EGP example), `footer-logo-editor.tsx` (footer photo), `list-overview.tsx` (list window: sample notice, Add, arrow reorder).
- Self-saving editors (own APIs, not the profile draft); routed by `external-editor.tsx`:
  - `option-groups-editor.tsx`: the option-group form shared by products and bundle offers (group names, choices typed with Enter, page-language text) and the option model helpers `optionDraftsFrom` / `optionsFrom`.
- `catalog-products-editor.tsx`: product photo, name, price, categories, options, offer, visibility, delete. Saves PUT `/catalog` (`catalog-api.ts`) and offers (`offers-api.ts`).
  - `catalog-categories-editor.tsx`: rename, reorder, add. Saves PUT `/catalog`.
  - `offers-editor.tsx`: create and edit fixed-price bundles (title, description, products, price, item-window tags, Ready in minutes, option groups), list and end offers. Bundle cards use the first selected product's photo; per-product discounts stay in the product editor. Uses `offers-api.ts` (GET `/schedules`, PUT `/schedules/:id`, POST publish or cancel).
  - `wifi-form-editor.tsx`: network name and password (or open network) (PUT `/wifi-network`), plus the visitor form (PUT `/wifi-form`). The customer page draws the QR from these saved details; the owner app stores no QR.
  - `order-modes-editor.tsx`: order type toggles limited to the preset (PUT `/order-modes`).
- `contact-editor.tsx`: phone, WhatsApp (own number or same as phone), and for contact buttons the directions link. Egypt numbers (`isEgyptianMobile` in `../validation.ts`).
- Shared: `offer-fields.tsx` (None, % off, new price, badge; form-to-draft conversion), `catalog-api.ts`, `offers-api.ts`, `external-editor.tsx`, `editor-footer.tsx`.
- `catalog-translation.ts`: browser-local EN/AR menu glossary and feature-detected on-device translation suggestions for catalog names.
