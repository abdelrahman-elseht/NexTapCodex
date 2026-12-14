# Profile UI source

Purpose: Owns the prototype-based public profile renderer, shared profile view-model contracts, and demo fixtures for previews and publication.

Boundary: Public markup and rendering behavior live in `site/`; reusable profile types and HTML boundary helpers live in `profile-view-model.ts`; public static assets belong under `workers/phase1-foundation/public/profile-assets/site`. Public/domain dispatch is composed in `src/routes/domain.ts`; the top-level `src/index.ts` also handles preview and admin routes.

Important files: `site/render-site-page.ts`, `profile-view-model.ts`, `profile-sections.ts` (draft section validation), `demo-fixtures.ts`, `demo-order-deals.ts` (the demo café's 15 sample checkout offers, also seeded into the public demo), and static interaction contracts under `public/profile-assets/site/`; `profile-cart-routing.js` is shared with the site cart.

Resolved presentation presets and palettes flow through the view model; the prototype site consumes them alongside catalog and cart data. Wi-Fi QR codes are drawn in the customer's browser from the saved network details (`site/windows.js`).

Navigation: Parent [source index](../INDEX.md); repository map [FOLDERS_INDEX.md](../../../../FOLDERS_INDEX.md).
