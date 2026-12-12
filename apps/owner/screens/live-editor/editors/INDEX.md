# Live editor section editors

Parent: [live editor](../INDEX.md). This folder owns the dialog bodies for each profile section and card: fields, toggles, pickers, and chips. It excludes saving, dialog motion, and the validation rules (`../validation.ts`).

- `section-editor.tsx`: maps a bridge section id to its editor and dialog title.
- `types.ts`: props every editor receives (`model` working copy, `index`, `onChange`).
- `editor-footer.tsx`: Cancel, Done (gated by validation), and delete with an inline confirm.
- `list-overview.tsx`: list of cards for a list section tapped outside a card; arrow reordering and add.
- `controls.tsx`: switch, segmented, chips, star picker, labelled field, auto-growing textarea.
- `photo-picker.tsx`: private media library and upload via `apps/owner/api.ts` and `apps/owner/media-upload.ts`; `imageUrl` builds preview and bundled asset URLs. The library shows only photos made for the slot; a product photo gets a second crop for the item window before upload.
- `photo-crop-screen.tsx`: owner photo crop interaction and normalized rectangle math for slot aspect ratios; optional `title`, `hint` and `initialCenter` for the item-window crop.
- Profile editors per group: `card-item-editor.tsx` (services, top picks), `review-editor.tsx`, `faq-editor.tsx`, `social-editor.tsx`, `branch-editor.tsx`, `gallery-editor.tsx`, `hero-editor.tsx` (rating via `RatingPicker` in `controls.tsx`), `about-editor.tsx`, `contact-editor.tsx` (phone, WhatsApp, directions), `hours-editor.tsx`, `payments-editor.tsx`, `update-editor.tsx`, `order-charges-editor.tsx` (on-site, delivery, pickup tabs; live 100 EGP example), `footer-logo-editor.tsx` (footer photo), `list-overview.tsx` (list window: sample notice, Add, arrow reorder).
- `visitor-messages-editor.tsx` and `visitor-messages.ts`: WhatsApp messages (profile `visitorMessages`): the owner's wording of the Book now message and of each part of the cart's order message, in the page's language, each box showing the page default when empty (a blank box is left out of the draft). Live examples: Book now with {business} and {service} filled in, and a delivery order built line for line as `cart-order.js` builds it (tests/unit/owner-visitor-messages.test.ts). Opens from the cart's confirm button in the preview (`editor-bridge.js` tags it).
- Self-saving editors (own APIs, not the profile draft); routed by `external-editor.tsx`:
  - `option-groups-editor.tsx`: the option-group form shared by products and bundle offers (group names, choices typed with Enter, page-language text) and the option model helpers `optionDraftsFrom` / `optionsFrom`.
- `catalog-products-editor.tsx`: product photo, name, price, categories, tags, options, offer with its start and end, visibility, Sold out today (`sold-out-switch.tsx`, also used by the Catalog screen), delete. Saves PUT `/catalog` (`catalog-api.ts`) and offers (`offers-api.ts`).
  - `catalog-import.ts` and `catalog-import-editor.tsx`: browser CSV preview/validation, batched catalog draft import, template download, bulk photos matched by name with a manual product pick (search, re-assign), and a partial-save report (stops at the first failed batch; unsaved rows stay listed).
  - `xlsx-zip.ts`, `xlsx-reader.ts`, `xlsx-writer.ts`: dependency-free .xlsx support. The reader takes the first sheet (shared and inline strings, rich text, cached formula values, deflate or stored entries) and refuses .xls, password-protected, and over-5 MB files; the writer makes the .xlsx template.
  - `product-tags.ts`: the suggested tag list (EN and AR, the only copy of it in the owner app), tap-to-toggle in tap order, custom tag checks, and the stored `details.tags` shape (`{en, ar}`, max 6, 40 characters each; the worker's `validateDetails` checks the same limits). Excludes rendering.
  - `product-tags-picker.tsx`: suggestion chips, selected tags in tap order (tap to remove), and add-your-own EN and optional AR fields.
  - `catalog-categories-editor.tsx`: rename, reorder, add. Saves PUT `/catalog`.
  - `offers-editor.tsx`: create and edit fixed-price bundles (title, description, products, price, item-window tags, Ready in minutes, option groups), list and end offers. Bundle cards use the first selected product's photo; per-product discounts stay in the product editor. Uses `offers-api.ts` (GET `/schedules`, PUT `/schedules/:id`, POST publish or cancel).
  - `wifi-form-editor.tsx`: network name and password (or open network) (PUT `/wifi-network`, with the QR image rendered only when the network changes), plus the visitor form (PUT `/wifi-form`).
  - `wifi-qr-svg.ts`: generates the Wi-Fi QR once in the owner's browser as an SVG string from the same payload the customer page builds, drawn by the shared `apps/shared/qr/branded-qr.ts` in its default look (byte-identical to before the move; tests/unit/branded-qr.test.ts). Excludes saving; on failure the network saves without a code. The N logo artwork moved to `apps/shared/qr/n-logo.ts`.
  - `order-modes-editor.tsx`: order type toggles limited to the preset (PUT `/order-modes`).
- `contact-editor.tsx`: phone, WhatsApp (own number or same as phone), and for contact buttons the directions link. Egypt numbers (`isEgyptianMobile` in `../validation.ts`).
- Shared: `offer-fields.tsx` (None, % off, new price, badge, optional start and end; form-to-draft conversion), `catalog-api.ts`, `offers-api.ts`, `external-editor.tsx`, `editor-footer.tsx`.
- `catalog-translation.ts`: browser-local EN/AR menu glossary and feature-detected on-device translation suggestions for catalog names.
