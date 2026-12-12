# Worker routes

Purpose: Defines HTTP route composition for shared domain, owner, and staff workflows.

Boundary: Routes translate HTTP requests and responses and apply route-specific authorization checks using shared helpers from `src/security`. Domain rules remain in `src/domain`; route handlers may also enforce scoped grants and capabilities.

Important files: `domain.ts`, `pager.ts` (public guest submission for operating pages: each branch, or the main page with no branches; VAPID credentials are Worker secrets and never logged), `owner.ts`, `owner-catalog.ts`, `owner-collaborators.ts`, `owner-route-helpers.ts`, `owner-schedules.ts`, `owner-pager.ts`, `owner-loyalty.ts` (the owner's loyalty settings, cashiers, phones in cashier mode, daily view, removing a guest), `owner-counter.ts` (cashier mode: the gate that keeps a locked phone to discovery and its cashier routes, and the cashier routes), `staff-admin.ts` (business details and lifecycle), `staff-presentation.ts`, `staff-invitations.ts`, `staff-tracking.ts`, `csv.ts`, `owner-discovery-fences.ts` (revision headers on owner discovery responses, so the owner app's fences start from real values), and `owner-profile-settings.ts` (owner order types and Wi-Fi network on the profile-view draft; mounted from `domain.ts`). Staff page lifecycle and card replacement routes are in `domain.ts`; staff palettes and page-preset assignment are in `staff-presentation.ts`; owner palette selection and preset reads are in `owner.ts`.

Navigation: Parent [source index](../INDEX.md); related [security index](../security/INDEX.md); repository map [FOLDERS_INDEX.md](../../../../FOLDERS_INDEX.md).
