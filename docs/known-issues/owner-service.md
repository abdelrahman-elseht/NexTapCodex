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

## Schedules: a planned thing published a page, or took unpublished offers with it

- **Status:** Fixed (2026-12-23).
- **Symptoms:** for a page the owner had never published, a planned start or end, or saving weekly hours, put the whole unfinished page online. On a live page, a running offer the owner had saved but not published went out with any other planned start, end, weekly hours, sold-out switch or tier change.
- **Verified causes:** `publishPage` with `source: "live"` falls back to the draft when there is no published content, and did not check that the page had a publication; it applied every `page_schedules` row in state `active`.
- **Fix:** a "live" publish refuses a page without a publication, and the callers leave it offline (the transition still completes; weekly hours answer `publication: null` and the screens say they wait for the first publish). It carries only the schedules the live publication lists (`snapshot_json.scheduleEffects`) plus the one being changed; Publish products still takes all of them (`domain/publication-schedules.ts`). The first publish is refused (409 `publication_activation_conflict`, try again) if a schedule changed while it was being built.
- **Still open:** the brand's palette, logo, cover and template, the visitor Wi-Fi form and the loyalty line are read as they are now by any republish, although some screens say they need a publish. Pages with no `published_content_json` (older than migration 0047) still republish their draft. The staff "Refresh pages" run (`domain/page-refresh.ts`, 2026-12-28) has neither fault: it draws from the live publication's snapshot.
- **Regression guard:** `tests/integration/phase1-schedule-publish-scope.test.ts`.

## Schedules: one that started now was shown as Live but guests did not see it

- **Status:** Fixed (2026-12-23).
- **Symptoms:** an announcement, closed or open dates, or an offer published in Planned changes with a start of now or earlier was badged "Live", but the guest page showed it only after the owner published the whole page. A later start and weekly hours showed by themselves.
- **Verified cause:** `publishSchedule` makes such a schedule `active` without start work, and only weekly hours republished the page.
- **Fix:** both publish routes answer through `showPublishedSchedule` (`domain/schedule-republish.ts`): a schedule that is `active` republishes a live page with only that change; the answer says `pagePublished` (weekly hours keep `publication`, null when never published). The page editor's offers send `withPagePublish: true` and still wait for the page's Publish. The list answers `onPage`, and a running schedule that is not on the live page reads "Waiting for Publish".
- **If the republish fails:** the publish answers an error although the schedule is already saved as published, as weekly hours did before. It reads "Waiting for Publish" (after a reload of the screen) until the page is published or Publish schedule succeeds.
- **Regression guard:** `tests/integration/phase1-schedule-publish-scope.test.ts`, `tests/ui/owner/schedule-publish-words.test.tsx`, `tests/ui/owner/schedule-labels.test.ts`.

## Tap counter: taps can be sent by anyone (Phase 3 task 5)

- **Status:** Open, by design for now (2026-12-14).
- **Products:** fixed 2026-12-14 by the tier plan's step 2 (task 11): tier 3 and 4 pages mark every menu item (`data-i` in `catalog.js`) and the counter counts them.
- **Open endpoint:** `/api/taps` takes a summary from any visitor, like any page counter. Each summary counts at most 20 taps per button or item, and only tier 3 and 4 pages are rolled up, so a script can raise one page's numbers but cannot write elsewhere or reach D1.
- **First run on staging:** the Analytics SQL binding is new and has no local version, so the rollup's real query is checked only on staging. If it fails there, the log shows `tap_rollup_failed`; the fallback is a read-only "Account Analytics Read" token as the secret `ANALYTICS_READ_TOKEN` with `ANALYTICS_ACCOUNT_ID`.
- **Regression guard:** `tests/unit/taps.test.ts`, `tests/integration/phase1-security-routes.test.ts` (report), `tests/integration/phase1-profile-tracking-render.test.ts` (beacon on the published page).

## Tier plan: what a tier change leaves open (task 11)

- **Status:** Open, accepted for now (2026-12-14).
- **What a tier change republishes:** each live page's live content and the schedules guests already see, as a timed schedule start does (see "a planned thing published a page" above for what still rides along).
- **Owner app reads the plan once:** the owner app reads `/plan-usage` once per business per app load (`apps/owner/plan-features.tsx`), so a tier change shows its locks after the app reloads. The Worker refuses what the tier lacks at once either way.
- **Ring follows within a minute:** the pager keeps each page's phone list for 60 seconds, so after a move down a second phone may ring for up to a minute.
- **Moving down deletes nothing:** below tier 4 the first connected phone rings for every table, the default order limits apply, the owner app shows no Late badge, and a phone left in cashier mode can read, sign in and leave (manager PIN) but its card and order actions are refused. Saved phones, waiter sections, limits, cashiers and the late wait come back on a move up.
- **Choose what to keep (job 8 item 9, owner decision 2026-12-16, built the same day):** after a move from tier 4 to tier 3 the extra counter phones, cashier and manager PINs and connected phones stayed registered (only new ones were refused; only the oldest cashier and manager could sign in, and one phone rang). The tier change still removes nothing, but while a business below tier 4 is over its staff limits (1 counter phone, 1 cashier PIN, 1 manager PIN, 1 phone connected in the owner app; a counter phone's own alerts go with it), the Loyalty stamps / Cashier phone screen and Pager devices show a "Choose what to keep" card. Confirm sends `POST …/loyalty/keep-staff` (business owner only, any tier), which in one D1 batch turns off the other counter phones with their alerts (`revokeLockStatements`), turns off and signs out the other cashiers and managers, and removes the extra connected phones; it refuses a business within its plan (409 `staff_within_plan`), ids not this business's or page's (404 `staff_not_found`), a choice still over the plan (409 `keep_over_plan_limit`) and a kept counter phone with no manager left (409 `manager_pin_required`). Removed items do not come back on a move up; the card says so before Confirm. Guard: `tests/integration/phase1-loyalty-counter.test.ts` (keeps one of each), `tests/ui/owner/keep-within-plan.test.tsx`.
- **Number of tables (owner decision 2026-12-24):** tier 3 and up, with the pager; splitting tables stays tier 4. Below tier 4 a waiter section saved earlier is neither used nor shown. A saved count is checked for guests with no plan check of its own, but below tier 3 the pager takes no orders. Guard: `tests/ui/owner/table-count-tier.test.tsx`, `tests/integration/phase1-pager-subscriptions.test.ts`, `tests/integration/phase1-pager-submit.test.ts`.
- **Free-item page on every tier:** `b/<slug>/free` is still written below tier 4; there the card reads "off", so it shows no free item.
- **Not checked yet:** the waiter scan page with a real phone camera, and the analytics settings browser test after its fix.
- **Order time on the waiter page (fixed 2026-12-15):** a code drawn before the order is sent carries the minute it was drawn (the drawing is kept and not redrawn at send), so an offer whose window ends between the guest building the cart and sending it is priced as at the drawing. Older codes with no time, or a time more than a day off the waiter phone's clock, are priced at the scan.
- **Tier test pass fixes (2026-12-15):** staff phone setup below tier 4 shows the tier 4 lock (it said to sign in as the owner); the pager screen hides its plan-locked controls until the plan is read (they flashed on a locked tier); phone screens leave room under the quick-actions button (`SCREEN_END_ROOM`); the staff plan card keeps its saved message and refreshes the Overview "Business status" card; on tier 2 the phone Edit button is hidden (the Worker refuses the rename there), and on tier 3 a rename sends no `tables`, so the saved sections are kept.
- **Regression guard:** `tests/ui/owner/tier-test-fixes.test.tsx`, `tests/ui/staff/plan-tier-card.test.tsx`, `tests/integration/phase1-pager-subscriptions.test.ts` (rename on tier 3 keeps sections, refused on tier 2), `tests/integration/phase1-waiter-page.test.ts` (tier change republishes), `tests/integration/phase1-late-orders.test.ts` (badge), `tests/integration/phase1-loyalty-counter.test.ts` (cashier mode after a move down), `tests/unit/pager-retry.test.ts` (`phonesForTier`), `tests/unit/owner-plan-features.test.ts`, `tests/unit/site-waiter-page.test.ts` and `tests/unit/site-order-code.test.ts` (order time).
- **Tier lock and image checks (2026-12-15):** the owner palette save below tier 3 answered `forbidden`, which the owner app showed as "Ask the business owner". Superseded the same day: the palette is no longer a tier feature; the owner picks it once on any tier and a second pick answers `palette_already_chosen` (409); staff change it after that. The logo and cover are brand settings (`business_brand_settings`), not page images, so they never count toward the 35/65/135 page image limit; a photo that is both the logo and on the page counts once. Fixed 2026-12-15 (owner OK): `getBusinessPlanUsage` used to add up the images of every page and compare the sum with the per-page limit; it now shows the fullest page. Offer photos did not count toward the limit (offers wrote no `page_media_references`); they now do (stickers still do not, owner 2026-12-15), and an offer photo in use can no longer be deleted (`media_still_referenced`) until the offer is cancelled or ends. Regression guard: `tests/ui/owner/feature-gate.test.tsx`, `tests/integration/phase2-schema/brand-image-limit.test.ts`, `tests/integration/phase2-contracts/owner/owner-catalog.test.ts` (one-time palette pick), `tests/ui/owner/plan-usage.test.tsx` (chooser and preview).
- **Publish 500 on a photo-heavy page (2026-12-15, likely fixed, unconfirmed):** jobs 5 and 6 saw `POST publish` answer 500 from 08:56Z. The photo copy step started every R2 copy at once; a Worker allows 6 open connections, so a page with many photos could stall or fail. Copies now run 4 at a time (`publication-media/derivatives.ts`, `publication-site-assets.ts`; guard `tests/unit/publication-copy-limit.test.ts`). Worker logs were not readable, so confirm with a demo publish. A first publish of a 135-photo page makes roughly 800 subrequests. Workers Paid allows 10,000 subrequests per invocation since 2026-02-11 (Cloudflare changelog and Workers limits page, checked 2026-12-15; `wrangler.jsonc` `CRON_SUBREQUEST_LIMIT`), so this is far from the limit. Separate limits still apply per invocation: 6 open connections, 1,000 KV operations and, per the D1 limits page, 1,000 D1 queries; a tier 4 page with unlimited images is not measured yet.
- **Three small bugs from the jobs 5 and 6 list (fixed on demo 2026-12-15, not seen in a browser yet):**
  - **Bundle text vs items:** saving a bundle that shared a product with another running offer quietly took that product out of the other offer, whose title, description and price then described items it no longer had. The editor now refuses the save and names the other offer (`offerConflict` in `offers-editor.tsx`), checking time overlap as the server does (`schedules.ts` `hasScheduleOverlap`). The test report did not say which steps it took, so this is the one path found in the code where a bundle's items change while its text stays. Guard: `tests/unit/owner-offer-draft.test.ts`.
  - **Update banner over the cart:** the "new version" bar keeps its bottom place (Dec 12 decision) and gains a Later button that hides it until the app opens again (`UpdateBar` in `app-update.tsx`). Guard: `tests/ui/owner/test-pass-fixes.test.tsx`.
  - **GET draft 403 `stale_revision` on each editor load:** the editor's first request went out with the default fences before discovery answered, so it was refused and retried. Discovery now starts in a layout effect (`workspace.tsx`), concurrent discovery calls share one request, and a request for a business with no known fences waits for it (`api.ts`). Two round trips instead of three, no new request. Guard: `tests/unit/owner-api-fences.test.ts`.
- **Old or edited order codes (2026-12-15, owner chose a time limit over signing):** jobs 5 and 6 showed the waiter page took a forged code and a 4-day-old one. A code now must carry its minute and be at most 3 hours old (15 minutes ahead allowed for clocks): the waiter page, the owner app's scan and the server (`order_code_too_old`, 422) refuse it otherwise; the waiter page also refuses a code with an item or choice its menu lacks (an item's other-language name counts). Codes stay unsigned, so a hand-edited code with real menu items and a fresh time still reads; it carries no prices and offers are checked on the server. The guest page did not change. Guard: `tests/unit/site-waiter-page.test.ts`, `tests/unit/site-order-code.test.ts`, `tests/integration/phase1-order-feature-cost.test.ts`.
- **Waiter page without a camera (2026-12-15):** when the camera fails or is refused, the waiter page offers two other ways in: paste the code (the guest can share it as text, line breaks and padding are removed) or take a photo of the guest's code with the phone's camera app and read it from the file. Both go through the same checks as a scan: the 3-hour limit and the menu check. Typing a full code by hand is not offered: an `NXO2:` code is up to about 900 characters. A short typeable code would need the server to keep each order (a new lookup per order, an added cost), so it is not built. Waiter page only; the guest page is unchanged (waiter.js about +380 bytes brotli, 4789 to 5168). Guard: `tests/unit/site-waiter-page.test.ts`.
- **A turned-off staff phone kept ringing (2026-12-15, found in the code by job 7, fixed on demo):** turning a staff phone off (the owner's Turn off, or leaving cashier mode with a manager PIN) only revoked its counter lock; its push subscription stayed on the page and `sendPager` rang every subscription. Now `revokeLock` (`domain/counter.ts`) deletes the lock's subscriptions in the same batch and clears that Worker instance's 60 s phone list, and `sendPager` (`domain/pager-push.ts`) skips any subscription whose lock is revoked (covers rows left from before the fix). Another Worker instance can still ring the phone for up to a minute from its cached list. Guard: `tests/integration/phase1-loyalty-counter.test.ts` (both tests failed before the fix).
- **Over-limit save answered 500 (job 8, fixed 2026-12-16):** on a page already at or over its image limit, saving About or hours (`PUT sections/profile-view`) or a menu (`saveCatalog`) failed with an internal error when a photo only that section held was kept. The in-batch race guard (`sectionReferenceStatements` in `drafts.ts`, the image guard in `catalog.ts`) ran after the DELETE of the section's references, so a kept photo looked new and the guard's duplicate `page_catalogs` key rolled the batch back. The guard now runs before the DELETE and fails only when the page's counted photos after the save (photos outside the section plus the ones written) exceed both the limit and the count now; the revision-fenced writes are unchanged. A save that grows the page still answers 409 `image_count_limit_exceeded` from `assertImageLimit`. Guard: `tests/integration/phase2-schema/brand-image-limit.test.ts` (three tests: About at the limit, menu at the limit, a menu and an About save run together).
- **Menu save 500 when an item or category id is used by another page (E2E product run, fixed 2026-12-17):** `PUT .../catalog` answered 500 `internal_error` in about 20 ms. `catalog_products.id` and `catalog_categories.id` are table-wide primary keys, so the save batch failed with `UNIQUE constraint failed: catalog_products.id`. The owner app makes random UUIDs, but the E2E café builder (`menuDraft` in `tests/e2e/journey-helpers.ts`) sent `item-1`/`cat-1` for every café, so every café after the first failed. Fix: `saveCatalog` checks the ids first (`assertCatalogIdsFree` in `domain/catalog.ts`) and answers 409 `catalog_id_taken`; the helper scopes ids by page. Guard: "answers 409 catalog_id_taken" in `tests/integration/phase2-contracts/owner/owner-catalog.test.ts`.

## Staff order screen: false "Reached this phone N s after it was sent" line (removed)

- **Status:** Fixed on the demo branch (2026-12-16); not a real-phone delay.
- **Symptom:** Every order on a test iPhone showed "Reached this phone 108 s after it was sent" (Arabic: "وصل لهذا الهاتف بعد إرساله بـ 108 ثانية"); real delivery took 1 to 2 s.
- **Cause:** The line subtracted the server's send time (`at`) from the phone's own clock (`arrivedAt: Date.now()` in `apps/owner/public/pager-sw.js`). The phone's clock was 107 s ahead, so every order looked late; a clock behind would have hidden a real delay.
- **Fix (owner decision):** The line, `pushLate`, and the stored `arrivedAt` are removed from the staff screens and the kept order history; `receivedAt` (the server's send time, never later than the phone's clock) stays. Old stored orders keep an unused `arrivedAt` that `cleanPagerOrder` drops. The cashier Late badge (`counter-ring/late.ts`) still compares the phone clock with the server time and has the same skew risk at minute scale; it was not changed.
- **Regression guard:** `tests/unit/pager-order-link.test.ts`, `tests/unit/owner-order-history.test.ts` (no `arrivedAt` is read or kept).
- **Main page could never be archived (Job 8, fixed):** after a business was archived, archiving its main page still answered `409 main_page_archive_requires_business_archive`. Cause: `setPageArchived` in `domain/staff-lifecycle.ts` compared `businesses.status` with `archived`, but archiving a business writes status `inactive` plus `archived_at`. Fix: both checks read `CASE WHEN archived_at IS NOT NULL THEN 'archived' ELSE status END`, the same expression as the staff directory. Guard: "archives a main page only after its business is archived" in `tests/integration/phase2-contracts/staff/staff-lifecycle.test.ts`.

## Typed Arabic "تراجع" never triggered undo

- **Status:** Fixed (2026-12-20, commit `d43401a` on branch `claude/quirky-heisenberg-3nqcmm`).
- **Symptom:** Typing "تراجع" to the Telegram bot did not undo the last step.
- **Verified cause:** The undo pattern in `workers/phase1-foundation/src/bot/commands.ts` (`KEYWORDS`) ended in `\b`. JavaScript's `\b` is ASCII-only, so it never matches after an Arabic letter. `/undo@bot` was not accepted either.
- **Solution:** The pattern ends with a Unicode lookahead, `(?![\p{L}\p{M}\p{N}_])`, under the `u` flag, so the word ends where a letter, mark or digit would continue it. `/undo@<bot>` is accepted.
- **Regression guard:** `tests/integration/phase1-telegram-bot-publish.test.ts` ("undoes from the typed Arabic word, with or without punctuation, but not from a longer word").

## Typed "تمام" or "ok" during a choice list ran publish-all

- **Status:** Fixed (2026-12-20, commit `d43401a`).
- **Symptom:** While the bot showed an item, intent, size or price list, a typed "تمام" or "ok" ran publish-all.
- **Verified cause:** `commands.ts` mapped any typed yes to `publish_all` when the open choices had no "yes".
- **Solution:** A typed yes answers "yes" if that choice is offered, otherwise `publish_all` only if it is offered. Otherwise the bot replies with `botText.useButtons` and keeps the buttons pending. Nothing runs.
- **Regression guard:** `tests/integration/phase1-telegram-bot-commands.test.ts`.

## AVIF and WebP onboarding photos became "unsure", and photo-only menu requests returned 503

- **Status:** Fixed (2026-12-20, commit `d43401a`). Follow-up in progress: a browser-made JPEG "AI reading copy" (at most 1568 px on the long side), kept separate from the page's AVIF copy.
- **Symptom:** AVIF and WebP onboarding photos were all read as "unsure", and a photo-only menu request returned 503.
- **Verified cause:** `workers/phase1-foundation/src/routes/owner-onboarding.ts` accepted `image/avif` and `image/webp`. The d1 adapter (`bot/openrouter.ts`) reads only PNG and JPEG and throws for other types. The real Decisions API answers 422 "Images must be one of image/jpeg, image/png, image/webp" for AVIF (verified with a live call, 2026-12-20).
- **Solution:** The route accepts only `image/jpeg` and `image/png`, and answers 400 `unsupported_image_type` before any model call.
- **Regression guard:** `tests/integration/phase1-ai-onboarding.test.ts` (AVIF and WebP refused with `unsupported_image_type`).

## One oversized photo marked the whole menu run model-down, and later chunks lost their unsure marks

- **Status:** Fixed (2026-12-20, commit `d43401a`).
- **Symptom:** One photo above d1's limit (more than 10,000 patches, for example 4000x3000 = 11,750 patches) marked the whole menu run model-down. Separately, once one review chunk failed, later successful chunks lost their unsure marks.
- **Verified cause:** The oversized photo was handled as a model failure for the whole run, and one failure flag covered every review chunk.
- **Solution:** `ImageTooLargeError` (`bot/models.ts`) becomes a per-photo status `too_large` in `onboarding/menu.ts`. `onboarding/brand.ts` skips that input and the other inputs still count. `reviewRows` in `onboarding/menu.ts` tracks `chunkDown` per chunk. Live check: 4000x3000 returned `too_large`, and the normal photo in the same run still read 8/8 rows with `reviewed:true`.
- **Regression guard:** `tests/unit/onboarding-menu.test.ts` and `tests/unit/openrouter-models.test.ts`.

## Brand copy is effectively never generated

- **Status:** Reworked 2026-12-20 (not yet re-checked with live models).
- **Symptom:** Brand suggestions return no copy in practice. `writeBrandCopy` is not reached for most real inputs.
- **Verified findings:** `suggestBrand` (`onboarding/brand.ts`) calls `writeBrandCopy` only when the tone is decided. The tone is decided only when the gate passes at `GATE_MIN_CONFIDENCE` 0.85 with a `GATE_MIN_MARGIN` 0.2 lead (`bot/models.ts`). With live d1, text-only input gave "friendly" at 0.583. Averaging across inputs (`combine`) dilutes it further: a menu photo was voted "traditional", and language went from 0.96 to undecided in a combined run. `writeBrandCopy` (`bot/openrouter.ts`) works when called directly.
- **Next step:** Re-run the live check. The brand step no longer waits for a decided tone (the likeliest tone, else `friendly`, is used and `tone` is listed in `unsure`), text-only tone, language, call to action and contact use a looser gate, and a one-choice question is averaged only over the inputs that can show it (menu photos are left out). The writer now writes the About and service cards from decided facts and the owner's text.
- **Regression guard:** `tests/integration/phase1-ai-onboarding.test.ts` (menu photo ignored, text-only gate, per-input questions).

## d1 image-cost estimate overcounts, so imageIgnored is a false positive

- **Status:** Open; fix in progress (verified with live models 2026-12-20).
- **Symptom:** The staff AI check (`/admin/ai-check`) sets `imageIgnored` on a photo that d1 did read.
- **Verified cause:** `d1ImageTokens` in `workers/phase1-foundation/src/bot/image-size.ts` multiplies the image tokens by the number of questions. d1 bills the image once: a 1200x1600 photo billed 3,127 tokens against 17,100 expected. `bot/openrouter.ts` sets `imageIgnored` when prompt tokens are below half the expected count, so the flag is a false positive.
- **Solution:** Fix in progress: count the image once per call, not once per question.
- **Regression guard:** Pending.

## Bot guard is near its threshold for ordinary item names

- **Status:** Open (verified with live models 2026-12-20; not fixed).
- **Symptom:** "الكرواسون خلص" (the croissant is finished) scored 0.82 on the guard's normal option, below the 0.85 gate, so the model path would refuse an ordinary message.
- **Verified cause:** The guard question (`bot/questions.ts`, `guardQuestion`) is gated at `GATE_MIN_CONFIDENCE` 0.85 (`bot/models.ts`), and ordinary item wording scores close to it. The message reaches the normal reply only because the keyword and exact-item path in `bot/commands.ts` handles it before the model runs.
- **Mitigation (2026-12-20):** The model path no longer refuses an unsure guard: only a bad option that itself passes the gate refuses (`guardVerdict`, `bot/models.ts`). An unsure guard now replies `guardUnsure` ("ask again, clearer") and writes no audit row, so "الكرواسون خلص" at 0.82 is asked to rephrase instead of refused. The score still stops the message there, so it is not fixed.
- **Next step:** Change the guard wording or give the guard its own gate (`ClosedQuestion.gate`) only with a verified set of live examples.
- **Regression guard:** Pending: add cases with normal item wording to `tests/integration/phase1-telegram-bot-commands.test.ts`.

## Bot sold-out reply says the item returns at 4 AM (not a bug)

- **Status:** Intended behavior (verified 2026-12-20).
- **Behavior:** A sold-out item comes back at 04:00 on the next business day in the branch timezone. `domain/catalog-sold-out.ts` stores `until_utc` at the next 04:00 (`BUSINESS_DAY_START_HOUR` = 4, through `soldOutResetAt`), and the guest page compares it with `soldOutUntilUtc`. The reply is correct.
- **Regression guard:** None. This record stops the 4 AM reset being reported as an error.

## Voice notes in AI onboarding are off (the decision model accepts no audio)

- **Status:** Open; off by design until an audio-capable model is adopted (verified 2026-12-20).
- **Symptom:** Every voice note in the AI onboarding bot gets the "ask in text" reply (`voiceOff`) at once, with no download and no model call.
- **Verified cause:** The current decision model (d1) accepts text and image input only. A live call with audio returned HTTP 400 ("accepts text and image_url"). `VOICE_NOTES_ENABLED` in `bot/voice.ts` has been false since 2026-12-20.
- **Next step:** Revisit when an audio-capable model is adopted. Then run a live check of the kept logic (section 5.3 of [the AI onboarding workflows](../implementation/ai-onboarding-and-telegram-bot-workflows.md)) before setting `VOICE_NOTES_ENABLED` to true.
- **Regression guard:** None while off.

## Logo-based custom palette for the guest page is postponed

- **Status:** Postponed (owner decision 2026-12-20). Superseded for now by template suggestion in the brand step.
- **Decision:** No palette is made from the logo. The brand step instead ranks the guest templates by colour distance from the logo's dominant colours. Source: [the brand step decisions](../implementation/ai-onboarding-and-telegram-bot-workflows.md) (`suggestBrand`).
- **Regression guard:** None (nothing built).

## Catalog cap of 100 products was below real menus of about 215 items (resolved)

- **Status:** Resolved 2026-12-20. Owner decision: raise the cap from 100 to 300 products.
- **Symptom (before):** A menu of about 215 items (Griffin: 26 sections) could not be saved in full. The staff trial saved the first 100 named rows and listed the rest as "over the catalog limit, not saved"; the owner editor refused a 101st product with `catalog_product_limit`.
- **Solution:** One constant, `CATALOG_PRODUCT_LIMIT` (300) in `workers/phase1-foundation/src/domain/catalog-limits.ts`, is read by `assertCatalogProductCount` (`domain/catalog-validation.ts`), the two catalog PUT schemas (`routes/owner-catalog.ts`, `routes/domain.ts`), `TRIAL_PRODUCT_LIMIT` (`onboarding/trial-catalog.ts`), the menu-suggest request cap (`onboarding/menu-suggest.ts`, `apps/owner/screens/onboarding/options.ts`) and the owner and staff `catalog_product_limit` messages. The error shape is unchanged (`{ "error": "catalog_product_limit" }`, HTTP 400). D1 has no cross-row count constraint, so no migration.
- **Size limit to watch:** The published catalog snapshot is capped at 262,144 bytes (`CATALOG_SNAPSHOT_MAX_BYTES`; the `catalog_publications.snapshot_json` CHECK and the public artifact, error `catalog_snapshot_too_large`). 300 items with long bilingual descriptions on every item and add-on groups on a third measured 241,345 bytes (about 258,000 with a photo on each item); 300 items with short descriptions and add-ons on a fifth measured 139,956 bytes. The guest page embeds the same data, so its HTML grows by the same amount. Raising the snapshot cap needs a forward-only migration; not done.
- **Regression guard:** `tests/unit/phase1-catalog.test.ts` (300 accepted, 301 refused), `tests/integration/phase2-contracts/owner/owner-catalog.test.ts` (300 saved, 301 refused with 300 kept; snapshot sizes of a typical and a heavy 300-item menu), `tests/integration/phase1-entitlements.test.ts` (staff route), `tests/integration/phase1-staff-ai-check.test.ts` (first 300 saved, rest reported).

## Guest template fonts may be Modified Versions of fonts with Reserved Font Names (renaming pending)

- **Status:** Open; pending a licence decision (recorded 2026-12-20).
- **Symptom:** Several of the 37 guest page template fonts declare Reserved Font Names (RFN) in their licence notice, for example Abril, Bowlby, Lobster, Playfair, Righteous and Titan One. We ship subset cuts of them in `workers/phase1-foundation/public/profile-assets/fonts/templates/` under the original family names (`Poppins` and `NexTapHeadAr` in the page's CSS stand in for them, but the files and the notices in `FONT-NOTICES.txt` carry the original names).
- **Verified cause:** The SIL Open Font License treats subsetting as making a Modified Version, and a Modified Version may not use a Reserved Font Name. The data source is the j10 mockup (`docs/mockups/guest-templates`), which kept the original names.
- **Next step:** Either rename the affected families inside the font files (name table) and in `FONT-NOTICES.txt`, or confirm each font's RFN status against its upstream licence text and keep only the ones that declare none. Do this before the 37-template set is announced.
- **Related, existing:** `workers/phase1-foundation/public/profile-assets/profile-sw-routing.js` treats only the flat `/profile-assets/fonts/` files as immutable, not `/profile-assets/fonts/templates/`, so the service worker does not keep the template fonts as immutable files. Unchanged by this work.
- **Regression guard:** `tests/unit/site-template-fonts.test.ts` checks that each template page names only its own font files, each with a content hash and an immutable cache rule in `_headers`; it does not check licences.

## The setup wizard's photo step said "1 photos need an item" (resolved)

- **Status:** Resolved 2026-12-22.
- **Symptom:** A section row on the photos step read "1 photos need an item"; the other photo counts on the step did the same for one photo, and Arabic used one form ("صورة" or "صور") for every number.
- **Verified cause:** `media.count`, `placed`, `needPick`, `unusable`, `failed` and `check.savingMany` in `apps/owner/screens/onboarding/copy.ts` put the number before one fixed word.
- **Solution:** English uses "photo" for one. Arabic has its four forms (`arPhotos`): one, two (the dual, with its agreeing words), 3 to 10 (the plural) and 11 or more (the singular).
- **Regression guard:** `tests/ui/owner/onboarding-photo-counts.test.ts`.

## The one-tap photo check stayed above the screen after photos were added from a lower row (resolved)

- **Status:** Resolved 2026-12-22.
- **Symptom:** With photos still waiting in the check, the owner scrolls down to another menu section and adds photos. The row says they need an item, but the check card stays above the screen and the page never scrolls to it.
- **Verified cause:** `photo-check.tsx` placed a card (`keepInView`) only when a card was first drawn and when the two flavour photos appeared. New photos queue behind the card on screen (`key={photo.id}` unchanged), so nothing placed it. A card that is new itself (the check was already done) was placed correctly.
- **Solution:** The card is placed again when the number of photos in the check grows (checked plus waiting). Confirming or skipping keeps that number, so the owner's own scrolling is left alone.
- **Regression guard:** `tests/ui/owner/onboarding-photo-check-place.test.tsx`. Browser check at 390 x 844, slow 3G, three runs each: card top at -544 px before, 8 px after.

## The first photo's preparation takes long on a slow phone (partly cut; the download remains)

- **Status:** Partly resolved 2026-12-22. About 30 s remain on slow 3G (400 kbps, 2 s round trip).
- **Symptom:** On the setup wizard's photos step, preparing the first photo takes about a minute on a slow phone. The screen does not freeze.
- **Verified cause:** The AVIF encoder's download, not the encoding. Before the fix, median of three: 33.5 s with files gzipped as the edge sends them, 81 s with a server that sends them uncompressed (the 3.5 MB WebAssembly is 1.13 MB gzipped, about 23 s at 50 KB/s, and about 70 s raw). Before the WebAssembly was asked for, the worker, `encode.js` and the codec script were fetched one after another (about 6 s). Encoding a second photo, with the encoder loaded, took 0.24 s. The browser's CPU throttle did not slow Web Workers in this check, so the encoding was measured at full speed.
- **Solution:** `automatic-compression-worker.ts` carries `encode.js` and the codec script in its own file, so two fetches are gone. After: 29.8 s gzipped, 77.6 s raw. Same codec, settings and uploaded bytes. With eight photos and gzip, the first Confirm waits 0 s before and after (the matching takes longer than the preparation).
- **Not done (each trades something):** start the download at the "Add photos" tap or when the step opens (saves the time the owner spends choosing, but downloads 1.13 MB for owners who then add no photo); serve the WebAssembly Brotli-compressed at the highest level (842 KB, about 5 s less; not how the app is served today); fewer quality trials or a faster encoder setting (changes quality or size).
- **Regression guard:** `tests/unit/owner-photo-worker-bundle.test.ts` (the built worker needs no further script before the WebAssembly).

## The cashier's two Scan buttons were hidden on iPhone (Dec 23)

- **Symptom:** on iPhone (and Firefox) the cashier screen had no "Scan free-item code" and no "Scan a guest's order" button, so a free-item code could not be taken there at all.
- **Verified cause:** `apps/owner/screens/counter/free-code-scan.tsx` showed them only where `BarcodeDetector` exists. The waiter page and the group cart already fell back to the reader worker; the owner app did not.
- **Fix:** `apps/owner/screens/counter/qr-reader.ts`, one reader for both scans: `BarcodeDetector`, else the same worker file as the guest page, fetched on tapping Scan. No header changed: the owner app sends no CSP and no Permissions-Policy.
- **A second fault found on the way (order codes rarely read by the worker):** the guest's codes are dots, and `gold-qr-swarm.js` draws the three corner eyes one dot gap under their seven modules. The worker read a three-line order's code in about 1 of 20 modelled camera frames. The owner app now asks for a 1920 x 1080 camera, sends the middle square of the video (the part on screen) at 720, 1080 or 480 px in turn, and thickens the dark parts of most frames (about 1 frame in 3 reads).
- **Also:** after 8 s with nothing read the screen says how to hold the code and how to go on by hand; opening one scan closes the other (two cameras could be open); closing while the picture was starting left a worker running.
- **Measured** (Chromium without `BarcodeDetector`, a modelled hand-held camera, the code 40 to 80% of the picture, 30 scans each; median / 90th percentile / not read in 10 s; CPU as is, then 4x slower):
  - one line, 202 letters: 0.2 s / 1.5 s / 0, then 0.8 s / 2.3 s / 0
  - three lines, 313 letters: 0.4 s / 1.9 s / 0, then 1.3 s / 3.8 s / 1
  - eight lines, 536 letters: 1.2 s / over 10 s / 5, then 3.5 s / over 10 s / 8
  - 28 lines, 895 letters (the most the guest page draws): 22 of 30 not read, then 28 of 30
- **Order codes redrawn for the camera (Dec 23, `gold-qr-swarm.js`, values starting `NXO` only):** error level M instead of H, a half-pixel dot gap where a module is under 4 px, the logo and its cleared box at 90%. Same measurement after it (four CPUs shared with other work): three lines 0.2 s / 1.7 s / 0, then 0.9 s / 2.5 s / 0; eight lines 0.7 s / 2.1 s / 0, then 2.5 s / 5.7 s / 0; 28 lines 1.2 s / over 10 s / 4, then 3.0 s / over 10 s / 7. Other codes (share, Wi-Fi, free item, friends' cart) draw pixel for pixel as before. Corner eyes at their true size were tried and rejected: the worker read far fewer modelled frames with them.
- **Open:** the densest order code (28 lines) still fails some scans, mostly with the code small in the picture; the staff take it from the guest's screen. The waiter page still sends the worker 640 px frames as drawn: thickening every other frame would read short codes about three times as often per frame (not done).
- **Regression guard:** `tests/unit/owner-qr-reader.test.ts` (runs the worker file itself, on a code drawn as the guest's dots).
- **Not checked yet:** a real iPhone.

## Number boxes lost Arabic digits and decimal commas (resolved 2026-12-24)

- **Symptom:** a price typed "12,50" was saved as 1250; Arabic digits in tax, service, delivery fee, offer minimum and service price disappeared, and the empty value then meant "no charge" or "every order". Percents such as 1.1 were refused.
- **Cause:** each box stripped characters its own way while typing. The percent check compared `value * 100` exactly (1.1 * 100 is 110.00000000000001).
- **Fix:** `apps/owner/number-text.ts` is the one rule: a box keeps what is typed, and the text is read as a number only when it is used; unclear text shows an error and is never saved as another number or as "none". `hasTwoDecimals` in `domain/order-charges.ts` compares with a tolerance.
- **Regression guard:** `tests/unit/owner-number-text.test.ts`, `tests/ui/owner/editor-number-boxes.test.tsx`, `tests/unit/order-charges.test.ts` (every two-decimal percent).

## Browser back left Products without asking about unsaved typing (resolved 2026-12-24)

- **Cause:** nothing guarded leaving. A first fix listened for `popstate` in the capture phase, but on `window` the browser runs these listeners in the order they were added, so the router moved first.
- **Fix:** `apps/owner/history-first.ts` adds its listener before the router mounts (`main.tsx` imports it first); `leave-guard.tsx` uses it. Keep that import first.
- **Regression guard:** `tests/ui/owner/leave-guard.test.ts`. Back, forward, a link, Stay and Leave were also checked in Chromium.
