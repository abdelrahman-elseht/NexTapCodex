# Owner Service

## Owner-service enablement requires out-of-band NexTap-admin provisioning

- **Status:** Implementation deployed to exact `20261127b` staging. Migration `0022` is applied and the Admin Worker is deployed as version `61b52b81-ad85-4064-b88f-44bc7df142b8`. Read-only admin UI verification confirmed both synthetic businesses disabled at revision 0 and the switch hidden from the current identity, which lacks the global capability. The signed-in Access identity was resolved securely through the documented `/cdn-cgi/access/get-identity` endpoint and a read-only D1 `SELECT` matched its `user_uuid` to one active `staff_identities.subject`. The authorized operator CLI inspect was attempted but Wrangler's D1 API returned generic `fetch failed`; a direct read-only `SELECT` retry and a second CLI inspect retry failed the same way. No grant command was executed, no D1 write occurred, and no capability was assigned. ADM-07/08 and ADM-12 remain open pending restored Wrangler connectivity, successful inspect and explicit operator grant, and hosted mutation/effect verification.
- **Symptom:** Business editors previously could change owner-service enablement through the admin Worker route.
- **Verified findings:** The Phase 4.5 specification assigns this switch to NexTap admins in [the owner-confirmed decisions](../specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md#owner-confirmed-decisions) and [the authentication contract](../specs/NEXTAP_PHASE_4_5_OWNER_SERVICE_EXECUTION_SPEC.md#base-cms-and-authentication). PUT now requires active staff identity with global `staff:owner_service:manage`. The forward-only migration 0022 (`infra/cloudflare/d1/migrations/0022_owner_service_admin_capability.sql`) extends the staff capability constraint and rejects business-scoped rows for this capability. Business-scoped `edit` still controls the authenticated status GET. Global `edit` and `delete` are not admin proxies.
- **Provisioning and audit:** The operator CLI (`scripts/cloudflare/phase45-owner-service-admin.mjs`) is restricted to the exact `20261127b` staging config and requires explicit `--subject`, `--operator-subject`, `--reason`, `--remote`, and `--confirm-target 20261127b`. A single D1 command insert fires triggers that apply the grant or revocation and add the audit row atomically. The audit actor is the fixed `deployment-operator-cli`; the supplied operator subject is recorded as `self_asserted`. Wrangler's D1 credential holder is the trust root, and the script does not verify the asserted operator subject against Access. There is no browser grant route. The resolved subject is not recorded here. Accepted schedule transitions continue after this capability is revoked, as required by the schedule contract.
- **Regression guard:** Admin tests (`tests/unit/phase2-admin.test.ts`) deny business editors, business-scoped service-manage grants, and legacy global edit/delete grants, while allowing an explicitly provisioned global capability. Provisioning tests (`tests/unit/phase45-owner-service-admin-provisioning.test.ts`) upgrade an existing database, verify scope constraints, exercise trigger grant/revoke audit, reject inactive staff, and ensure required CLI confirmations are checked before execution.

## Cancelling an unpublished weekly-hours draft returns storage unavailable

- **Status:** Open. Root cause and repair are unconfirmed.
- **Symptom:** On the isolated `20261127b` Beta owner UI, two cancellation attempts for a newly created unpublished weekly-hours draft returned HTTP 503 `{error:storage_unavailable}` with Ray IDs `a61bed702945e280-MRS` and `a61bf127bfb7b870-MRS`.
- **Verified findings:** Read-only D1 showed the schedule remains `draft`, generation 1, revision 0. No cancellation receipt, audit row, or schedule-work row was created, with `rows_written=0` and `changed_db=false`. Wrangler tail could not retrieve details because the stored Cloudflare auth token had expired and refresh failed while the auth server was unavailable. The draft remains in staging. This does not change the passing SCH-02 and SCH-04 interval and overlap evidence.
- **Unconfirmed cause:** The available evidence does not identify which storage operation failed. No exact Worker log entry was retrieved for either Ray ID.
- **Next step:** Restore Wrangler authentication and connectivity, inspect Worker logs for both Ray IDs, then reproduce or repair the cancellation only through the owner UI. Do not retry before that diagnosis.
- **Regression guard:** Add focused failure coverage to `tests/unit/phase4-5-owner-schedule-routes.test.ts` against isolated D1, asserting a failure receipt and no partial state. After repair, verify successful cancellation in the owner UI and confirm public cleanup. The route is implemented in `workers/phase1-foundation/src/owner-service/schedules.ts`. Track hosted cleanup in the [Phase 4.5 staging checklist](../PHASE_4_5_STAGING_E2E_CHECKLIST.md).

## Saving a product with blank optional localized fields fails

- **Symptom:** The owner catalog UI lets the user add a product with both status stickers blank and an optional Arabic description blank, but “Save catalog draft” returns `400 invalid_catalog` and leaves the catalog unsaved.
- **Verified cause:** The editor omitted blank status stickers as an empty object but included the optional blank Arabic description as `description.ar: ""`. The validator rejected empty localized values. The hosted failure returned Ray ID `a61618b61e008e3d-MRS`.
- **Solution:** The editor omits blank status sticker values. The catalog validator accepts an empty string for optional localized values while continuing to validate nonempty values against the existing text limit. Isolated staging owner Worker version `1daa1b1d-042b-4b7e-8a37-d38d3e27239f` includes this validation change.
- **Regression guard:** `tests/e2e/phase45-catalog.e2e.ts` exercises adding a product through the catalog UI with both stickers and the optional Arabic description blank, checks the save feedback and request payload, reloads the catalog, and checks persistence. `tests/unit/phase4-5-owner-catalog-api.test.ts` verifies the owner catalog route saves blank optional localized fields.

## A newer catalog draft can leave its earlier publication holding the Pages lease

- **Status:** Fix implemented locally, isolated staging re-verification pending.
- **Symptom:** Save & Publish in the owner UI returns `publication_in_progress` after a previous publication activates while the owner saves a newer catalog draft. The owner UI keeps showing the earlier published version, and the newer product remains absent from the public catalog.
- **Verified cause:** The earlier publication references catalog revision 9 while D1 has revision 10. Its recovery path originally rejected the candidate as `catalog_revision_stale` before checking whether the candidate already activated. After correcting that order, recovery verifies Pages but D1 cleanup fails because `owner_catalog_publications.publication_id` references retained page publications with `ON DELETE RESTRICT`. Retention attempts to delete versions older than the five-version window without first deleting their dependent catalog-reference rows. D1 retains the failure as `failureStore=d1`, `failureOperation=activation_cleanup`.
- **Solution:** Check whether the candidate already has a publication and is the active pointer before rejecting a stale catalog revision. During five-version retention, delete inactive `publication_media` and `owner_catalog_publications` rows before deleting inactive publication rows in one D1 batch. These fixes are implemented locally and deployed only to isolated staging for verification.
- **Regression guard:** `tests/unit/phase4-5-owner-publication.test.ts` advances the catalog revision after publication activation, exercises owner operation-status recovery with seven retained versions, verifies the active publication completes, and checks that only five publication and catalog-reference rows remain. Focused tests pass locally. Staging recovery and a subsequent owner-UI Save & Publish are still pending.

## Owners of a newly created business get "outside your current grant" on every page

- **Status:** Fixed locally (2026-12-08); not yet covered by a dedicated regression test.
- **Symptom:** After staff create a business and page and invite its owner, the owner app shows "Access changed or this action is outside your current grant" on Pages, Catalog, and Schedules, and the preview button stays unavailable. The Worker returns `403 forbidden` for owner page routes.
- **Verified cause:** Owner authorization joins `owner_page_assignment_state` and `owner_page_module_assignments` for the page. Only the test fixtures inserted those rows; `createPage` in `workers/phase1-foundation/src/domain/pages.ts` never did, so no product path could make a new page editable by its owner.
- **Solution:** `createPage` inserts the assignment state and assigns every owner module (`profile`, `catalog`, `analytics`, `wifi_leads`, `schedule`, derived from `ownerDelegableCapabilities`) at revision 1 in the same batch. Tier entitlements still gate features such as the catalog. Existing local pages were backfilled with a one-off `INSERT OR IGNORE` against the local D1 only; staging/production pages migrated from the legacy system need an equivalent reviewed backfill before owners use them.
- **Regression guard:** Pending: add a test that creates a business and page through the staff route and reads the owner draft with the owner identity.

## New business owners cannot open Wi-Fi setup

- **Status:** Fixed locally (2026-12-08).
- **Symptom:** An invited owner opening Wi-Fi setup receives 403 and the app describes the denial as being outside the current grant.
- **Verified cause:** The owner route correctly checked the assigned `wifi_leads` module, but Wi-Fi form setup also requires an enabled business-level `wifi_leads` entitlement. New businesses had no `business_feature_entitlements` row, so the domain authorization denied the setup request.
- **Solution:** Business creation now initializes the independent Wi-Fi entitlement as enabled at revision 1. It remains separate from plan tier and page-module assignment; staff may revoke it through `/admin/businesses/:businessId/wifi-leads-entitlement`.
- **Regression guard:** `tests/integration/phase1-owner-contracts.test.ts` verifies new-business provisioning and `tests/integration/phase1-owner-feature-routes.test.ts` verifies an owner can read setup when its module and business entitlement are available. `tests/integration/phase1-wifi-entitlement.test.ts` verifies revocation still blocks configuration.
- **Staff grant surface:** The staff "Owner grants" panel is invitation-only and its UI does not include a capability-grant flow. Owner collaborator grant routes exist under `/owner/businesses/:businessId/collaborators/:membershipId/grants`; there is no staff-facing capability administration endpoint wired to that panel.

## Invited owners stay 403 on every fenced request until a response refreshes their revisions

- **Status:** Fixed locally (2026-12-09).
- **Symptom:** An owner with multiple businesses receives 403 on every fenced request for a business whose grant revision is above 1.
- **Verified cause:** Revision headers are business-specific, but the owner app's initial fence defaults to revision 1. A shared discovery header only works for a single business, and a rejected request cannot teach the client the correct values.
- **Solution:** Discovery returns each listed business's grant and service revisions in its body; the owner app stores them per business. A specifically identified stale-revision denial triggers one discovery refresh and one retry. A current denial still fails closed, so revoked access is not restored.
- **Regression guard:** `tests/integration/phase1-owner-access-bootstrap.test.ts` covers one owner with two businesses at different grant revisions and verifies both fenced requests succeed with their respective revisions.

## New business invitation fails with revision_conflict

- **Status:** Fixed locally (2026-12-08).
- **Symptom:** Staff create a business and main page, then the owner invitation shows "could not be completed"; the retry also fails.
- **Verified cause:** `owner_business_grant_state` is created only by the legacy invitation path. The operation path that staff use checks that row, found none, and returned 409 `revision_conflict`.
- **Solution:** `createBusiness` seeds the row at revision 1 in the same batch, and the invitation operation creates it idempotently for businesses created before this change.
- **Regression guard:** `tests/integration/phase1-owner-access-bootstrap.test.ts`.

## Catalog products with options cannot be saved

- **Symptom:** saving a product with one option failed with `invalid_catalog_options`; with several options the editor showed another raw code. Products without options saved normally. Server errors also appeared as raw codes in the editor.
- **Verified cause:** the owner editor sent each option as a plain string (`["Milk"]`), while the server validator requires `{ id, title, values }` objects. Blank second-language labels were also sent as empty strings, which the validator rejects. Loaded options rendered as `[object Object]`. The live editor had no description field, and an unmapped zod error (`invalid_request`) came from a `z.record` with an enum key, which zod v4 requires to be exhaustive, so a description in only the page language was rejected.
- **Solution:** the editor edits option groups (name and choices in the page language) and writes `{ id, title, values }`; `toCatalogPayload` drops blank second-language text, and the public page reads `option.title` with a fallback to the older `name`. The route accepts a description with either language optional. `catalog-api.ts` maps server codes to EN/AR messages. The editor also accepts an optional description (2000 characters).
- **Regression guard:** `tests/unit/phase1-catalog.test.ts` (validator accepts page-language options and rejects incomplete ones; the owner payload round-trips through the validator).

## Published catalog product photos returned 404, and Publish left the catalog unpublished

- **Symptom:** a product photo showed in the owner preview but not on the public catalog card or item window (`/media/<id>.avif` returned 404). Pressing Publish in the live editor published the page but not catalog edits, so the public catalog kept the old products.
- **Verified cause:** catalog publication wrote the draft snapshot unchanged, so the public artifact referenced the private original asset id. `/media/:file` serves only `privacy = 'public'` rows, and catalog-only publication created no public derivative. The live editor's Publish called only page publication, which reads the published catalog and never publishes a changed catalog draft.
- **Solution:** catalog publication copies product photos into public derivatives through `publication-media/derivatives.ts`, the helper page publication also uses, and writes the artifact with public ids. The stored snapshot keeps private ids, so page publication transforms it as before. The live editor's Publish publishes the catalog first when its draft revision differs from the published one (`GET /catalog` now returns `publishedRevision`), then the page. A failure names the step in EN/AR and nothing is reported as published when a step failed.
- **Regression guard:** `tests/integration/phase1-catalog-artifact-publication.test.ts` ("publishes product photos as public derivatives and never references a private asset") checks that the published catalog JSON references only public ids and that the referenced public object exists in `PUBLIC_OUTPUT`.

## Offers could not be created, and saved offers never activated

- **Symptom:** the editor's offers band was missing when no offer existed, so no offer could be added. An offer saved from the offers editor never reached the public page, and the editor preview ignored saved offers.
- **Verified cause:** `transitionTimes` in `schedules.ts` skipped the start transition when the start was not after publication, so an offer that starts at once stayed `scheduled` and never ran. The owner preview did not apply live offer schedules. The live page reads the catalog artifact, which is built without schedules. The offer validator also rejected `badge: null`, which the form sends for an offer without a badge.
- **Solution:** the start transition is always queued, and the scheduler activates it. The owner preview applies live offers (`loadLiveOfferEffects`, `applyOfferEffectsToCatalog`). Page publication embeds the live offers in the page (`live-offers` JSON), and the public runtime merges them into its catalog. A fixed new price can cover several products (`price` discount) with an optional title and description. The offer band always renders in the editor, with example cards and an "+ Add offer" card.
- **Regression guard:** `tests/unit/schedule-offer-bundles.test.ts` (bundle pricing, per-product copy, null badge via the form helper) and `tests/ui/owner/live-editor-contract.test.ts` (offer form conversion).

## New pages had no business type, and on-site was never offered

- **Symptom:** the order types editor offered only Pickup and Delivery, so On-site could not be enabled. The staff New business form had no business type field.
- **Verified cause:** `business_pages.business_type_preset_id` is `NOT NULL DEFAULT 'general'`, and the `general` preset offers only pickup and delivery. Page creation never set the type.
- **Solution:** the staff form asks for a business type (required) and sends it to `createPage`; an unset type keeps the default. A missing type (null or undefined) is treated as all three order types. The order types editor says which types the business type does not offer.
- **Regression guard:** `tests/integration/phase1-owner-feature-routes.test.ts` and `tests/unit/phase1-schedules.test.ts` cover the existing preset and order mode rules; the form itself was checked in the browser.

## Charges looked unapplied, and SEE MORE in the editor did nothing

- **Symptom:** tax and service saved under On-site did not appear for Delivery or Pickup. In the owner preview, products past the first two in a section could not be revealed, so they looked like empty boxes.
- **Verified cause:** charges are stored per order type by design, but the editor did not show which types a charge applied to. The editor bridge captured clicks inside editable sections, which swallowed the SEE MORE button.
- **Solution:** the charges editor has "Tax applies to" chips over the enabled order types (default all of them), and the bridge lets SEE MORE clicks through.

## Local owner invitation delivery configuration

Symptom: creating a local owner invitation returned `invitation_failed` (500). Cause: the local Worker omitted the invitation URL template and encryption key, and configuration errors were collapsed at the route. Fix: supply local-only preparation values and return/log `invitation_delivery_unavailable` (503) for invalid delivery configuration.

## Fresh profile publish guidance

Symptom: publishing a fresh profile showed an empty list of sections to complete. Cause: the domain returned editor section IDs while the owner UI only mapped field names. Fix: map the returned IDs to their editors and provide a fallback message when no section is known.

## New products refused with invalid_catalog_category

- **Status:** Fixed locally (2026-12-09).
- **Symptom:** In the live editor, saving a new product added from "+ Add" in an empty menu fails with "Check the categories. A category may have been removed." (PUT /catalog 400 `invalid_catalog_category`).
- **Cause:** An empty menu shows example sections; their "+ Add" passes the sample category id (for example `coffee`) as the starting category, which the catalog does not have.
- **Fix:** `blankProduct` in `apps/owner/screens/live-editor/editors/catalog-products-editor.tsx` keeps the starting category only when it exists in the loaded catalog.
- **Regression guard:** `tests/ui/owner/catalog-new-product.test.ts`.

## Products without categories were hidden from the live editor

- **Symptom:** products with no category had no editor card, and saving a product was allowed with no category selected.
- **Cause:** the preview catalog adapter emitted products only inside category sections, while the product editor did not require a category.
- **Fix:** the editor preview adds an "Uncategorised (hidden from customers)" section (the customer page never shows these items), and the product window requires at least one selected category and offers Delete for existing products.
- **Regression guard:** `tests/unit/site-editor-markup.test.ts` and `tests/ui/owner/live-editor-contract.test.ts`.

## Counter mode does not ring when the app is closed, hidden or the phone is locked (not a bug)

- **Status:** Intended limit (2026-12-12).
- **Behavior:** Counter mode (`apps/owner/counter-ring/`) rings on a loop only while the owner app is open and on screen. When the app is closed, in the background or the phone is locked, the Web Push notification is the alert and sounds once. A web app cannot play a looping or custom sound from a push; that needs a native app. After the app is reopened, sound needs one tap again ("Turn ring on" bar), because browsers block sound until a tap.
- **iPhone:** the ring is an `<audio>` element, so it plays with the silent switch on, at the media volume (not the ringer volume). Screen Wake Lock works in Home Screen apps from iOS 18.4. Whether iOS honours a notification's `silent` flag is unverified; if not, the phone plays the notification sound once as the ring starts.
- **No double sound:** the service worker asks visible owner windows before showing the notification and makes it silent only when one answers "ringing" after its sound started. A late or missing answer keeps the notification's own sound, so an order is never silent.
- **Back on screen:** when the app returns to the screen with counter mode on, it rings once for order notifications from the last 15 minutes that are still in the list. So one phone can test it: order from Safari, then switch back to the owner app. A notification the person already cleared does not ring again.
- **Section:** real orders go only to devices whose waiter section covers the table; the test ring goes to every device. A phone outside the section gets no push for that table.
- **Regression guard:** `tests/unit/counter-ring.test.ts` and `tests/ui/owner/counter-ring-host.test.tsx`.

## Cashier phone: order shown with no ring, or the ring came late (iPhone)

- **Status:** Fixed on the demo branch (2026-12-14); real-phone check pending.
- **Symptom:** On a cashier iPhone with counter mode on, an order sometimes appeared in the "N waiting" sheet with no sound, or rang only later. Header showed "Ring on".
- **Verified causes:** (1) After iOS reloads the Home Screen app (it often does after the app was in the background), sound stays locked until the first tap. An order that came before that tap was listed, the page could not play, and the push notification of an app open on screen made no sound on the iPhone either, so nobody heard it. The tap that followed unlocked sound but, by design, did not ring for orders already on screen. (2) With sound unlocked, the ring starts by unmuting a muted loop. iPhone can take the unmute and pause the element a moment later; the app had already told the service worker "ringing", so the notification was made silent and the order had no sound.
- **Solution:** `store.ts` marks an order that came in while sound was locked and did not ring as unheard, and rings for it 250 ms after the tap that unlocks sound, unless it was opened meanwhile. After the app opens, a full-screen "Tap anywhere to turn the ring on" covers the app until that tap (owner, Dec 14; it replaces the Dec 12 choice of no prompt after reopening), so staff always see that sound is not on yet. `ringer.ts` watches a started ring for 150 ms before answering "ringing"; a paused or still-muted element answers "blocked", so the notification keeps its own sound and the red screen shows "Tap here if you hear no ring". The red screen now shows when the ring starts, not after the check.
- **Still a limit:** before the first tap after a reload, iPhone cannot play the ring at all; the order waits under the full-screen tap and rings on that tap. Push delivery delays from Apple or Google (or a phone's battery saver) are outside the app.
- **Regression guard:** `tests/unit/counter-ring.test.ts` ("counter mode rings for an order that came in silently, once a tap unlocks sound") and `tests/unit/counter-ringer.test.ts` (pause right after the unmute answers blocked; a ring stopped during the check is not a refusal).

## Schedules: empty drafts saved, announcements broke publishing, cancelled live schedules stayed on the page

- **Status:** Fixed (2026-12-12).
- **Symptoms:** an announcement with no text and an override with no dates could be saved (the override was refused only with a raw code after Save); cancelling a live weekly schedule left its hours on the published page, and the same held for a live announcement, override or offer; cancelled rows still offered "Edit draft"; every row read "Weekly schedule · rN".
- **Verified causes:** the server did not check announcement or override payloads on save. Both editors write announcements as `{ message: { en, ar } }`, but the renderer read `{ en, ar }`, so any page publish with such an announcement live failed with `invalid_announcement`. Cancel only marked the row cancelled; nothing republished the page, and the cancelled end transition meant no later timed publish either.
- **Fix:** `domain/schedule-validation.ts` (moved out of `schedules.ts`) refuses `announcement_text_required`, `announcement_too_long`, `invalid_availability_override` and, for overrides and offers without both dates, `schedule_dates_required`. The renderer reads both announcement shapes and falls back to the other language. Cancelling a schedule that is live (`active`) republishes the page (`domain/schedule-republish.ts`), which needs publish rights as well; like a timed start or end, this publishes the page's current content. The owner Schedules screen shows plain type, date and state names, offers no Edit on cancelled or ended rows, and disables Save with a reason when dates or text are missing (`apps/owner/schedule-labels.ts`).
- **See the hours grouping locally:** open `/local/preview/site?hours=weekly` (add `&lang=ar` for Arabic). The demo's own week is applied as a live weekly schedule, so rows read "Sunday", "Mon – Fri", "Saturday". Nothing is published.
- **Regression guard:** `tests/integration/phase1-schedule-cancel-republish.test.ts`, `tests/unit/phase1-schedule-effects.test.ts`, `tests/ui/owner/schedule-labels.test.ts`, and the `?hours=weekly` case in `tests/integration/phase1-worker-runtime.test.ts`.

## Tap counter: taps can be sent by anyone (Phase 3 task 5)

- **Status:** Open, by design for now (2026-12-14).
- **Products:** fixed 2026-12-14 by the tier plan's step 2 (task 11): tier 3 and 4 pages mark every menu item (`data-i` in `catalog.js`) and the counter counts them.
- **Open endpoint:** `/api/taps` takes a summary from any visitor, like any page counter. Each summary counts at most 20 taps per button or item, and only tier 3 and 4 pages are rolled up, so a script can raise one page's numbers but cannot write elsewhere or reach D1.
- **First run on staging:** the Analytics SQL binding is new and has no local version, so the rollup's real query is checked only on staging. If it fails there, the log shows `tap_rollup_failed`; the fallback is a read-only "Account Analytics Read" token as the secret `ANALYTICS_READ_TOKEN` with `ANALYTICS_ACCOUNT_ID`.
- **Regression guard:** `tests/unit/taps.test.ts`, `tests/integration/phase1-security-routes.test.ts` (report), `tests/integration/phase1-profile-tracking-render.test.ts` (beacon on the published page).

## Tier plan: what a tier change leaves open (task 11)

- **Status:** Open, accepted for now (2026-12-14).
- **Current content goes live:** a staff tier change republishes each live page with its current content, as a timed schedule start does, so owner edits not yet published go live with it.
- **Owner app reads the plan once:** the owner app reads `/plan-usage` once per business per app load (`apps/owner/plan-features.tsx`), so a tier change shows its locks after the app reloads. The Worker refuses what the tier lacks at once either way.
- **Ring follows within a minute:** the pager keeps each page's phone list for 60 seconds, so after a move down a second phone may ring for up to a minute.
- **Moving down deletes nothing:** below tier 4 the first connected phone rings for every table, the default order limits apply, the owner app shows no Late badge, and a phone left in cashier mode can read, sign in and leave (manager PIN) but its card and order actions are refused. Saved phones, waiter sections, limits, cashiers and the late wait come back on a move up.
- **Free-item page on every tier:** `b/<slug>/free` is still written below tier 4; there the card reads "off", so it shows no free item.
- **Not checked yet:** the waiter scan page with a real phone camera, and the analytics settings browser test after its fix.
- **Order time on the waiter page (fixed 2026-12-15):** a code drawn before the order is sent carries the minute it was drawn (the drawing is kept and not redrawn at send), so an offer whose window ends between the guest building the cart and sending it is priced as at the drawing. Older codes with no time, or a time more than a day off the waiter phone's clock, are priced at the scan.
- **Tier test pass fixes (2026-12-15):** staff phone setup below tier 4 shows the tier 4 lock (it said to sign in as the owner); the pager screen hides its plan-locked controls until the plan is read (they flashed on a locked tier); phone screens leave room under the quick-actions button (`SCREEN_END_ROOM`); the staff plan card keeps its saved message and refreshes the Overview "Business status" card; on tier 2 the phone Edit button is hidden (the Worker refuses the rename there), and on tier 3 a rename sends no `tables`, so the saved sections are kept.
- **Regression guard:** `tests/ui/owner/tier-test-fixes.test.tsx`, `tests/ui/staff/plan-tier-card.test.tsx`, `tests/integration/phase1-pager-subscriptions.test.ts` (rename on tier 3 keeps sections, refused on tier 2), `tests/integration/phase1-waiter-page.test.ts` (tier change republishes), `tests/integration/phase1-late-orders.test.ts` (badge), `tests/integration/phase1-loyalty-counter.test.ts` (cashier mode after a move down), `tests/unit/pager-retry.test.ts` (`phonesForTier`), `tests/unit/owner-plan-features.test.ts`, `tests/unit/site-waiter-page.test.ts` and `tests/unit/site-order-code.test.ts` (order time).
- **Tier lock and image checks (2026-12-15):** the owner palette save below tier 3 answered `forbidden`, which the owner app showed as "Ask the business owner". Superseded the same day: the palette is no longer a tier feature; the owner picks it once on any tier and a second pick answers `palette_already_chosen` (409); staff change it after that. The logo and cover are brand settings (`business_brand_settings`), not page images, so they never count toward the 35/65/135 page image limit; a photo that is both the logo and on the page counts once. Fixed 2026-12-15 (owner OK): `getBusinessPlanUsage` used to add up the images of every page and compare the sum with the per-page limit; it now shows the fullest page. Offer photos did not count toward the limit (offers wrote no `page_media_references`); they now do (stickers still do not, owner 2026-12-15), and an offer photo in use can no longer be deleted (`media_still_referenced`) until the offer is cancelled or ends. Regression guard: `tests/ui/owner/feature-gate.test.tsx`, `tests/integration/phase2-schema/brand-image-limit.test.ts`, `tests/integration/phase2-contracts/owner/owner-catalog.test.ts` (one-time palette pick), `tests/ui/owner/plan-usage.test.tsx` (chooser and preview).
- **Publish 500 on a photo-heavy page (2026-12-15, likely fixed, unconfirmed):** jobs 5 and 6 saw `POST publish` answer 500 from 08:56Z. The photo copy step started every R2 copy at once; a Worker allows 6 open connections, so a page with many photos could stall or fail. Copies now run 4 at a time (`publication-media/derivatives.ts`, `publication-site-assets.ts`; guard `tests/unit/publication-copy-limit.test.ts`). Worker logs were not readable, so confirm with a demo publish. A first publish of a 135-photo page makes roughly 800 subrequests. Workers Paid allows 10,000 subrequests per invocation since 2026-02-11 (Cloudflare changelog and Workers limits page, checked 2026-12-15; `wrangler.jsonc` `CRON_SUBREQUEST_LIMIT`), so this is far from the limit. Separate limits still apply per invocation: 6 open connections, 1,000 KV operations and, per the D1 limits page, 1,000 D1 queries; a tier 4 page with unlimited images is not measured yet.
- **Still open from the jobs 5 and 6 list (2026-12-15):** the bundle text mismatch, the Update banner covering the cart, and GET draft answering 403 `stale_revision` on load were not fixed in this round.
- **Old or edited order codes (2026-12-15, owner chose a time limit over signing):** jobs 5 and 6 showed the waiter page took a forged code and a 4-day-old one. A code now must carry its minute and be at most 3 hours old (15 minutes ahead allowed for clocks): the waiter page, the owner app's scan and the server (`order_code_too_old`, 422) refuse it otherwise; the waiter page also refuses a code with an item or choice its menu lacks (an item's other-language name counts). Codes stay unsigned, so a hand-edited code with real menu items and a fresh time still reads; it carries no prices and offers are checked on the server. The guest page did not change. Guard: `tests/unit/site-waiter-page.test.ts`, `tests/unit/site-order-code.test.ts`, `tests/integration/phase1-order-feature-cost.test.ts`.
- **A turned-off staff phone kept ringing (2026-12-15, found in the code by job 7, fixed on demo):** turning a staff phone off (the owner's Turn off, or leaving cashier mode with a manager PIN) only revoked its counter lock; its push subscription stayed on the page and `sendPager` rang every subscription. Now `revokeLock` (`domain/counter.ts`) deletes the lock's subscriptions in the same batch and clears that Worker instance's 60 s phone list, and `sendPager` (`domain/pager-push.ts`) skips any subscription whose lock is revoked (covers rows left from before the fix). Another Worker instance can still ring the phone for up to a minute from its cached list. Guard: `tests/integration/phase1-loyalty-counter.test.ts` (both tests failed before the fix).
