# NexTap Codebook

This document fixes the product vocabulary used in code, data contracts, and migration discussions. It does not define storage layout or implementation; see the [architecture map](docs/ARCHITECTURE.md) for current source placement and the [migration PRD](docs/specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md) for target requirements.

| Term | Meaning |
| --- | --- |
| **NexTap Core** | The internal NexTap product that manages business profiles, pages, publications, and cards. |
| **Menu** | The separate menu and ordering product. It owns its menu and order experience; Core exposes a link when staff enable `has_menu`. |
| **Business** | An organization managed by NexTap Core. Its stable business identifier is distinct from its public URL. |
| **Page** | A public-facing profile belonging to a business. A business can have a main page and branch pages. |
| **Slug** | The human-readable route segment used to open a page, such as `/b/{slug}`. A slug is a public address, not a business identity. |
| **Slug alias** | A previous slug kept as a route to the same page after a rename. An alias is never reassigned to a different business. |
| **Draft** | The current editable page state. Visitors must not see it until it is published. |
| **Publication** | A complete, visitor-visible version of a page created by a publish action. A publication is immutable; later edits create another version. |
| **Card token** | The stable identifier in a token-based `/c/{token}` QR or NFC destination. Assignment and activation determine its current destination and availability. Not every QR code uses a card token. |
| **Direct-profile QR** | A QR code containing a `/b/{slug}` URL directly. It has no card token mapping; preserving its destination requires keeping that slug or redirecting it through a permanent slug alias. |
| **`has_menu`** | A Core-controlled publication field indicating that the profile should link to the separate Menu product. It does not mean the profile queries or verifies Menu at visit time. |

Use **page** for the editable/public profile entity and **publication** for the visitor-visible version. Use **business ID** for identity and **slug** for routing.
