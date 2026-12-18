# NexTap business owner and staff screens

This document records owner-confirmed UX and functional boundaries from the interactive grill. It covers the business owner and their collaborators, NexTap staff, and the customer-facing profile/catalog flows the editors preview. It is a screen and behavior specification, not an implementation claim or a replacement for product contracts.

## Summary

Business owners and collaborators edit granted content on existing pages. Their editor is the actual customer-facing profile preview with contextual Edit/Add controls. Private changes auto-save, remain private until the owner publishes the whole page, and use the same renderer as publication. Owners can hide/reorder existing sections and manage content inside assigned modules; they cannot create or delete profile pages/sections, hide a whole page, create palettes or change brand colors (T3/T4 owners may only pick a curated staff palette), issue physical cards, or change public slugs. Tracking selections and reports are per branch/page, with a combined per-page tier cap across supported actions and catalog items: T1=3, T2=10, T3=25, T4=80.

NexTap staff have a broader, capability-gated dashboard for business/branch/page structure, templates and brand settings, physical cards, manufacturing, grants, audit, support/recovery, and slug changes. The staff and owner interfaces share the profile renderer but show different controls according to server-returned authority.

The mobile owner shell has four grouped destinations: Pages, Quick Actions, Analytics, and Management. Pages contains Profile, Overview, Catalog, and other assigned pages. Quick Actions includes schedule, announcements, and direct edits. Management contains collaborators, Plan & usage, Media, Leads, and URL request. The owner editor keeps the preview in view and uses dismissible bottom sheets. Staff desktop editing uses a left business/branch/page rail, central profile preview, and contextual right inspector.

## Terms

- **Owner:** A business user whose access comes from NexTap staff and is narrower than staff authority. **Avoid:** “staff admin,” “super admin.”
- **Business staff/collaborator:** A person invited by the owner and restricted to explicitly granted pages and capabilities. **Avoid:** “NexTap staff.”
- **NexTap staff:** An internal user with capabilities granted by NexTap administrators. “Staff” in the owner experience means business staff, not NexTap staff. **Avoid:** using “staff” alone where the actor is ambiguous.
- **Page:** An existing public profile page, such as a main or branch page, with stable identity and URL. **Avoid:** “section” or “module.”
- **Section:** An existing content block within a page. Owners may edit, hide/show, and reorder granted sections; they cannot create or delete profile sections. **Avoid:** “page” or “module.”
- **Module:** A capability-scoped feature assigned to a page, such as Catalog, Gallery, FAQ, Testimonials, or Wi-Fi leads. **Avoid:** using it as a synonym for “section” or “page.”
- **Selected business/branch:** The business/location currently in view. Drafts, analytics, leads, schedules, and catalog data stay attached to this context. **Avoid:** “global view.”
- **Draft:** A privately saved page revision customers cannot see until publication completes. **Avoid:** implying that autosave makes it public.
- **Published version:** The verified customer-facing page. A failed publication leaves the prior version active. **Avoid:** calling an unverified candidate live.
- **Profile QR:** A reusable PNG/SVG QR for the published business profile URL (`/b/{slug}`, one per page), drawn in the business's staff-set QR look. It is separate from a Wi-Fi network QR and physical NexTap card provisioning. **Avoid:** treating profile, Wi-Fi, and card QR codes as interchangeable.

## Why

The owner’s goal is to let a business owner and their team manage the parts of an existing NexTap profile they are allowed to control, easily on mobile, with the customer-visible result present while they work. The staff dashboard is the business/profile factory and internal operations surface. The public QR/NFC destination and page identities remain stable and under NexTap staff control.

The supplied CMS inspiration suggests useful structure: business/workspace context, content navigation, sortable rows, inline fields, visibility states, and clear publish status. The supplied dark CMS screenshot is the closest interaction reference. Inspo archive results were mostly marketing/product pages rather than admin screens, so their compositions are secondary context rather than screen requirements.

## Locked decisions

Ratings use the grill axes: user experience, technical correctness, risk, and recurring cost. A dash means the axis did not apply or was unrated. Later explicit answers supersede earlier selections where noted.

### Q13 — Branch-specific Analytics

**Decision: Analytics follows the selected branch/page.** Owners and staff see which branch the report describes; an All branches/business rollup appears only when the caller has the required business-wide access. Owners can choose supported profile actions and catalog products to track for each branch independently. The combined selection limit is T1=3, T2=10, T3=25, T4=80 per branch/page. Keep the 7/30-day range, daily trend, and downloadable summary. Tracking configuration and reports are separate from individual Wi-Fi leads.

**Why the other options lost:** A business-wide-only view hides the branch context the user wants. A branch view that quietly mixes in unassigned or all-branch values would be misleading; show clear loading, unavailable, and empty states when a selected-branch summary is not ready.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Show a selected-branch summary and make branch context explicit.** | good | mixed | mixed | — |
| B. Show business-wide totals regardless of the selected branch. | poor | good | good | — |
| C. Show branch metrics only when ready and label unavailable values clearly. | mixed | good | good | — |

### Q52 and Q62 — Individual leads and Analytics

**Decision:** Leads is a private, permission-scoped screen for the owner and specifically authorized NexTap staff. Add search, delete and CSV export. Keep Leads separate from aggregate Analytics; Analytics is also downloadable.

**Why the other options lost:** B makes leads hard to find, search, delete, and export; C prevents owners from managing individual submissions and does not fulfill the requested Leads screen.

| Option (Q52) | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Private Leads screen with access scope, search, export and delete.** | good | good | good | — |
| B. Send each lead to the owner with no in-app list. | mixed | mixed | mixed | — |
| C. Show aggregate lead counts only. | poor | good | good | — |

| Option (Q62) | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Separate permission-scoped Leads screen; Analytics remains aggregate-only.** | good | good | good | — |
| B. Put individual leads inside Analytics. | mixed | mixed | mixed | — |
| C. Send leads only to an external CRM. | mixed | mixed | mixed | — |

### Q54 and Q70 — Lead retention and export range

**Decision: keep leads for seven days by default, allow shorter retention but never longer, and automatically delete expired records.** CSV export has a Last 7 days shortcut and a date picker for a day/custom range; the range cannot exceed retained data.

**Why the other options lost:** Indefinite retention conflicts with the user's explicit maximum; a fixed shorter period removes a useful owner choice. The later seven-day maximum supersedes any earlier suggestion that retention could be longer.

| Option (Q54) | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Bounded retention with automatic expiry and earlier owner deletion/export.** | good | good | good | — |
| B. Keep all leads until manually deleted. | mixed | poor | poor | — |
| C. Use an unchangeable short fixed period. | mixed | good | good | — |

| Option (Q70) | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Seven days by default, optional shorter retention, automatic expiry.** | good | good | good | — |
| B. Indefinite retention until manual deletion. | mixed | mixed | poor | — |
| C. Seven-day default with longer configurable maximum. | mixed | mixed | mixed | — |

### Q56 and Q65 — Lead access and branch scope

**Decision:** Each lead belongs to the selected branch. Owners see that branch by default; All branches requires business-wide lead access. Named NexTap staff roles with explicit business-scoped capability may inspect/export; reads and exports are audited.

**Why the other options lost:** Unrestricted staff access is broader than necessary; denying all staff access prevents authorized support. Combining branches by default hides the selected branch context, while a business-wide unscoped list loses attribution.

| Option (Q56) | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Named roles with business-scoped access; audit reads/exports.** | good | good | good | — |
| B. Every active NexTap staff member can inspect every business. | mixed | poor | poor | — |
| C. NexTap staff cannot inspect leads. | mixed | good | good | — |

| Option (Q65) | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Associate leads with a branch and show selected branch by default.** | good | good | good | — |
| B. Combine all branches by default. | mixed | good | mixed | — |
| C. Keep leads business-wide without branch identity. | mixed | mixed | poor | — |

### Q68 and Q71 — Consent UI and promotional use

The early Q68 choice was superseded by the user’s later explicit direction. **Do not add consent/opt-in UI to the Wi-Fi flow.** The seven-day rule is settled separately by Q70. This screen specification does not infer any downstream use policy for submitted details.

**Why the earlier options are not carried forward:** The user explicitly rejected any consent-related screen controls, including unchecked optional boxes. Do not implement any of the early A/B/C consent UI variants. The earlier C retention implication is also superseded by the separate seven-day maximum.

| Option (Q68, earlier choice; superseded) | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| A. Separate optional opt-in and delete/correction route. | good | good | good | — |
| B. Optional box but no correction/deletion route. | mixed | mixed | mixed | — |
| C. Treat submission as marketing permission and retain until manually deleted. | poor | poor | poor | — |

| Option (Q71) | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| A. Require separate optional marketing opt-in. | good | good | good | — |
| B. Treat Wi-Fi submission alone as marketing permission. | mixed | poor | poor | — |
| C. Use details only for requested Wi-Fi service. | good | good | good | — |
| **User’s final custom decision: omit consent/opt-in controls from these screens; downstream use is outside this UI design.** | — | — | — | — |

### Q69 — Lead-capture entitlement

**Decision: lead capture is governed by its own explicit entitlement.** If unavailable, show a locked setup and Contact NexTap path; do not tie this feature to image quota.

**Why the other options lost:** Availability on every tier has no confirmed entitlement basis; tying lead capture to image quota confuses two unrelated limits.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Gate lead capture with its own entitlement and explain the lock.** | good | good | good | — |
| B. Include it on every tier. | good | mixed | mixed | mixed |
| C. Tie it to image quota. | poor | poor | poor | — |

### Q91 — NexTap staff capability administration

**Decision: a separate Staff access screen, limited to designated NexTap administrators.** Show staff identity status and business/global capabilities. Changes require a reason and are audited.

**Why the other options lost:** Letting any active staff member administer peers is too broad; excluding account management from the dashboard omits the requested capability-gated operational surface.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Capability-gated admin screen with status, scope, reason and audit.** | good | good | good | — |
| B. Any active staff user can alter all other staff. | mixed | poor | poor | — |
| C. Keep all staff provisioning outside the dashboard. | mixed | good | good | — |

### Q102 — Publication unit

**Decision: Publish applies the complete saved page draft atomically.** Show changed sections in the review summary and leave the previous public version active until the new page verifies.

**Why the other options lost:** Publishing only an open section can leave a mixed page revision; publishing automatically on exit removes the owner's deliberate review and publication step.

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Publish the whole page draft atomically.** | good | good | good | — |
| B. Publish only the open section. | mixed | mixed | poor | — |
| C. Publish sections automatically on exit. | poor | poor | poor | — |

## Screen and permission map

### Business owner and business collaborators

| Screen/surface | Functionality and limits |
|---|---|
| Sign in and invitation | Email-first one-time code for invited identities only. Pending, expired, revoked, or unavailable grants get a clear next step; no open self-signup. |
| Business picker | If one business is granted, open it directly. If several, show searchable business logo/name cards. Keep business and branch pinned after selection. |
| Mobile navigation | Four buttons: Pages, Quick Actions, Analytics, Management. Pages contains Profile, Overview, Catalog and other assigned existing pages. Quick Actions contains schedule, announcements and direct edits. Management contains collaborators, Plan & usage, Media, Leads and URL requests. |
| Overview | Default landing screen for selected branch. Show publication/hours status, Edit profile, Quick Actions, recent business-scoped activity, tier/image usage and prioritized actionable Needs attention states. |
| Pages hub and live editor | Customer-facing page is the actual preview. Desktop: collapsible business/branch/page rail, central preview, optional contextual inspector, top publish/status bar. Mobile: preview plus dismissible bottom sheet and reachable draft/publish status that does not obscure the keyboard. Mobile/Desktop preview toggle keeps draft/edit context. |
| Section inspector | Tap existing section to edit fields in contextual sheet/panel. Save privately. Hide/Show is reversible. Hidden sections show an editor-only placeholder and disappear from customer preview/publication. No whole-section delete. |
| Reordering | Focused ordered list with drag handles and Move up/Move down controls; confirm before applying. |
| Bilingual editing | Workspace has persistent English/العربية switch with LTR/RTL. Content editor has separate English/Arabic switch and matching preview direction. Business controls public language switch; show only when enabled and both languages are published. Default labels are bilingual. Small dismissible suggestions can be tapped into fields; owners may add English/Arabic business glossary terms. Suggestions never crowd/replace text. |
| Business identity | Tap header to edit name, category, tagline, logo and cover. Contextual Upload/Recent picker supports crop, preview and accessible text. Owners/business collaborators cannot edit the slug or define colors; T3/T4 business owners may choose an active curated staff palette in Plan & usage. |
| Contact/social actions | Tap block to enable configured links, edit destinations/labels, reorder/hide, validate and preview. Only configured destinations appear publicly. URL remains read-only; owners can request slug change. |
| Branch details | With branch-details capability, edit existing branch display name, address/map, phone, hours and content. Cannot create/delete branches or change identity. Single branch is a quiet label; multiple branches show switcher. New branches default to Africa/Cairo; NexTap staff can configure other zones. |
| Schedule | Combined Weekly hours, Date changes, Announcements screen. Weekly hours use seven-day Open/Closed list, accessible time pickers and Copy hours. Calendar selects one date or range; one setting applies to range with optional per-day exceptions. Use selected branch local time, including DST. |
| Announcements | Status-grouped list, Add, localized message editor, optional start/end, live preview, Draft/Scheduled/Live/Ended states. Private until publication. |
| Profile modules | Gallery, FAQ, Testimonials, Services, Featured items and other assigned modules use a section-specific Add/Edit/Hide/Reorder list. Adds remain inside existing module. Testimonials are business-authored and distinct from external review links. Services/Featured are separate from full Catalog. |
| Catalog preview/Manage items | Preview is the starting point; searchable mobile-card list supports larger catalogs. Owners may add/rename/hide/reorder categories inside existing Catalog. In All, the first two items of each category in chosen list order appear before See more; a chosen category shows all its items, with no See more. Existing item plus opens customer details; owner mode has explicit Edit item state. Empty plus card creates new item; another empty card remains after save. |
| Catalog item editor | Reuse existing Figma customer item window. Fields include image, localized details, quantity/options and business-specific typed fields. Save privately; Publish remains page-wide. Businesses create reusable choice groups/typed fields; staff-assigned business-type presets (`general`, `restaurant`, `clothing`, `pharmacy`, `salon`) supply vocabulary and suggested fields that never replace business-defined fields. No arbitrary HTML/scripts. |
| Offers and availability | Optional structured badge, original/current price, start/end, free-delivery indicator; informational, not checkout promise. Available/Unavailable owner controls; optional Out of stock label. No stock reservation/completed order. Customer cart prepares WhatsApp inquiry and business confirms price/availability. |
| Branch catalogs | Start blank, copy from branch as independent copy, or link shared. Show linked state and Unlink into independent copy. Branch concepts can differ. Show branch overrides in selected-branch preview. |
| Analytics and tracking settings | Branch/page selector remains visible. Show the 7/30-day aggregate report, daily trend, and downloadable summary. A per-branch settings view lets the owner select supported actions and catalog items, shows the combined tier limit and remaining slots, and explains when hidden/deleted catalog items cannot be tracked. Save applies only to the selected branch; server validation is authoritative. All branches/business rollup is available only with the required grant. |
| Leads | Separate permission-scoped screen. Selected branch by default; All branches needs business-wide lead grant. Search, inspect, delete and CSV export. Last 7 days shortcut and custom day/range; data expires after 7 days by default, owner can choose less, never more. No consent UI. |
| Wi-Fi setup/visitor flow | Enter the network name and password or select an open network. Set the visitor fields, order, and required or optional flags. Saving the private draft generates the network QR in the owner’s browser. The customer Quick Action opens the visitor form. The owner chooses the required lead gate or Skip and get Wi-Fi. Skip stores no lead and sends no Worker request. Optional fields remain visible with “(optional)” labels. |
| Wi-Fi success/lead fields | Success popup shows Wi-Fi QR, network name, copyable password and readable connection detail; small contact-correction path. Wi-Fi QR is not business profile QR. Owner adds custom labels with validated short/long text, phone, email, URL/social, number, date, single/multiple choice. No payment credentials/sensitive identifiers. |
| Low-friction lead capture | Prefer a clear value exchange the visitor asked for: Wi-Fi access, appointment/callback request, quote request, event RSVP, or “send me the details” request. Keep each form purpose-specific, start with only the fields needed to complete that request, show optional fields as optional, and let owners preview the visitor flow. Do not add repeated popups, forced newsletter signup, quizzes, rewards, or unrelated fields. Wi-Fi keeps its explicit “Skip and get Wi-Fi” path when the owner allows it. These are recommended patterns; the exact non-Wi-Fi lead modules require product/entitlement contracts before implementation. |
| Lead form completion | Use a compact inline or bottom-sheet form with a visible purpose, short progress-free layout, sensible input types, and a single clear submit action. Preserve entered values on transient failure, prevent duplicate submission, and confirm the requested next step. Do not treat a Wi-Fi submission as marketing permission or add an opt-in control to this flow. |
| Leads inbox usability | Make the selected branch and capture source visible in the list; offer filters for source/form and date, search by submitted field values, an empty state that links to lead setup, and a clear expiry date. Keep export/delete separate from opening a record and show the seven-day retention limit before export. |
| Wi-Fi Worker usage | One small Worker request on submit only; profile view/QR display/password copy are static. Disable submit while pending; exact retries reuse idempotency key. Rate-limit abuse without CAPTCHA on every request. |
| Plan & usage | Overview has a compact tier/image summary. Management → Plan & usage shows the tier, included features, and a circular image meter with used/limit. It uses the primary color below 80%, amber from 80%, and red at or above the cap. At cap, new uploads are blocked; existing media stays available. The Contact sheet links to NexTap support by email and opens WhatsApp with a plan-change message containing the business ID. Only authorized NexTap staff changes entitlements. The image meter shows the fullest page's distinct images, since the limit is per page; gallery, location, product, section and offer photos count; offer stickers and the business logo and cover do not. Page colors (owner decision 2026-12-15, any tier): until the owner's one pick, the page editor and Plan & usage list the active palettes; tapping one opens a morph dialog with a quick demo of the page in it and a "Use these colors" button; after the pick the owner sees the colors and "contact NexTap to change". |
| Media | Dedicated searchable thumbnails, where-used links, quota counts and draft/published/pending-release states, plus contextual picker. Gallery supports crop/reposition/caption/alt/reorder/Hide. Remove placement differs from Delete asset. List uses; block deletion while draft uses remain; published media becomes Pending release until replacement publication/cleanup. Used count drops on draft removal and pending release is separate. |
| Collaborators | Management list shows name, invite status, pages/access. Guided invite selects email, existing pages, delegable capabilities, and reviews scope. Collaborators see only granted pages; read-only has no edit/publish controls. Recent activity lists actor/page/action/time, no draft values. |
| Draft/recovery | Autosave privately after pause. Branch switch waits for pending save; warn on save failure. Revision conflict preserves draft, loads latest, asks owner to reapply affected fields. Offline edits remain local, show Not saved, pause publishing and retry against current revision. Publish entire page atomically. Progress Preparing→Publishing→Verifying→Live. Failure retains draft and prior public page; offer edit/retry/discard/contact. Discard confirms changed sections and restores current public version. Owner history read-only; rollback staff-only. |
| Share profile | One Share screen per page (main page and each branch, only pages the person can open): copy link, device share, print, and profile QR PNG/SVG for the canonical `/b/{slug}` address. The QR is drawn in the owner's browser (no Worker render, no stored file) in the business's QR look, which NexTap staff set (gradient, centre logo, logo size and shape) and owners cannot change; on the owner's phone it forms with the Wi-Fi QR's gold animation, which stays as the on-screen code (same link and logo size as the printed SVG). Share sends the QR as a PNG with the link where the phone can share files, otherwise the link alone. Staff download each page's QR plainly, or all as a ZIP with a CSV. Does not create/assign physical cards. |
| URL/slug | Read-only current URL plus Request URL change with proposed name/reason/status. Only NexTap staff with slug capability can change; no second approval after capability grant. Retain aliases for existing printed QR/NFC URLs. |
| Menu | Separate Menu/Ordering app is future scope, not a current owner destination. Do not show Menu entry or imply available ordering feature. |
| No access | Explain missing grant, show business/account context, offer Contact owner/Contact NexTap. Do not expose ungranted pages or controls. |

### NexTap staff

| Screen/surface | Functionality and limits |
|---|---|
| Staff entry/access | Cloudflare Access plus application capabilities. Designated NexTap administrators manage staff status and business/global capabilities. Capability changes have reason and audit. |
| Business directory | Searchable clean table with small logo, name, status, branch count, owner, template, last update. Mobile cards. Recent businesses and clear identity cues. |
| Business Overview | Opens after selecting business. Publication/schedule state, selected branch activity, recent actions and links. Card status/Assign card shortcut opens the same central card tool filtered to business. |
| Branch/page tree | Business → Branches → Pages; Add branch at business, Add page on branch. Keep breadcrumb/context; drawer on mobile. Staff creates business/branch/page/section. Default timezone Africa/Cairo, staff may set per branch. |
| New business setup | Guided identity/main branch, registered templates, page structure, owner invite, preview and first publication; save progress. |
| Profile factory/templates | Same registered renderer/preview as owner/publication. Staff choose the business palette (`PalettePicker` in the brand editor), shared assets, and the page business-type preset (`BusinessTypeControl`); show affected pages before apply. Per the 2026-12-06 decision a template is the same design with palette tokens; there is no template library or Create template (supersedes Q21/Q23 template-library choices). Owner never sees these controls; the owner's only colour choice is the one pick above, and staff can change it at any time after. |
| Plan tier | Business overview card: staff with `entitlement:manage` assign T1–T4 with a reason; stale revision is rejected and every change is audited. Unassigned tier shows as not set. |
| Color palettes | `/palettes`: list, create, edit, clone and archive curated primary/secondary palettes. Archived palettes stay on existing assignments; changes appear publicly after affected pages republish. |
| Business archive | Reversible administrator-only action in Business overview. Requires reason, revision, and AlertDialog confirmation; hides public pages and suspends owner workspace access without deleting publications. |
| Page lifecycle | Branch/page tree hides archived rows by default, with Show archived. Archive/restore requires reason, revision, and confirmation; main page archive requires an archived business. |
| Cards | Searchable inventory grouped by batch/status; business/branch filter, card assignment history, Assign card. Physical assignment/reassignment/deactivation and tokens are staff-only. |
| Manufacturing | Batch creation wizard, validation, batch status list (queued/generating/ready/failed), manifest downloads and safe retries. Preserve QR/NFC previews and ZIP/CSV exports. |
| Owner grants | Page-scoped owner/collaborator grants only within the acting user’s delegable capability; preview downgrade impact and preserve private content. |
| Slugs | Only staff with slug capability can change. No additional review required once capability granted; show canonical URL and aliases and record mutation. |
| Audit | Searchable read-only log. Do not put mutation controls in the feed. |
| Support/recovery | Separate capability-gated console with target, reason, confirmation and result history. Publication rollback, takedown and failure recovery. |
| Analytics | Inherit business/selected branch; keep the current context visible; provide All branches only when allowed. Use clear unavailable and empty states rather than showing a misleading summary. |
| Staff Leads access | Named roles with business-scoped lead-access capability; audit reads/exports. Not all active staff can view all businesses’ leads. |

### Customer-facing profile/catalog

- Public page, owner preview and staff preview use the same profile renderer.
- Core profile and primary contact actions remain useful without JavaScript.
- Existing Figma item-detail window is preserved. Customer taps plus on an existing item card for quantity/options. Owner in preview uses the same window with explicit Edit item state. A separate empty plus card creates a new item.
- Wi-Fi lead form/confirmation is separate from business-profile QR and physical card flows.
- Cart is a prepared WhatsApp inquiry, not payment, order, reservation, inventory hold or completed transaction.

## Routine choices

Each bullet is one answered routine decision. Custom replies are summarized as constraints.

- **Q1:** Four owner navigation groups: Pages, Quick Actions, Analytics, Management.
- **Q2:** Tap section → contextual mobile sheet with live preview visible.
- **Q3:** Reorder in focused list with drag and explicit Move up/down.
- **Q4:** Private autosave; Publish remains deliberate.
- **Q5:** Hide/Show whole sections; no section deletion.
- **Q6:** Draft stays on original branch; warn only after save failure.
- **Q7:** Conflict preserves draft; review/reapply fields, no broad overwrite.
- **Q8:** Staff selects business first; clean directory and small logo.
- **Q9:** Wide directory shows business/owner/template/status/branch/date metadata.
- **Q10:** Staff lands on business Overview.
- **Q11:** Separate staff operations plus business-specific shortcuts.
- **Q12:** Customer result is already visible live; summary lists changes only.
- **Q14:** Catalog hybrid: preview and searchable Manage items list.
- **Q15:** Pages/Quick Actions/Analytics/Management grouped as user described.
- **Q16:** Owner Analytics: 7/30 days, actions/views/trend, only supported data.
- **Q17:** Guided page/capability collaborator invitation.
- **Q18:** Collaborator list plus Add collaborator.
- **Q19:** Hidden section placeholder is editor-only.
- **Q20:** Business → Branches → Pages tree and creation actions at correct level.
- **Q21:** Staff Brand panel is business-wide; templates per page; library/create control. (Library/create superseded 2026-12-06: one design with palette tokens.)
- **Q22:** Business card shortcut goes to centralized filtered card tool.
- **Q23:** Template creation duplicates or starts from registered sections. (Superseded 2026-12-06: no template creation.)
- **Q24:** Calendar supports one date or date range for schedule changes.
- **Q25:** Mobile Manage items uses cards/search.
- **Q26:** Seven-day weekly hours list, accessible pickers and copy action.
- **Q27:** Range applies one setting with optional per-day exception.
- **Q28:** Announcement list shows lifecycle and preview.
- **Q29:** Staff card inventory is batch/status grouped with search/history.
- **Q30:** Manufacturing wizard, batch statuses and downloads.
- **Q31:** Audit read-only; recovery separate and capability-gated.
- **Q32:** Contextual upload/Recent image picker with crop/preview/alt text.
- **Q33:** Owner can hide public language switch; bilingual defaults and optional common terms.
- **Q34:** Mobile/desktop preview toggle preserves editor state.
- **Q35:** Public language toggle appears only when enabled and both languages are published.
- **Q36:** Optional small writing suggestions.
- **Q40:** Owner can add business-specific glossary terms for suggestions.
- **Q37:** Show tier/image usage with a colored circular ring.
- **Q38:** Warn near the image limit and stop new uploads at the cap.
- **Q39:** Professional WhatsApp/email/phone contact sheet with prefilled context.
- **Q41:** Owner lands on selected-branch Overview with tier summary and Edit profile.
- **Q42:** Staff directory becomes logo-led cards on mobile.
- **Q43:** Count each distinct business image asset once.
- **Q44:** Show published pending-release separately from draft usage.
- **Q45:** Locked tier feature is visible with upgrade contact route, not broken controls.
- **Q46:** Staff Analytics follows selected business/branch; All branches option.
- **Q47:** Staff business setup is guided through page/template/owner/preview.
- **Q48:** Publish progress stages; failure retains draft and old public page.
- **Q49:** Collaborator sees only granted pages and actions.
- **Q50:** Owner can configure Wi-Fi form rows.
- **Q53:** Owner can set custom field labels and supported field types.
- **Q57:** Fields can be required or optional.
- **Q59:** Optional fields remain visible and are marked optional.
- **Q51:** Do not add consent/opt-in controls to the Wi-Fi flow, per final instruction.
- **Q68:** The user's final instruction supersedes the earlier consent choice; downstream use policy is outside this screen design.
- **Q71:** Do not treat the Wi-Fi form as an opt-in or add a marketing control here.
- **Q52:** Leads has a separate permission-scoped downloadable CSV.
- **Q62:** Analytics has a separate downloadable CSV.
- **Q64:** Exports include the selected scope and date range.
- **Q55:** Wi-Fi success shows the configured network QR and name.
- **Q66:** Wi-Fi success includes copy-password and a contact-correction path.
- **Q58:** Wi-Fi is owner-named profile section or Quick Action icon.
- **Q60:** Only submitting the form invokes a Worker request.
- **Q63:** Submission is idempotent on retry and does not use routine CAPTCHA.
- **Q61:** Owner chooses required form or explicit skip path.
- **Q67:** Owners may choose a retention period shorter than seven days.
- **Q70:** Seven days is the default and maximum; expired leads auto-delete.
- **Q72:** Catalog editing starts from the live preview and supports a management list.
- **Q73:** First two catalog recommendations follow owner order.
- **Q74:** Industry presets are optional.
- **Q77:** Custom catalog options are reusable.
- **Q79:** Businesses can define typed custom catalog fields.
- **Q81:** Custom catalog fields remain business-specific.
- **Q75:** A branch catalog can start blank or copy another branch independently.
- **Q76:** Branch catalogs can link to shared content and unlink into an independent copy.
- **Q78:** Preserve the existing customer-facing item detail window.
- **Q80:** Existing item plus opens the item editor in owner preview.
- **Q82:** Empty plus creates an item and leaves another empty add card available.
- **Q83:** Owners can manage categories inside assigned Catalog, not create profile sections/pages.
- **Q84:** Manual Available/Unavailable with optional Out-of-stock label, no inventory hold.
- **Q85:** Owners and business staff cannot change the public slug; they can request a change.
- **Q88:** Only NexTap staff with the slug capability may change it.
- **Q90:** No additional review is required after that staff capability is granted.
- **Q86:** Quick action block edits configured contacts/social links and ordering.
- **Q87:** NexTap staff applies tier changes after owner contacts.
- **Q89:** Whole-page hide/availability remains staff-controlled.
- **Q91:** Staff accounts managed by designated NexTap administrators only.
- **Q92:** No-access screen gives recovery route without data leakage.
- **Q93:** Activity feed shows actor/page/action/time, not content values.
- **Q94:** Invitation-only email OTP.
- **Q95:** Overview shows actionable attention states only.
- **Q96:** Offline edits are retained locally; cannot publish until saved/reconciled.
- **Q97:** Separate Menu app is future scope, excluded now.
- **Q98:** Repeatable modules use lists suited to their content type.
- **Q100:** Testimonials are separate from external review links.
- **Q99:** Admin workspace has full Arabic RTL/English LTR preference.
- **Q101:** Services/Featured modules stay separate from Catalog.
- **Q103:** Provide a dedicated Media screen.
- **Q104:** Gallery images support crop/reposition, caption, alt text, ordering and visibility.
- **Q105:** Distinguish removing an image placement from deleting a shared asset; prevent unsafe deletion.
- **Q106:** Discard draft with changed-section confirmation.
- **Q107:** Owner history read-only; rollback staff-only.
- **Q108:** Publish failure offers edit/retry/discard/contact and retains draft.
- **Q109:** Desktop uses an adaptive three-pane editor.
- **Q110:** Mobile uses a contextual sheet while keeping preview context.
- **Q111:** Preview and publication share a renderer; controls follow effective capabilities.
- **Q112:** Schedules use the selected branch timezone.
- **Q114:** New branches default to Africa/Cairo; staff may set another supported timezone.
- **Q113:** Authorized owner can update existing branch public details; cannot create/delete/rename branch identity.
- **Q115:** Share using prepared profile QR PNG/SVG asset, not per-tap generation.
- **Q116:** Multi-business users get a searchable business picker.
- **Q117:** A single-branch user sees a non-interactive branch context label.

## Verified facts

- Project source of product behavior: docs/specs/NEXTAP_LANDING_DELIVERY_AND_SUPABASE_EXIT_PRD.md, docs/specs/USER_ADMIN_STORIES.md, docs/REBUILD_EXECUTION_PLAN.md, and the relevant detailed specifications.
- Owner contract describes private drafts, expected revisions, invited identities, page/module-scoped grants, explicit publication, and retaining the prior public version until replacement verifies.
- Existing Catalog story is a visitor inquiry/WhatsApp handoff, not payment/order/inventory reservation. Hidden products/prices must not be exposed.
- Existing Figma file has Business Landing Page frames at 390px width and v0.2 product-card/catalog frames. The owner confirmed the product-detail window already exists; the metadata inspection did not inspect the modal itself. Inspect its exact frame before changing it.
- Inspo archive results were mostly marketing/product pages rather than admin screens. The supplied dark CMS screenshot and app references are the stronger composition references.
- Grill session recorded Finish after all currently presented questions were answered.

## Risks

- **Analytics acceptance:** GA4 was dropped on 2026-12-13; NexTap's own tap counter (Analytics Engine, nightly totals in D1) replaced it, and since 2026-12-15 it runs only on tier 3 and 4 pages, counting every button and item. Report delay (next morning), cost and consent behaviour are proven on staging in Phase 3 task 9, not here.
- **Wi-Fi lead implementation:** The approved contract requires branch-scoped storage, entitlement checks, one idempotent Worker operation on submit only, skip without a request, bounded fields, audited authorized access, export/delete, and automatic retention capped at seven days. These are Phase 1 service/API/data responsibilities; corresponding setup, visitor form, and Leads inbox journeys are Phase 2 UI work.
- **Additional lead patterns:** Appointment/callback, quote request, event RSVP and details-request forms are UX recommendations only. Add them only after their module, entitlement, retention, and access contracts are approved.
- **Worker quota:** Cloudflare documents 100,000 inbound Worker requests/day on Workers Free; a lead submission uses one request. Keep profile/QR/password display static and invoke Worker only on actual submission. Sources: https://developers.cloudflare.com/workers/platform/pricing/ and https://developers.cloudflare.com/workers/platform/limits/.
- **Consent/downstream use:** The user explicitly excluded consent UI and said downstream use would be handled by the business/NexTap. These screens do not define that policy.
- **Slug boundary:** Owner request, capability-authorized staff edit, and retained aliases must align with stable-URL security contracts.
- **Image allowance:** Keep draft usage and published Pending release distinct so quota/remaining values do not mislead.
- **Tier data:** Lead entitlement and image maximum require verified source data; do not infer one from the other.
- **Timezone:** Cairo default plus staff-configured other zones requires DST boundary handling.
- **QR lifecycle:** Profile share QR, Wi-Fi QR, and card manufacturing QR/NFC are different assets/flows.

## Deferred

- Separate Menu/Ordering application and /b/{slug}/menu are future scope and absent from current owner workspace; reopen when its product scope and application boundary are separately approved.
- Non-Wi-Fi lead modules (appointment/callback, quote, RSVP, or details request) remain outside the approved product/API scope. The low-friction patterns above are recommendations only.
- Downstream use of lead details outside the form/Leads screens; reopen only with an explicit product and privacy decision. This document deliberately does not decide it.
- HTML prototype; no HTML artifact was requested in the completed grill. Reopen if the owner requests an interactive prototype.

## Open threads

No grill questions remain unanswered. Approved service contracts are Phase 1 work and the corresponding interfaces are Phase 2 work under [the rebuild plan](REBUILD_EXECUTION_PLAN.md). Risks above identify validation and staging gates, not unresolved product scope.
