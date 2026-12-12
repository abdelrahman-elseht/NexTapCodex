# NexTap Codebook

This is the product and domain reference for NexTap Core. It defines terminology, entity relationships, URL meanings, and invariants; it is not a mirror of the implementation. For product and runtime decisions see the [rebuild plan](docs/REBUILD_EXECUTION_PLAN.md), for persistence and integrity see the [data model](docs/DATA_MODEL.md), and for requirements and acceptance see the [Landing Delivery PRD](docs/specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md).

## Product Boundaries

| Term | Meaning |
| --- | --- |
| **NexTap Core** | The product for managing businesses, public pages, publications, owner access, and NFC/QR cards. The target runtime uses Cloudflare Workers, D1, R2, KV where specified, and Pages/CDN static publication. |
| **Menu** | A separate menu and ordering product. Core owns only whether a page exposes a Menu link and the link contract; it does not own Menu data, authentication, orders, or runtime behavior. |
| **NexTap staff** | Internal authorized administrators who manage Core records, page assignments, and card inventory. Staff identity and capabilities remain separate from business-owner access. |

## Identity and Public Content

| Term | Meaning and relationship |
| --- | --- |
| **Business** | An organization with a stable internal business ID. Its identity does not change when its name, page content, or public slug changes. A business may have a main page and branch pages. |
| **Business ID** | The stable opaque identifier used to refer to a business across administration and migration. It is not a public route. |
| **Order charges** | The owner's tax, on-site service (a percent of the subtotal or a flat amount, never both) and delivery fee per order type on a page's cart. Service, percent or flat, is taxed with the subtotal and the delivery fee is not; the arithmetic is in the Worker domain and mirrored in the public cart script. |
| **Page** | A public-facing profile owned by one business. A page has a page ID, type/template, lifecycle state, current editable draft, canonical slug, and optional active publication. A business can own multiple related pages. |
| **Profile template** | A NexTap-managed registered layout preset assigned to a page. The local registry currently supports only `profile-default`; additional templates require an approved registry and rendering contract. Template assignment is not an owner capability. Per the 2026-12-06 decision, visual variation comes from palette tokens and business-type presets on the same design, not additional templates. |
| **Business brand settings** | Presentation settings shared by a business's pages in one-to-one D1 `business_brand_settings`. They reference a staff-managed palette and nullable shared logo/cover media; `revision` fences concurrent edits. |
| **Plan tier** | Staff-assigned business entitlement level T1–T4. Owners can read tier and image usage but cannot select a tier. A staff change requires the current business revision and a reason, increments that revision, and is audited atomically. An unconfigured or unknown stored tier reads as no tier (`null`) until staff assign one; downgrades preserve existing data and constrain future writes. |
| **Profile palette** | A staff-managed pair of primary and secondary `#RRGGBB` colors in `profile_palettes`, assigned through business brand settings. The renderer emits the primary and secondary colors as profile CSS `--wine` and `--gold`; `default` is the fallback. Owners on T3/T4 may select an active curated palette but never create one; archive preserves current assignments. |
| **Business-type preset** | A versioned code-defined page presentation for `general`, `restaurant`, `clothing`, `pharmacy`, or `salon`. It supplies bilingual catalog vocabulary, section availability, allowed fulfilment modes, and suggested custom fields; suggestions never replace business-defined fields. Only `restaurant` is fully exercised; the others are defined and pending completion. |
| **Branch page** | A page for a branch/location that belongs to the same business identity and may refer to a parent/main page. It has its own page identity, public slug, and durable IANA timezone, defaulting to `Africa/Cairo`. Existing schedule snapshots remain unchanged when this default changes. |
| **Slug** | A normalized human-readable route address such as `/b/{slug}`. A slug is globally reserved routing state, not a business or page identity. |
| **Canonical slug** | The current primary slug for a page. It resolves to that page while the page is eligible for public display. |
| **Slug alias** | A historical slug that resolves to the same page after rename. It is not a second page and must never be assigned to another page. The owner-approved Phase 1 target decision keeps historical aliases indefinitely. |
| **Draft** | Mutable editable page content. It can include ordered/enabled sections and media references. Draft content is private to authorized staff and must not be served as public content. |
| **Photo rendition** | The one browser-encoded file stored for a photo slot, at the slot's exact pixel size and under its byte cap (`media-slots.ts`). The draft references this media asset. |
| **Companion file** | A second file cut from the same upload as a slot photo and linked to it in `media_asset_renditions` by role: `item-window` (a product photo's wide file for the item window, from the owner's second crop) or `logo-view` (a logo's larger file for the tap-to-enlarge window). Never uploaded or referenced on its own. |
| **Publication** | A complete visitor-visible version produced from a page's draft by a publish action. A publication is immutable and versioned; later edits create another publication. The active page pointer selects which publication is public. |
| **Publication candidate** | A private immutable snapshot prepared by an authorized publisher and bound to the current business/page revisions. It is not visitor-visible; the local publisher verifies its artifacts and media before activating a publication. |
| **Publication snapshot** | The self-contained public projection of a publication: the approved profile fields, enabled sections in saved order, contact projection, language/direction, media references, and `has_menu` value. It must not require a Menu request to render. |
| **Offline saved copy** | A published profile response cached on the visitor's device by the public service worker after a network-first fetch. It is served only for allowlisted public profile paths when the network fails or exceeds 3 seconds, expires after 7 days, is purged when the profile returns 404/410, and is kept for at most 3 profiles. Visitors may see content up to 7 days old while offline; it is never authoritative publication state. With the page it saves the Wi-Fi QR file and its drawing script, and 8 seconds after the page opens (never when the browser asks to save data) up to 200 menu and item-window photos named in the page's data, two at a time, skipping files already saved. |
| **Page state** | Administrative lifecycle state such as active, disabled, or archived. Draft state and publication state are distinct; an existing snapshot does not make an ineligible page public. |
| **Archived business** | A business with effective status `archived`. Staff-only, reversible archive (no hard deletes) requiring a reason, the business revision fence, and an atomic audit event; it suspends owner workspace discovery and hides all its pages while retaining records and publications. Restoration returns pages to their exact pre-business-archive availability. |
| **Archived page** | A staff-only, reversible page lifecycle state (no hard deletes) recorded separately from publication and availability; it requires a reason, the page revision fence, and an atomic audit event. It hides the page from public and static export while preserving its canonical slug, aliases, and publication history. A main page can be archived only through an archived business; restore returns its prior availability. |

## Cards and URL Contracts

| Term | Meaning and relationship |
| --- | --- |
| **Card** | A physical NFC/QR item represented in Core inventory. It has a stable token and may have a serial, batch, lifecycle state, and assignment history. |
| **Card token** | The stable identifier in a token-based `/c/{token}` URL. It identifies the card, not its current business/page destination. Assignment and activation state determine the eligible destination. |
| **Card assignment** | The historical and current association between a card and an eligible page. Reassignment changes the card's current destination without changing its token URL. Assignment history remains part of manufacturing/audit parity. |
| **Card replacement** | An atomic, revision-fenced staff inventory action that disables an assigned active card with history reason `replaced` and assigns an inactive, unassigned replacement card from the same business to the same page, which becomes active. Cards are disabled or replaced, never deleted. |
| **Token card URL** | `/c/{token}`. Resolution uses current card state and current eligible assignment. Invalid, unassigned, disabled, inactive, replaced, and otherwise unavailable states keep their distinct branded behavior where the current product contract requires it. |
| **Direct-profile URL** | `/b/{slug}` embedded directly in a QR/NFC item. It has no card-token indirection. After a rename, its historical slug must continue resolving to the same page indefinitely under the owner-approved Phase 1 decision; it is never reassigned. |
| **Contact VCF URL** | A downloadable contact representation associated with a supported profile/card entry point. Preserve the established `/b/{slug}/contact.vcf` and `/c/{token}/contact.vcf` contracts and their privacy behavior through migration. |

## Menu Contract

The approved target contract defines `has_menu` as a Core-controlled boolean stored on the page and copied into the public publication snapshot. When false, the target profile has no Menu action. When true, the owner-approved Core profile link is `/b/{slug}/menu`. The active migration PRD records this destination. The field exists in the Phase 1 D1 schema, but the current Supabase-backed profile does not yet implement this publication behavior. Phase 1 records the decision and schema field only. It does not implement the Menu page, Menu product, static publication, or Core-to-Menu runtime calls. Menu remains separately deployed and owns its own content and ordering behavior.

## Owner Service and Catalog

The approved Phase 4.5 target adds owner service as a separate identity and authorization boundary. An **owner identity** is a verified external issuer/subject mapping. A **business membership** connects that identity to a business as an owner or invited staff member. Owner membership covers the business's current and future pages. A **page grant** gives staff explicit capabilities on one business page; staff do not inherit access to future pages. Owner identity and membership do not replace NexTap staff admission.

Profile layout templates and business-type preset definitions remain code-owned. Staff manages palette records and page preset assignments. Business owners can select an active palette when their tier permits; delegated staff cannot change business palette selection.

A **module assignment** is NexTap-owned permission to expose a stable feature module on a page. It is separate from a person's capability grant. The page's assignment revision and business's grant revision fence edits and publication activation against stale authorization. `has_menu` remains independent. Catalog visibility uses the assigned `catalog` module and is never inferred from `has_menu`.

An **owner draft** is private, page-scoped mutable editor state. It has its own revision and does not change public content until explicit publication. A **schedule generation** is one version of a scheduled transition definition. Due work is tied to the generation so retries cannot activate superseded or expired state. A **catalog product** has bilingual titles, optional bilingual descriptions, independent product visibility and price visibility, with EGP represented in integer minor units. The cart remains device-local and is not a Core order.

An **add-on** or **combo pick** is a catalog option value whose `productId` points at another product in the same catalog; the page shows that product's name, photo and price inside the option group. A **branch tap target** is where a branch card goes when tapped: its Google Maps link or another `https://` link the owner chose. **Visitor messages** are the owner's own wording for the order and booking messages the page sends; unset parts use the page-language defaults. An **on-site order** is a cart sent to the business's pager devices with the table number, the guest's name and the items; it is never stored. An **operating page** is the page where in-store features such as the pager run: each branch page, or the main page when the business has no live branches. The **table count** is how many tables an operating page has; guests can send on-site orders only for tables 1 to that number, and no count means any table number. A **waiter section** is the set of tables one connected pager phone answers (stored as ranges like `1-5,8`); a phone with no section answers every table. An order rings the phones whose section has its table plus the phones with every table; when none of those can be reached, or no phone has that table, every phone rings. A **loyalty card** is a guest's stamp count at one business, found by their phone number (stored only as a keyed hash and the last 3 digits) with an optional first name; every set number of **stamps** gives a **free item**. **Cashier mode** is an owner-app phone locked to orders, the pager and stamping: a staff **cashier** signs in with a PIN, and only a **manager** PIN takes the phone out of cashier mode.

Offer schedules may carry a presentation badge kind (discount, family, limited, new, combo, hot, bestseller, or sticker), an owner-entered original price (shown struck through only when entered), sticker text in English and Arabic (defaults per text kind when omitted), an optional card image asset ID (falls back to the first product's photo), and an optional custom sticker image asset ID for the sticker kind. The public renderer computes the percentage and savings from the original and offer prices; these fields remain in the existing schedule and catalog JSON records. A bundle offer may also show its own tags (for example Combo), a Ready in fact, and option groups (for example a drink and a pastry choice) in its item window; the owner picks tags, enters the minutes and builds the groups in the offer editor.

An **owner publication intent** binds an existing immutable publication candidate to the draft, grant, module-assignment, and optional catalog revisions that authorized its creation. It does not create a second public pointer. The existing page publication pointer changes only after artifact verification and the established conditional activation operation succeeds. An **operation ID** is a stable opaque identifier reused across retries; a request ID identifies one attempt.

## Relationships and Lifecycle

1. A business owns one or more pages; a page can represent a main location or a branch.
2. A page owns mutable draft state and may point to one active immutable publication.
3. A publication candidate snapshots saved draft state but does not change the active page pointer. The local publication workflow verifies artifacts and media before activating a visitor-visible publication; hosted delivery remains a separate acceptance gate.
4. Public rendering uses a publication projection, never unsaved draft data or a private candidate.
5. A canonical slug identifies the current route. Renaming reserves the old slug as an alias to the same page; canonical and alias slugs share one uniqueness namespace.
6. A card has a stable token and a changeable assignment. A token route resolves current eligible assignment; a direct-profile route remains tied to its printed slug.
7. The checked-in local implementation stores mutable Core records in D1, media/publication artifacts in R2, and uses KV only as a non-authoritative bounded lookup cache. This describes local code and schema, not hosted deployment state.

## Current and Target Authority

| Question | Current behavior evidence | Cloudflare target authority |
| --- | --- | --- |
| Historical Supabase fields, constraints, RLS, and RPC behavior | `supabase/migrations/` and `supabase/tests/` | Compatibility evidence only; local schema authority is the checked-in D1 migration chain and worker domain services. |
| Route rendering and administration | `workers/phase1-foundation/src/index.ts`, `workers/phase1-foundation/src/routes/`, `workers/phase1-foundation/src/security/`, and `workers/phase1-foundation/src/profile-ui/`; mapped tests in `tests/` | The PRD plus the current phase's execution/closeout record. |
| Historical aliases and Menu link | Existing source/tests show legacy behavior; see the Phase 1 parity inventory | Owner-approved `/b/{slug}/menu` and indefinite non-reassignable aliases in [Phase 1 execution spec](docs/specs/NEXTAP_PHASE_1_EXECUTION_SPEC.md). |
| Whether a migration phase passed | Never infer from this vocabulary reference | Phase evidence and the relevant exit review linked from [docs index](docs/README.md). |

Use **page** for the editable/profile entity and **publication** for the immutable visitor-visible version. Use **business ID** for identity and **slug** for routing. Do not use “card URL” without specifying token-based `/c/{token}` or direct-profile `/b/{slug}`.
**Catalog import** is the owner browser flow for previewing and validating CSV menu rows, saving valid products in batches to the existing catalog draft API (stopping at the first failed batch and reporting unsaved rows), and matching bulk photo filenames to English or Arabic product names. Reads .csv and .xlsx (first sheet, no dependency via xlsx-reader.ts); .xls and password-protected files are refused with a plain-words message. Templates download as .csv and .xlsx.
