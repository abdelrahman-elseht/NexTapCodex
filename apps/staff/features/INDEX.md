# Staff feature modules

Parent: [Staff application](../INDEX.md). This folder owns staff routes, API adapters, and screen-level UI for business operations.

It consumes the shared application runtime and existing Worker contracts. It does not define authorization, invent unsupported operations, or own shared components. Missing backend operations are represented as unavailable capability states.

- `staff-api.ts` maps supported staff endpoints to typed requests.
- `business-directory.tsx` is the list of businesses; `new-business.tsx` is its own screen that creates one (business, main page, owner invitation); only a role that may change plans picks the tier and Pro there, the rest start it on tier 1 without Pro, as the Worker checks.
- `palette-creator.tsx` is the palette create/edit form: a brand colour (and an optional own accent) becomes the readable colours guests will see, with a small guest-page preview and every contrast pair by page; Save sends only colours that pass. `presentation.tsx` lists palettes and marks a stored one that guests see fixed.
- `screens/` owns route-specific staff screens and shared screen controls.
- `screens.tsx` re-exports the established screen test/import surface.
- `analytics-export.ts` names the tap report's buttons and menu items, writes its day-by-day CSV, shows the page's local days as readable dates and fills in the default last-7-days range; page views are not counted here.
- `staff-navigation.ts` builds the sidebar links; business links stay hidden until a business is picked.
- `staff-rights.tsx` reads the signed-in role once (`GET /admin/me`) and owns the line under a button that role may not use; the Worker still checks every write.
- `staff-screens.ts` holds each operations screen's own title and subtitle in English and Arabic (no shared stand-in subtitle; an unknown screen reads as business settings in the staff member's language).
- `staff-error-words.ts` has the plain English and Arabic sentence for every code the service can send, and `failed()`, which turns any error into those words (an unknown code keeps its code and request id for support).
- `staff-wording.ts` turns codes the service returns (audit actions, plan tiers, statuses, page kinds, card states, the Profile factory page facts) into plain English and Arabic. Display only; ids stay in hover titles.
- `plan-tier.tsx` is the plan card: staff choose tier 1 to 3 and switch Pro on or off, with the monthly price in words and a reason, and confirm in a sheet that says what starts and stops (`plan-change.ts`); after saving it says how many live pages were republished for the new tier (`planSavedText`) and how many kept their old version.
