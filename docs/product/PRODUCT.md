# NexTap product contract

## Platform

web

## Users

- NexTap staff create businesses and pages, manage cards and manufacturing, review changes, and retain recovery control.
- Invited business owners and staff update only the businesses/pages and capabilities granted to them.
- Business customers open a profile from an NFC tap or QR scan on a mobile device. They need contact, location, hours, services, reviews, payment instructions, and optional catalog/cart flows with minimal delay.

## Product purpose

NexTap gives a business one persistent profile destination reached by its QR and NFC cards. Authorized staff and owners can update and publish profile information without replacing a printed card.

## Product behavior

- Businesses own stable identities. They can have a main page and branch pages. Pages have stable IDs, drafts, public slugs, and immutable publications.
- Old direct-profile slugs remain reserved and keep resolving to the same page. Card tokens remain stable while their active assignment can change.
- Public profiles expose the business's configured contact, hours, location, social links, payment details, services/products, reviews, FAQs, gallery, and branch data. Menu & Ordering remains a separate product. The Core profile may link to `/b/{slug}/menu` without calling Menu at runtime.
- Catalog/cart prepares the customer's order on the page (scope decided 2026-12-11 from the live demo). The customer picks one of the order types the business offers (delivery, pickup with a pickup time, or on-site at a table), enters their details, and gets a receipt. Delivery and pickup orders reach the business by WhatsApp; an on-site order rings the business's pager devices with the table number, the guest's name and the items. NexTap does not store orders or take payment, and the business confirms final pricing and availability.
- Arabic RTL and English LTR are supported.
- Access is separate for staff and invited owners. Application authorization, active grants, revisions, and audit behavior remain required even when Cloudflare Access authenticates a user.

## Brand and design reference

Use the supplied NexTap Figma file as the exact visual source. Inspect it at the start and reproduce its business profile design locally in Phase 1 so the owner can review the real rendering. Those screens are demos. The staff dashboard is the factory for creating dynamic business profiles that follow the designs using each business's saved content. Build the complete dashboard and owner interface after local service contracts pass in Phase 2. Do not make demo sample data the default for real profiles.

## Technical constraints

- Cloudflare is the target platform. Workers own request-time APIs and business rules. D1 is the mutable Core store. R2 owns media and immutable publication objects. Pages/CDN serves the verified published profile HTML and media.
- A warm public profile read must bypass Worker, D1, KV, Supabase, and application-origin execution.
- Published profile HTML is generated from a publication snapshot at publish time. Core content and primary contact actions work without JavaScript. Optional interactions may use small deferred scripts.
- Public profile output must remain within the approved PRD performance budgets on Slow 3G, 4× CPU, and low-end mobile devices.
- Local development runs the target Worker and assets with Wrangler against local D1/R2/KV bindings. Staging and production use the same Worker entry points and build, with environment-specific bindings, resource IDs, and credentials.

## Evidence and constraints

The migration PRD, user/admin stories, data model, Cloudflare runbooks, and dated staging records in this worktree are the requirements and evidence set. Legacy application source and historical handovers were intentionally removed from this worktree. Do not fabricate product data, customer testimonials, performance results, acceptance evidence, or resource state.
