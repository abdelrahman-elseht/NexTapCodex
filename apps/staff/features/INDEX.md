# Staff feature modules

Parent: [Staff application](../INDEX.md). This folder owns staff routes, API adapters, and screen-level UI for business operations.

It consumes the shared application runtime and existing Worker contracts. It does not define authorization, invent unsupported operations, or own shared components. Missing backend operations are represented as unavailable capability states.

- `staff-api.ts` maps supported staff endpoints to typed requests.
- `screens/` owns route-specific staff screens and shared screen controls.
- `screens.tsx` re-exports the established screen test/import surface.
- `analytics-export.ts` formats locally recorded daily profile-action aggregates as CSV; it does not export provider-backed page views.
