# Staff feature modules

Parent: [Staff application](../INDEX.md). This folder owns staff routes, API adapters, and screen-level UI for business operations.

It consumes the shared application runtime and existing Worker contracts. It does not define authorization, invent unsupported operations, or own shared components. Missing backend operations are represented as unavailable capability states.

- `staff-api.ts` maps supported staff endpoints to typed requests.
- `palette-creator.tsx` is the palette create/edit form: a brand colour (and an optional own accent) becomes the readable colours guests will see, with a small guest-page preview and every contrast pair by page; Save sends only colours that pass. `presentation.tsx` lists palettes and marks a stored one that guests see fixed.
- `screens/` owns route-specific staff screens and shared screen controls.
- `screens.tsx` re-exports the established screen test/import surface.
- `analytics-export.ts` formats locally recorded daily profile-action aggregates as CSV, shows UTC days as readable dates and fills in the default last-7-days range; it does not export provider-backed page views.
- `staff-navigation.ts` builds the sidebar links; business links stay hidden until a business is picked.
- `staff-screens.ts` holds each operations screen's own title and subtitle in English and Arabic (no shared stand-in subtitle; an unknown screen reads as business settings in the staff member's language).
- `staff-wording.ts` turns codes the service returns (audit actions, plan tiers, statuses, page kinds, card states, the Profile factory page facts) into plain English and Arabic. Display only; ids stay in hover titles.
- `plan-tier.tsx` is the plan tier card: staff choose tier 1 to 4 with a reason; after saving it says how many live pages were republished for the new tier (`planSavedText`) and how many kept their old version.
