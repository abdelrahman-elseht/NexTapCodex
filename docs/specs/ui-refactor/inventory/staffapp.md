# Audit report: NexTap STAFF app (area S, folder `staffapp`)

Scope: `apps/staff/` in `uiux`. Read-only audit. No app code was changed. Facts only, no fixes proposed.

Picture folder root: `audit/staffapp/shots/<spec>/`
Each picture has a matching `.txt` dump of the visible page text (use it to read exact words).
Specs: `audit/staffapp/s01-directory.spec.ts` to `s13-url-audit-recovery-analytics.spec.ts`.

How it was checked:
- Browser runs (Playwright, iPhone 13 project, local Worker at 127.0.0.1:8787). Identities: `test-admin` (administrator) and `test-auditor` (auditor, only `biz-test-001`).
- Other roles (publisher, editor, inventory) were NOT tested in the browser. Changing `test-auditor` to those roles was not done.
- Last full run state: s01 3/3, s02 2/2, s03 2/2, s04 3/3, s05 3/3, s06 2/2, s07 2/2, s08 2/2 (after fixes), s09 2/2, s10 3/3, s11 2/2, s12 2/2, s13 3/3 pass. "Pass" means the steps ran; it does not mean the app is right.
- Pictures I looked at: directory 1280 EN, 390 EN, 390 AR, auditor refused create; create-business slug-taken and delivery-unconfirmed; overview 1280 EN; settings brand-saved 390; archive dialog 390; profile publish-failed 390; staff access 1280 EN; palettes not viewed (text read). For all other screens I read the text dump and the spec's result, not the picture. Each finding below says which evidence it uses.

---

## Shell (all staff screens)

**For:** A staff member who manages businesses, pages, cards and access.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Sidebar: Workspace (Business directory, Overview, Branches & pages, Profile factory) | Moves between screens | Same app | Business links hidden until a business is picked | Main |
| Sidebar: Operations (Owner grants, Media, Schedules & publish, Analytics, Leads) | Moves between screens | Same app | Needs a business in the URL | Main |
| Sidebar: Administration (Cards, Manufacturing, URL review, Audit log, Support & recovery, Color palettes, Staff access, Settings) | Moves between screens | Same app | Settings needs a business; Staff access is admin-only in the screen | Main / second |
| Toggle Sidebar (icon) | Opens/closes sidebar | Local | Always | Second |
| Actions (Ctrl K) | Command list: Open business directory, Create business, Business overview, Open profile factory, Contact NexTap support | `mailto:support@nextap.com` for support | Always | Second |
| Help (sidebar bottom) | Support mail link | mailto | Always | Rare |
| العربية / English toggle | Switches language and direction | Saved in localStorage `nextap-staff-locale` | Always | Second |

**States**

| State | How it happens | Words (EN / AR) | What can be done | Picture |
|---|---|---|---|---|
| Unknown route, e.g. `/no-such-page` | Wrong URL | "This staff page is not available." / "Return to workspace" | Return to workspace | `s13.../22-unknown-route-en-390.png` |
| Unknown operation, e.g. `/business/<id>/not-a-real-screen` | Wrong URL | "Operation not available" | None | `s13.../21-unknown-operation-en-390.png` |
| No business in URL, `/business/` | Wrong URL | Read `s13.../23-no-business-in-url-en-390.txt` | Directory | `s13.../23-no-business-in-url-en-390.png` |

**What happens by itself:** Language and direction are stored and applied to `<html>`.

**Findings**

- S1 (LAYOUT, low) Sidebar background stops at 800 px in full-page 1280 pictures (seen in `s09.../01-normal-en-1280.png`). Looks like a capture artifact; not checked in a live browser window.
- S2 (WORDS, low) Icon-only "Toggle Sidebar" label is English in Arabic mode (code: aria label). Not seen on screen.
- S3 (MISSING, low) Help only opens a mail link to a generic support address. No help inside the app for staff (no page for "how to").

---

## 1. Business directory (`/`)

**For:** Find a business the staff member can see, or create a new one.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Search businesses (`#staff-business-search`) | Filters the list | Local | Always | Main |
| Show archived businesses (checkbox) | Adds archived businesses to the list | Local | Always | Second |
| Business table (desktop) / list (mobile) | Name, owner email, Status, Branches, Last updated | Click a row → business overview | Always | Main |
| Rows per page, pager | Paging | Local | Table only | Second |
| New business (button) | Scrolls down to the create form | Same screen | Always | Main |
| Create form: Business name | Name | Saved on submit | Always | Main |
| Image plan (Tier 1–4 radios) | Sets plan tier | Saved on submit | Always, default Tier 1 | Main |
| Business type (select) | Preset catalog type; required when the page is created | Saved on submit | Always | Main |
| Page title, Page slug | Main page | Saved on submit | Always | Main |
| Business timezone (free text, default Africa/Cairo) | Time zone | Saved on submit | Always | Second |
| Owner email (optional) | Sends owner invitation after page creation | Invitation | Always | Main |
| Create business and page (button) | Creates business, main page, optional invitation | Server | Disabled until form is filled | Main |

**States**

| State | How it happens | Words (EN / AR) | What can be done | Picture |
|---|---|---|---|---|
| Normal, many businesses | Data exists | Table "Businesses", "1–10 of 24" | Search, open a row, create | `s01.../01-normal-en-1280.png`, `02-normal-en-390.png`, `03-normal-ar-390.png` |
| Search no result | Type text not found | Read `s01.../04-search-no-result-ar-390.txt` | Clear | `s01.../04-search-no-result-ar-390.png` |
| Archived shown | Checkbox on | Archived status | Open | `s01.../05-archived-shown-ar-390.png` |
| Long name | Long business name | Name cut with "..." on desktop; cut without ellipsis on mobile | Open | `s01.../06-long-name-en-1280.png`, `07-long-name-en-390.png` |
| Loading | Slow response | Skeleton | Wait | `s01.../08-loading-en-390.png` |
| Failed | Server error | "The staff service is not available right now. Try again in a moment." / Retry | Retry | `s01.../09-failed-ar-390.png` (Arabic error text in red, Retry "إعادة المحاولة") |
| Empty, no business | None visible to user | Read `s01.../11-empty-no-business-en-390.txt` | Create (form) | `s01.../11-empty-no-business-en-390.png` |
| Auditor list | auditor sees only `biz-test-001` | One row | Open | `s01.../12-auditor-list-en-390.png` |
| Auditor create refused | Auditor fills the whole form and submits | Raw word "forbidden" under the form | Nothing | `s01.../13-auditor-create-refused-en-390.png` (seen) |
| Create: slug taken or invalid | Page slug already used | "That page address is taken or not valid. Choose another address and try again." | Retry main page | `s02.../05-slug-taken-en-390.png` (seen) |
| Create: invalid owner email | Bad email | "Enter a valid owner email address." | Fix | `s02.../02-invalid-owner-email-en-390.png`, `06-...` |
| Create: saving | In progress | "Setting up…" | Wait | `s02.../03-saving-en-390.png`, `07-saving-en-390.png` |
| Create: created, no email | Success without owner email | "Business and main page created." then "Setup complete"; form cleared after reload | New business | `s02.../03-created-no-email-en-390.png`, `04-after-complete-reload-en-390.png` |
| Create: created with invitation, delivery unconfirmed | Owner email given; local env | "Business and page created; the invitation is recorded, but email delivery is unconfirmed. Retry to send it." | Retry owner invitation (form stays locked) | `s02.../08-created-delivery-unconfirmed-en-390.png` (seen) |
| Create: invitation failed | Invitation step fails | "Business and main page created, but the owner invitation could not be completed. Retry to finish the invitation." | Retry | `s02.../09-invitation-retry-failed-en-390.png` |
| Create: resumed after reload | Reload while setup is open | Form resumes from session storage | Retry | `s02.../10-resumed-after-reload-en-390.png`, `11-retry-result-en-390.png` |
| Create: type chosen | Business type changes | "Its catalog and cart start at Tier N." / "This type has no catalog and no cart, so it starts on Tier 1." | Pick tier | `s02.../01-type-chosen-suggests-tier-en-390.png` |

**What happens by itself:** Setup state is kept in session storage. The form stays locked after a partial create. Invitation and main page are created in steps, and a second click retries only the failed step.

**Findings**

- S4 (MISLEADING / BUG, high) A failed main page leaves a business with no page. Evidence: slug-taken run created "Morning Bun again…" then showed "Retry main page". The business is in the directory with Branches 0 (see `s01.../01-normal-en-1280.png` rows). No page is shown and the form cannot start a new business until the retry works.
- S5 (FEEDBACK / MISSING, high) With an owner email, local delivery never confirms. Result: "email delivery is unconfirmed", the form is locked on "Retry owner invitation", and a retry gives the same message. The staff member cannot create another business from this form. Evidence: `s02.../08` and `s02.../11`. (Local env may differ from production; the lock itself is in the UI code.)
- S6 (CROWDED / COMPETING, high) At 1280 the business table and the full create form are on one long screen. The "New business" button only scrolls down to the form. Evidence: `s01.../01-normal-en-1280.png`.
- S7 (FEEDBACK, medium) "Create business and page" is greyed out with an empty form. No line says what is missing. Evidence: `s01.../01-normal-en-1280.png`.
- S8 (LAYOUT, medium) At 390 the search box and the long business name run past the card edge. In Arabic the list is cut at the left edge (name "…k Branch Number Two Cafe…"). Evidence: `s01.../02-normal-en-390.png`, `03-normal-ar-390.png`.
- S9 (WORDS, medium) Same thing called two names: "Image plan" here, "Plan tier" in Settings. Business type shows "Choose a type" with no hint when empty.
- S10 (BUG, medium) Auditor sees the full create form with no sign it is not allowed. After filling all fields, the raw word "forbidden" appears under the form. Evidence: `s01.../13-auditor-create-refused-en-390.png` (seen).
- S11 (WORDS, medium) Error text for unknown errors is the raw server message (code reading: `failed()` falls back to `error.message`).
- S12 (LAYOUT, low) Owner email shows the email in the list under each name; the name shows random IDs in test data (not a product issue).

---

## 2. Business overview (`/business/:businessId`)

**For:** One business at a glance: status, pages, brand, QR, plan, name, archive.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Show archived pages (checkbox, above the title) | Shows archived pages in the list | Local | Always | Second |
| Refresh | Reloads data | Local | Always | Second |
| Business status card: Business, Status, Plan, Pages, Recent activity (top 5) | Read-only facts | Local | Always | Main |
| Unpublished changes (line inside status card) | Lists pages with unpublished drafts | Local | When any page has unpublished changes | Main |
| Branches & pages card (title, kind, `/slug`, availability, schedules count, Open profile) | Page list | Open profile → profile factory | Always | Main |
| Business brand, QR, Plan tier, Business details, Danger zone | Same controls as Settings (see section 4) | As in section 4 | Always | Main (duplicate) |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Normal | Business with one main page | "Business overview", "Selected business: <name>" | See above | `s03.../01-normal-en-1280.png` (seen), `02-normal-en-390.png`, `03-normal-ar-390.png` |
| Unpublished changes | Draft newer than publish | "Unpublished changes: <titles>" | Open profile | `s03.../04-unpublished-changes-ar-390.png` |
| No pages | Business with no page | Read `s03.../05-no-page-en-390.txt` | None on this screen | `s03.../05-no-page-en-390.png` |
| Hidden / archived page | Page archived | Hidden unless checkbox on | Show archived | `s03.../06-…`, `07-show-archived-pages-en-390.png` |
| Not found | Unknown business ID | Read `s03.../08-not-found-en-390.txt` | None | `s03.../08-not-found-en-390.png` |
| No business picked | `/business/` path with no ID | Read text | Directory | `s03.../09-no-business-picked-en-390.png`, `10-…-en-1280.png` |

**Findings**

- S13 (DUPLICATE, high) Overview repeats the full Settings content: brand, QR, plan tier, business details, danger zone. Evidence: `s03.../01-normal-en-1280.png` (seen), and Settings screen.
- S14 (MISSING, high) "No pages" state has no action to create the main page. Only the directory create form does that (code reading; text in `s03.../05-no-page-en-390.txt`).
- S15 (MISLEADING, medium) Overview shows "Selected business: <name>" but the business is picked from the URL, not from a selector. (code reading)
- S16 (CROWDED, medium) The whole page is about 2800 px tall at 1280 with 6 cards (picture is 1280x2795). Evidence: `s03.../01-normal-en-1280.png`.
- S17 (FEEDBACK, low) Business status "Recent activity" shows raw verb-like labels: "Leads access given", "Section edited". Evidence: same picture.

---

## 3. Branches & pages (`/business/:id/branches`)

**For:** See the page tree and add a branch, set branch time zone, archive or restore a branch or page.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Tree of pages: title, kind badge, availability, `/slug` | Read-only tree | Open → profile factory | Always | Main |
| Open | Opens the page | Profile factory | Always | Main |
| Archive / Restore (per row, not main page while business active) | Archives a page | Server, with reason | Per row | Second |
| Branch timezone field + Save timezone | Sets the IANA zone for that branch | Saved to branch page | Per branch | Second |
| Add branch: Parent page (select), Page title, Slug, Registered template ("Default profile" only), Create branch | Creates a branch | Server | Always | Main |
| Show archived (checkbox) | Shows archived pages | Local | Always | Second |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Normal (EN 1280, 390; AR 390) | Business with main page + branch | "Branches & pages", "Branch and page tree" | See above | `s07.../01-tree-en-1280.png`, `02-tree-en-390.png`, `03-tree-ar-390.png` |
| Parent options open | Click parent select | Main pages only; each option "<title> · <pageId>" | Pick | `s07.../05-parent-options-open-en-390.png` |
| Branch created | Create | "Branch “…” created." | — | `s07.../07-branch-created-en-390.png` |
| Timezone invalid | Enter bad zone | No clear message seen in text dump | Retry | `s07.../07-timezone-invalid-en-390.png` (text: Use an IANA zone such as Africa/Cairo.) |
| Timezone saved | Save | Help text changes to "Timezone belongs to each branch page. New branches default to Africa/Cairo." | — | `s07.../08-timezone-saved-en-390.png` |
| Archive dialog | Archive a branch | "Archive this page?" + reason | Confirm / Cancel | `s07.../09-archive-branch-dialog-empty-reason-en-390.png` |
| Archived | After confirm | Branch shows only with "Show archived" | Restore | `s07.../10-branch-archived-en-390.png` |
| Empty business | New business, no pages | "No pages" / "Add the main page first." | Create main page elsewhere | `s07.../12-branches-empty-en-390.png` |
| Auditor add refused | Auditor submits branch | Refused by server | — | `s07.../13-auditor-branches-en-390.png` |

**Findings**

- S18 (WORDS, medium) Tree shows raw page kind codes ("branch", "main") and raw availability codes ("available") next to translated labels. Evidence: `s07.../02-tree-en-390.txt` ("Morning Bun Branch … branch").
- S19 (LAYOUT / MISLEADING, low) Timezone invalid case: the text dump shows no error line for "Mars/Base". Evidence: `s07.../07-timezone-invalid-en-390.txt`. Not confirmed in picture.
- S20 (COMPETING, medium) Add branch form sits below the tree; the parent select shows raw ID per option.
- S21 (MISSING, medium) No way to create the main page from this screen when none exists (see S14).

---

## 4. Business settings (`/business/:id/settings`) and lifecycle

**For:** Brand (template, palette, logo, cover), Profile QR, Plan tier, business name, archive/restore.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Page template select (Classic + 4 groups, ~30 templates) | Picks a template | Save brand settings | Always | Main |
| Profile palette (radios, 4 options shown) | Picks colours | Save brand settings | Disabled when a template is picked ("The template's colours are used") | Main |
| Logo / Cover photo selects (None + uploaded photos labelled "<page> · WxH · date") | Picks photos | Save brand settings | Always | Second |
| Save brand settings | Saves brand | Server | Enabled when changed | Main |
| Profile QR card: colours, direction, centre logo, logo size, shape, Save QR look, Back to default look, Download all (ZIP + CSV), per-page SVG and PNG | QR look and downloads | Server; downloads | Always (lazy loaded) | Second |
| Plan tier card (Tier 1–4 cards, Reason, Update plan) | Changes plan | Server; republishes live pages | Hidden when business archived | Main |
| Business details (Business name, Reason for change, Save name) | Renames | Server; audited | Always | Second |
| Danger zone: Archive business / Restore business | Archives or restores | Server | Always | Rare |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Normal EN 1280 and 390, AR 390 | Business loaded | Section titles above | See above | `s04.../01-settings-normal-en-1280.png`, `02-settings-normal-en-390.png`, `03-settings-normal-ar-390.png` |
| Palette changed | Pick another | Save enabled | Save | `s04.../04-brand-palette-changed-en-390.png` |
| Brand saved | Save | "Brand saved. Guests see the change after the owner's next publish." | — | `s04.../05-brand-saved-en-390.png` (seen) |
| Template chosen / saved | Pick template | Palette disabled | Save | `s04.../06-…`, `07-template-saved-en-390.png` |
| Stale brand save | Other edit happened | "This changed since it was loaded. Refresh, check the latest version and try again." | Refresh | `s04.../08-brand-stale-save-en-390.png` |
| Auditor brand save | auditor | Refused; nothing written | — | `s04.../09-auditor-settings-en-390.png`, `10-auditor-save-refused-en-390.png` |
| Rename dialog | Change name + reason | "Confirm business name change?" + "The change and its reason will be audited." | Confirm / Cancel | `s04.../12-rename-dialog-en-390.png` |
| Renamed | Confirm | "Business details updated." | — | `s04.../13-renamed-en-390.png` |
| Archive dialog, no reason | Click Archive | "Archive this business?" + "All pages will become unavailable publicly." + "Owners will lose workspace access until restored." Confirm disabled | Cancel | `s04.../14-archive-dialog-empty-reason-en-390.png` (seen) |
| Archive dialog with reason | Type reason | same | Confirm | `s04.../15-archive-dialog-reason-en-390.png` |
| Archived | Confirm | "Business archived." | Restore | `s04.../16-archived-en-390.png`, `17-archived-ar-390.png` |
| Restored | Restore dialog | "Business restored." | — | `s04.../18-restored-en-390.png` |
| Plan tier (from s05) | Change tier | "Plan updated. N of M live pages republished." (see s05 note) | — | `s05.../01-plan-normal-en-390.png` … `06-downgrade-result-en-390.png` |
| Plan over limit | Tier 1 with more than 35 images | "Current usage exceeds this limit; new uploads will be blocked." | Change tier | `s05.../05-tier1-over-image-limit-en-390.png` |
| QR light colours | Pale colours | Amber warning "These colours are light on white…" | Change colours | `s05.../` QR shots |

**Findings**

- S22 (MISLEADING, high) Brand save says "Guests see the change after the owner's next publish." (Settings card). The plan card says live pages are republished at once. Two different rules are given for the same kind of change. Evidence: `s04.../05-brand-saved-en-390.txt`; plan card text in `s05.../01-plan-normal-en-390.txt`.
- S23 (DUPLICATE, medium) Brand-saved message appears twice (inline and under the card). Evidence: `s04.../05-brand-saved-en-390.txt` (code reading also says it appears twice).
- S24 (MISLEADING, high) Plan tier change republishes live pages at once; the card says so. Page "publication version" before and after is captured in `s05.../page-before.json` and `page-after.json`. The owner is not asked. The text says "new limits apply to future edits". A staff member can change plans without knowing the live site moves.
- S25 (COMPETING, medium) Business name reason ("Reason for change") and the archive dialog reason share one state (`#lifecycle-reason`). Code reading; not reproduced visually.
- S26 (FEEDBACK, medium) The archive dialog shows Confirm disabled with no line saying why. Evidence: `s04.../14-…png` (seen).
- S27 (CROWDED, medium) Settings puts brand, QR, plan, name and archive on one long page. Same page as Overview.
- S28 (LAYOUT, low) QR preview is 200 px and shows NexTap N logo by default; Downloads list shows raw absolute URLs (`http://127.0.0.1:4193/b/<id>`). Evidence: `s03.../01-normal-en-1280.png`.
- S29 (WORDS, low) Download buttons "SVG" and "PNG" are format words only; the file content is not named.

---

## 5. Profile factory (`/business/:id/profile?pageId=`)

**For:** Publish a page's saved draft, see page facts, set availability, business type, quick actions, Vodafone Cash number, order charges.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Select a page (PageSelector "<title> · <pageId>") + Open page | Chooses page (full reload with ?pageId=) | URL | Always | Main |
| Page details (Name, Slug, Template, Language, Draft revision, Publication version, Availability, Catalog) | Read-only | — | Page chosen | Main |
| Open preview | Opens `/local/preview/<pageId>` | New view | Page chosen | Second |
| Publish saved draft | Publishes with a nonce | Server | Page chosen | Main |
| Availability: Audit reason, Make available, Temporarily disable, Takedown | Changes availability | Server with reason | Page chosen | Main |
| Business type select + Save business type | Changes catalog type | Draft; "Republish the page to apply it publicly." | Page chosen | Second |
| Quick actions per row (select) + Save quick action layout | Layout | Draft; "Republish…" | Page chosen | Second |
| Vodafone Cash wallet number + Save number | Payment number | Draft | Only if the page has Vodafone Cash | Rare |
| Order charges (On-site / Delivery / Pickup with Tax, Service %, Flat fee, Delivery fee) + Save order charges | Charges | Draft only ("Order charges saved to the draft.") | Page chosen; hidden silently on load error | Second |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| No page selected | `?pageId=` absent | "Select a page" | Choose | `s08.../01-no-page-selected-en-1280.png` |
| Normal | Page chosen | Facts; buttons | See above | `s08.../02-page-normal-en-1280.png`, `03-page-normal-en-390.png`, `04-page-normal-ar-390.png` |
| Publish accepted | Click | "Request accepted" / "Publish request accepted. Verify the current page status before sharing." | Check status | `s08.../05-publish-accepted-en-390.png` |
| Publish failed | Server error | "Publish needs attention" + raw `publication_failed` | Retry | `s08.../06-publish-failed-en-390.png` (seen) |
| Vodafone short number | Enter 7 digits | Pattern error | Fix | `s08.../07-vodafone-short-number-en-390.png` |
| Vodafone saved | Save | Saved | — | `s08.../08-vodafone-saved-en-390.png` |
| Availability hidden | Temporarily disable | "Availability set to Hidden. Reload the page to check it." | Reload | `s08.../09-availability-hidden-en-390.png` |
| Takedown | Click Takedown | No confirm; sets Taken down | Make available | `s08.../11-takedown-en-390.png` |
| Business type saved | Save | "Republish the page to apply it publicly." | — | `s08.../13-business-type-saved-en-390.png` |
| Quick actions saved | Save | "Layout saved. Republish…" | — | `s08.../15-quick-actions-saved-en-390.png` |
| Order charges invalid | Value over 100 % | Error text (not captured as text) | Fix | `s08.../17-order-charges-invalid-en-390.png` |
| Order charges saved | Save | "Order charges saved to the draft." | — | `s08.../18-order-charges-after-save-en-390.png` |
| Auditor publish refused | auditor | Refused | — | `s08.../19-…`, `20-auditor-publish-refused-en-390.png` |

**What happens by itself:** Availability changes apply right away and show a reload message. Order charges and quick actions are draft-only until a publish.

**Findings**

- S30 (BUG / WORDS, high) Publish failure shows raw code "publication_failed" under "Publish needs attention", far below the publish button. Evidence: `s08.../06-publish-failed-en-390.png` (seen).
- S31 (MISSING, high) After a failed publish there is no repair action on this screen. The only pointer is "Support & recovery", which is read-only (see section 14).
- S32 (FEEDBACK, high) Takedown is one click with a reason field only: no confirm, and it takes the page down publicly. Evidence: `s08.../11-takedown-en-390.png` (no dialog seen). The text "Takedown" is not explained.
- S33 (MISLEADING, medium) "Publish request accepted. Verify the current page status before sharing." appears after a click; the page is not known to be live. Evidence: `s08.../05-publish-accepted-en-390.txt`.
- S34 (MISLEADING, medium) Order charges card returns nothing (hidden) when loading or loading fails. Code reading: `order-charges-control.tsx` returns null on error. A staff member may think the business has no order charges.
- S35 (BUG, medium) The first run of this test hung because the order-charge inputs and Save button could not be reached with a plain click. Later run passed with timeouts. Not a product finding by itself; noted as an unverified step.
- S36 (CROWDED, medium) Eight sections on one page (facts, publish, availability, business type, quick actions, Vodafone, order charges). Evidence: picture list above.
- S37 (WORDS, low) Currency unit "%" and "EGP" are not translated in Arabic (code reading).
- S38 (FEEDBACK, low) Business type and quick actions say "Republish the page to apply it publicly." The text dump does not show a republish control on this screen; not confirmed in a picture. Evidence: `s08.../13-…txt`.

---

## 6. Color palettes (`/palettes`) and palette creator

**For:** Create, edit, clone, archive colour palettes that owners can pick.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| New palette | Opens creator | — | Always | Main |
| Palette list rows: name, guest preview, Edit, Clone, Archive | Manage | Server | Always (Archive hidden for default) | Main |
| Creator: English name, Arabic name, Brand colour, "I'll pick the accent colour myself", colour preview, readability checks, Create palette / Save changes / Cancel | Creates or edits | Server | Always | Main |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Normal 1280 / 390 EN / 390 AR | Palettes exist | "Color templates NexTap staff assign…" | See above | `s06.../01-list-en-1280.png`, `02-list-en-390.png`, `03-list-ar-390.png` |
| Brand yellow | Colour too light | Checks show failing | Change colour | `s06.../04-brand-yellow-en-390.png` |
| Create form readable | Good colours | "All N readability checks pass" | Create | `s06.../05-create-form-readable-en-390.png` |
| Created | Save | Palette saved message | — | `s06.../06-created-en-390.png` |
| Edit | Open edit | Edit form | Save | `s06.../07-edit-form-en-390.png` |
| Edit conflict | Palette changed elsewhere | Conflict text | Refresh | `s06.../08-edit-conflict-en-390.png` |
| Cloned | Clone | "<name> copy" hard-coded | — | `s06.../09-cloned-en-390.png` |
| Archived | Archive (one click) | Archived | — | `s06.../10-archived-en-390.png` |
| Auditor list / clone refused | auditor | Refused | — | `s06.../11-auditor-list-en-390.png`, `12-auditor-clone-refused-en-390.png` |
| Failed list | server 500 | "The staff service is not available right now. Try again in a moment." / Retry | Retry | `s06.../13-palettes-failed-en-390.png` (text read) |
| Empty | none | Empty text | Create | `s06.../14-palettes-empty-en-390.png` |
| Contrast fails | Dark-on-dark | "These colours can't be made readable. Try a darker brand colour or another accent." | Change colour | text in creator |

**Findings**

- S39 (FEEDBACK, medium) Archive is one click with no confirm. Clone makes a copy named "<name> copy" in English even in Arabic (code reading).
- S40 (MISLEADING, medium) Guest preview uses fixed sample text ("Flat white 85 EGP", "3 offers", "Update: open until 11 PM"), not the business's own content. Code reading; `presentation.tsx`.
- S42 (MISSING, medium) No way to see which businesses use a palette before archiving it. (Need only.)

---

## 7. Staff access (`/staff-access`, administrators only)

**For:** Change a staff member's role or status. Administrators only.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Search by name or role | Filters rows | Local | Admin | Second |
| Per person: email/ID, You, Active/Inactive, "Can: <capabilities>" | Read-only | — | Admin | Main |
| Role select + Save role + Undo | Changes role | Server; dialog first | Admin; disabled for self and last admin | Main |
| Deactivate / Activate | Changes status | Server; dialog with "Adds:/Removes:" | Admin; disabled for self and last admin | Main |
| Refresh list | Reloads | Local | After conflict | Rare |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Normal (admin 1280 EN, 390 EN, AR 390) | Admin | "Staff access", "2 active of 2" | See above | `s09.../01-normal-en-1280.png` (seen), `02-normal-en-390.png`, `03-normal-ar-390.png` |
| Search no match | Text typed | "No match" text | Clear | `s09.../04-search-no-match-en-390.png` |
| Search by role word | "editor" | Rows filtered by English role | Clear | `s09.../05-search-by-role-word-en-390.png` |
| Role change dialog | Save role | "Change test-auditor to Editor?" + reason | Confirm / Cancel | `s09.../06-role-change-dialog-en-390.png` |
| Role changed | Confirm | "Staff access updated." | — | `s09.../07-role-changed-en-390.png` |
| Stale save | Other edit first | Conflict copy | Refresh list | `s09.../08-role-stale-save-en-390.png` |
| Deactivate dialog | Deactivate | Consequences + reason | Confirm / Cancel | `s09.../09-deactivate-dialog-en-390.png` |
| Inactive row | Confirm | Inactive badge | Activate | `s09.../10-inactive-row-en-390.png` |
| Own row locked | Admin's own row | "This is you. Only another administrator can change your role or deactivate you." | — | `s09.../11-own-row-locked-en-390.png` |
| Non-admin | Auditor opens | "Administrators only" / "للمسؤولين فقط" with "Only an active administrator can manage staff access…" | — | `s09.../12-auditor-administrators-only-en-390.png`, `13-…-ar-390.png` |

**Findings**

- S43 (WORDS, high) "Can:" line shows raw English capability words in Arabic too: "read, edit, media, publish, inventory, export, delete, plans and features, read leads, export leads, manage color palettes". Evidence: `s09.../01-normal-en-1280.png` (seen; English words in EN view).
- S44 (BUG, medium) Search matches the English role code only, not the Arabic label (code reading; `staff-access-model.ts`). Test searched "editor": see `s09.../05-…`.
- S45 (MISSING, medium) Only administrator can see the screen; an auditor cannot see who has access to the business at all. (Need only.)
- S46 (FEEDBACK, medium) Role dropdown changes state, and the Save role button stays grey until a change. No text says why it is disabled for the test-admin row (lock text appears only in the row footer).

---

## 8. Owner grants / invitations (`/business/:id/grants`)

**For:** Invite a business owner, see the state of each invitation, resend or cancel.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Owner email + Invite owner | Sends invitation | Server | Always (disabled while revision is missing) | Main |
| Invitation rows: email, state badge, Expires / Expired / Accepted / Cancelled | Read-only | — | Always | Main |
| Send again | Re-sends | Server | Pending only | Main |
| Cancel invitation (confirm dialog) | Cancels; the link stops working | Server | Pending only | Main |

**States**

| State | How it happens | Words (EN / AR) | What can be done | Picture |
|---|---|---|---|---|
| Empty | No invitations | "No owner invitations" | Invite | `s10.../01-grants-empty-en-390.png` |
| Invited | Invite | "Invitation sent." | Send again / cancel | `s10.../02-invited-en-390.png`; AR `03-invited-ar-390.png` ("بانتظار المالك" badge) |
| Send again | Click | "Invitation sent again." | — | `s10.../04-send-again-result-en-390.png` |
| Cancel dialog | Click Cancel invitation | "Cancel this invitation?" + "The link sent to <email> will stop working. You can send a new invitation later." | Keep / Cancel invitation | `s10.../05-cancel-invitation-dialog-en-390.png` |
| Cancelled | Confirm | "Invitation cancelled. Its link no longer works." | — | `s10.../06-invitation-cancelled-en-390.png` |
| Delivery not set up | Environment | "Invitation email is not set up in this environment yet." | — | text in code |
| Delivery not confirmed | Send | "The invitation is saved, but the email was not sent. Use Send again in a moment." | Send again | code (text in `invitations.tsx`) |
| Failed list | server 500 | "The staff service is not available right now. Try again in a moment." / Retry | Retry | `s10.../07-grants-failed-en-390.png` (text read) |
| Auditor invite refused | auditor | Refused | — | `s10.../08-auditor-invite-refused-en-390.png` |

**Findings**

- S49 (FEEDBACK, high) Send again works at once with no sign of what happens to the old link. Evidence: `s10.../04` text.
- S50 (MISSING, high) No way to see a delivered/not-delivered status per invitation beyond the state word; a failed delivery shows only the message at the top. Evidence: state copy in code.
- S51 (MISSING, medium) A cancelled invitation cannot be restored; a new invitation is the only way. (Need only.)
- S52 (WORDS, low) Expired state tells staff to "Send a new invitation to the same email" (good) but does not say the old link is void.

---

## 9. Media library (`/business/:id/media`)

**For:** See photos a business uploaded, upload a new photo to a page, delete an unused photo.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Upload target page (PageSelector) + Set upload page | Chooses page for upload | Local | Always | Main |
| Image file (jpeg, png, webp, avif) + Upload private asset | Uploads (browser compresses) | Server | Page chosen | Main |
| Search this business's media | Filters | Local | Always | Second |
| Photo rows: page title + kind, `/slug · AVIF`, size, dimensions, "places used", date, Delete | Read; delete | Server | Always | Main |
| Delete (confirm: "Delete this photo?") | Deletes unreferenced photo | Server | Disabled when a page uses it | Second |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Empty (1280, 390) | No photos | Empty text | Upload | `s10.../09-media-empty-en-1280.png`, `10-media-empty-en-390.png` |
| File chosen | Pick file | Name shown | Upload | `s10.../11-file-chosen-en-390.png` |
| Uploaded | Upload | "Photo uploaded (N KB)." | — | `s10.../12-uploaded-en-390.png` |
| Referenced photo | Brand uses it | Expected: Delete disabled | — | `s10.../13-media-referenced-en-390.png` — NOT reproduced: shows "0 places used" and Delete enabled after my brand save; the test could not prove the referenced state |
| Search no match | Text | "No matching" text | Clear | `s10.../14-media-search-none-en-390.png` |
| Delete dialog | Delete | "Delete this photo?" | Delete photo / Keep photo | `s10.../15-delete-photo-dialog-en-390.png` |
| Deleted | Confirm | "Photo deleted." | — | `s10.../16-photo-deleted-en-390.png` |
| Upload not an image | Bad file | MediaUploadError text | — | `s10.../17-upload-not-an-image-en-390.png` |

**Findings**

- S53 (FEEDBACK, medium) "Photo deleted." appears below the list, far from the Delete button. Evidence: `s10.../16-…txt`.
- S54 (MISSING, medium) Staff cannot see which page uses a photo from the photo row; "places used" is a count only. Evidence: `s10.../13-…txt`.
- S55 (WORDS, low) File type shown as "AVIF" / "JPEG" uppercase raw content type.
- S56 (NOT VERIFIED) Whether Delete is really disabled for a referenced photo. Test did not reach that state.

---

## 10. Schedules & publish (`/business/:id/schedules`)

**For:** Opening hours, date overrides, announcements and offers for a page: draft, publish, cancel, edit.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Page selector + Load schedules | Loads a page's schedules | Local | Always | Main |
| Schedule records (kind · state, summary, "Times in <timezone>") | Read; Edit / Publish schedule / Cancel schedule | Server | After load | Main |
| Editor (always visible under records, titled "New schedule" or "Edit schedule") | Create or edit | Save schedule draft (server) | Always | Main |
| Schedule kind select | Weekly hours / Open or closed for dates / Announcement / Offer | — | Always | Main |
| Time zone (free text), Whole days (checkbox), Starts / Ends | Dates and time zone | — | Always | Main |
| Weekly hours: Sunday–Saturday checkboxes, Opens / Closes | Hours | — | Weekly kind | Main |
| Availability for this date range (Closed / Open) | Override | — | Override kind | Second |
| Announcement EN and AR text | Message | — | Announcement kind | Second |
| Offer fields (shared offer form) | Offer | — | Offer kind | Second |
| Start a new schedule instead | Clears editor | — | Editing only | Second |
| Cancel schedule → dialog "This can't be undone." | Cancels | Server | Scheduled/Live | Second |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| No page picked | Start | "Pick a page to see its schedules." | Pick | `s11.../01-no-page-en-1280.png` |
| Empty | Page without schedules | "No schedules" / "Create the first schedule below." | Create | `s11.../02-empty-after-load-en-1280.png` |
| Editor, weekly | Kind = Weekly | Editor with day checkboxes | Save | `s11.../03-editor-below-records-en-390.png` |
| Weekly empty, Save disabled | No day set | Save button disabled, no message | Pick a day | `s11.../05-weekly-empty-save-disabled-en-390.png`; `weekly-empty-save-disabled.json` = disabled: true |
| Weekly Sunday saved | Check Sunday, times | "Schedule draft saved." | — | `s11.../05b-weekly-sunday-saved-en-390.png` |
| Announcement, empty refused | Empty text | Disabled or error | Fill both | `s11.../06-announcement-empty-refused-en-390.png` |
| Announcement saved | Fill | "Schedule draft saved." | Publish | `s11.../07-announcement-saved-en-390.png` |
| Published | Publish | "Schedule sent for publishing." | — | `s11.../08-published-en-390.png` |
| Cancel dialog | Cancel | "Cancel this schedule?" + "The schedule stops and won't be published. This can't be undone." | Keep / Cancel schedule | `s11.../09-cancel-dialog-en-390.png` |
| Cancelled | Confirm | "Schedule cancelled." | — | `s11.../10-cancelled-en-390.png` |
| Auditor view | auditor on biz-test-001 | Read-only view | — | `s11.../11-auditor-schedules-en-390.png` |

**Findings**

- S57 (COMPETING / CROWDED, high) The editor is always shown under the records; "New schedule" is a heading, not a button. A staff member cannot tell which box to use to add a new record. Evidence: `s11.../02` and `03`.
- S58 (FEEDBACK, medium) Save schedule draft is disabled with no message until a day or text is filled. Evidence: `weekly-empty-save-disabled.json`.
- S59 (FEEDBACK, high) Cancel schedule says it cannot be undone (good) but Publish schedule has no confirm and publishes at once. Evidence: `s11.../08` (no dialog).
- S60 (MISLEADING, medium) Dates shown in the browser's time zone, while the record says "Times in <timezone>". Code reading (`schedule-summary.ts` uses browser time).
- S61 (BUG, medium) Switching kind resets the draft (code reading, `chooseKind`). Typed data may be lost without warning.
- S62 (MISSING, medium) Live schedule cannot be edited without cancelling; no "end early" action. (Need only.)

---

## 11. Analytics (`/business/:id/analytics`)

**For:** Daily taps on page buttons, for a date range, with CSV export.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| From / Through (date inputs) | Range | Local | Always | Main |
| Load report / Choose dates | Loads counts | Server | Always | Main |
| Count rows: WhatsApp, Phone, Directions | Counts | — | After load | Main |
| Export CSV (`profile-actions-<from>-<through>.csv`) | Downloads | File | After load | Second |
| Notice "Page view counts are not available here yet." | Says views missing | — | Always | Rare |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Before load | Open | "Choose the days" (last 7 days prefilled); "Days are counted in UTC." | Load | `s13.../18-analytics-en-390.png` |
| Report | Load | Counts | Export | `s13.../19-analytics-report-en-390.png` |
| Empty range | 2001 dates | "No profile actions" | Change range | `s13.../20-analytics-empty-range-en-390.png` |

**Findings**

- S63 (MISLEADING, medium) The screen title says "Daily taps on the page buttons" but the report shows counts for a range, not per day. Evidence: subtitle in `staff-screens.ts`.
- S64 (WORDS, medium) Dates are UTC; the page time zone is not shown. The phrase "Days are counted in UTC." is small text.
- S65 (MISSING, medium) No picture of how views are counted; notice says views are not available. (Need only.)

---

## 12. Wi-Fi leads (`/business/:id/leads`)

**For:** See guest Wi-Fi sign-ups for a page, filter, export, delete.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Page selector + Load leads | Loads | Server | Always | Main |
| Filters: Search lead fields, Form ID (raw), From / Through UTC day, Apply filters, Clear filters | Filters | Server | After load | Second |
| Export CSV (`wifi-leads.csv`) | Downloads | File | After load | Second |
| Lead rows: raw form field keys, "Form <formId> · received <date> · deleted automatically <expiry>" | Read | — | Leads exist | Main |
| Delete lead (icon, confirm "Delete this lead?") | Deletes | Server | Leads exist | Second |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| No leads | No sign-ups | "No leads" / "This page has no unexpired Wi-Fi sign-ups yet." | — | `s10.../18-leads-none-en-390.png` |
| One lead | Guest submits | Row with raw keys (e.g. `name:`, `email:`) | Export / delete | `s10.../19-…` (test passed; text not read) |
| Export downloaded | Export | "Lead export downloaded." | — | text in code |
| Delete dialog | Delete | "Delete this lead?" | Keep / Delete lead | `s10.../20-…` |
| Deleted | Confirm | "Lead deleted." | — | `s10.../21-…` |
| No match | Filters | "No leads match these filters" | Clear filters | code |
| Not entitled | Page not on Wi-Fi plan | Error `wifi_leads_not_entitled` | — | code |

**Findings**

- S66 (WORDS, high) Field labels are raw form keys (`name:`, `email:`) and a raw form ID is a filter. Evidence: `s10.../18`/`19` text.
- S67 (MISSING, medium) No way to add the Wi-Fi form from this screen; the form is set on the owner side. (Need only.)
- S68 (FEEDBACK, medium) Delete is an icon with a raw lead ID label; the row shows no name. Evidence: code (aria label).

---

## 13. Manufacturing (`/business/:id/manufacturing`) and Cards (`/business/:id/cards`)

**For:** Make batches of cards, download them; find cards, see or change where a card is assigned, deactivate, replace.

**Everything on it (Manufacturing)**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Card quantity + Create batch | Makes N cards (1–1000) | Server | Always | Main |
| Batch history: search, rows "<batchCode> · N cards", state counts, Download batch | Lists and downloads `<batchCode>.zip` | File | Always | Main |
| Retry note: batch cannot be made again | Explains | — | Always | Rare |

**Everything on it (Cards)**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Search serial or batch (`#staff-card-search`) | Filters | Local | Always | Main |
| State (All states / Not in use / Active / Deactivated / Retired) | Filters | Local | Always | Second |
| Assigned page ID (raw) | Filters | Local | Always | Second |
| Card rows: "<serial> · <state>", "<batch> · <page or Unassigned> · revision N", Manage, Replace card | Read | — | Always | Main |
| Load more | Next page | Server | More than 50 cards | Second |
| Manage panel: Card ID, Target page ID, Expected card revision, Audit reason, Assign card, Deactivate card | Changes card | Server | After Manage | Main |
| Deactivate confirm | Deactivates (no re-enable in UI) | Server | Active cards | Second |
| Replace dialog (replacement card select, reason, Replace) | Replaces | Server | Active assigned cards | Second |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Manufacturing normal EN 1280, 390 EN, AR 390 | Opens | "Create a batch", "Batch history" | Create | `s12.../01-manufacturing-en-1280.png`, `02-…-en-390.png`, `03-…-ar-390.png` |
| Quantity 0 | Enter 0 | "Enter a whole number from 1 to 1000." | Fix | `s12.../04-quantity-zero-en-390.png` |
| Quantity 1001 | Enter 1001 | Same message | Fix | `s12.../05-quantity-1001-en-390.png` |
| Batch created | Create 2 | "BATCH-… created with 2 cards." | Download | `s12.../06-batch-created-en-390.png` |
| Download | Click | File `<batch>.zip` | — | `s12/batch-download.json` |
| Batch search none | Text | "No matching batches" | Clear | `s12.../07-batch-search-none-en-390.png` |
| Cards normal 1280 / 390 / AR 390 | Opens | "Card inventory" | See above | `s12.../08-cards-en-1280.png`, `09-cards-en-390.png`, `10-cards-ar-390.png` |
| State filter Deactivated | Pick | Combobox shows raw "disabled" | — | `s12.../11-filter-deactivated-en-390.png` (seen as text) |
| Search no match | Text | "No matching cards" / "Change the search or filters." | Clear | `s12.../12-search-no-match-en-390.png` |
| Manage panel | Manage | Fields listed | Assign, deactivate | `s12.../13-manage-panel-en-390.png` |
| Deactivate dialog | Click | "Deactivate this card?" / Keep active / Deactivate card | — | `s12.../15-deactivate-dialog-en-390.png` |
| Replace dialog | Replace card | "Replace this card?"; "No unused cards available. Create a batch first." if none | Replace / Cancel | `s12.../16-replace-dialog-en-390.png` |
| Auditor cards | auditor | Read-only | — | `s12.../17-auditor-cards-en-390.png` |

**Findings**

- S69 (WORDS, high) Card rows lead with raw batch codes ("BATCH-6017CB6C…-0001"). Evidence: `s12.../16-replace-dialog-en-390.txt`.
- S70 (WORDS, medium) State filter shows the raw code "disabled" or "all" in the select after a choice. Evidence: `s12.../11-filter-deactivated-en-390.txt` ("State|disabled").
- S71 (WORDS, medium) Batch rows show raw state counts "Not in use: 2 · Active: 0 · Deactivated: 0 · Retired: 0". Evidence: `s12.../06-batch-created-en-390.txt`.
- S72 (MISSING, high) No way to turn a deactivated card back on. Deactivate is final in this app (code reading).
- S73 (FEEDBACK, medium) "Assign card" writes at once with no confirm ("Card change recorded."). Code reading; not clicked in tests (shared data).
- S74 (MISSING, medium) Load more was not tested (needs more than 50 cards). Code reading suggests it replaces the list, not appends. NOT VERIFIED.
- S75 (FEEDBACK, medium) Manufacturing gives no note before "Create batch" that a batch cannot be made again (the retry note appears in the screen's ContractNotice; not seen in the dump).
- S76 (FEEDBACK, low) Card links are only reachable through a batch download in Manufacturing; the Cards screen says so under "Card links" (`s12.../08-cards-en-1280.txt`).

---

## 14. URL review (`/business/:id/slug-review`) and Support & recovery (`/business/:id/recovery`)

**For:** URL review: approve or reject an owner's request to change a page address. Recovery: see unfinished publishes and catalog repairs.

**Everything on it (URL review)**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Request rows: page title, "/current → /proposed", status, "Requested <date>", Owner's reason, Decision reason | Read | — | Always | Main |
| Select request | Opens decision panel | Local | Waiting requests | Main |
| Current page revision (raw number) | Required | — | Selected | Main |
| Decision reason | Required | — | Selected | Main |
| Approve request / Reject request | Decides immediately | Server | Reason filled | Main |

**States (URL review)**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Empty | No requests | "No URL requests" / "Incoming requests for this business appear here." | — | `s13.../01-url-review-empty-en-1280.png` |
| Waiting | Owner sends one | "Waiting for a decision · Requested <date>" | Select | `s13.../02-url-request-waiting-en-1280.png`, `03-…-en-390.png`, `04-…-ar-390.png` |
| Selected | Select | "Selected request: <page> → /<slug>" | Decide | `s13.../05-selected-request-en-390.png` |
| Approve disabled | No reason | Button disabled; no message | Type reason | `s13.../06-approve-disabled-no-reason-en-390.png` |
| Approved | Reason + approve | "Request approved." (no confirm) | — | `s13.../07-approved-en-390.png`, `08-approved-after-reload-en-390.png` |
| Rejected | Reason + reject | "Request rejected." | — | `s13.../09-rejected-en-390.png` |
| Auditor | auditor | Read-only list | — | `s13.../10-auditor-url-review-en-390.png` |

**Everything on it (Support & recovery)**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Refresh recovery status | Reloads | Server | Always | Main |
| Sections: Publishes not finished; Catalog repairs waiting; Earlier published versions (N) | Read | — | Items exist | Main |
| Read-only note | "Rollback or takedown requires a separately confirmed operation. This view is read-only." | — | Always | Main |

**States (Recovery)**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Empty | No problems | "No recovery items need attention" / "There are no unfinished publishes or pending catalog repairs…" | Refresh | `s13.../16-recovery-en-1280.png`, `17-recovery-en-390.png` |
| Earlier versions | Old publish exists | "Earlier published versions (1)" | — | same |

**Findings**

- S77 (MISSING, high) Recovery has no action. A failed publish (S30) has no repair button anywhere in the staff app. The note says a separate operation is needed but none is on screen.
- S78 (FEEDBACK, high) Approve and reject take effect at once with no confirm. Evidence: `s13.../07` (approved right after reason).
- S79 (FEEDBACK, medium) Approve/Reject stay disabled with no message until a reason is typed. Evidence: `s13.../06`.
- S80 (WORDS, medium) "Current page revision" is a raw number input the staff member must type. Evidence: `s13.../05-…-txt`.
- S81 (MISSING, medium) No view of who asked or what the page's old address was used for (need only).

---

## 15. Audit log (`/business/:id/audit`)

**For:** See what changed, by whom, and when.

**Everything on it**

| Item | What it does | Where it leads / saves | Shown when | Main / second / rare |
|---|---|---|---|---|
| Search (`#staff-audit-search`, "Search audit events…") | Filters | Local | Always | Main |
| Event rows: action, detail, actor, date | Read | — | Always | Main |

**States**

| State | How it happens | Words | What can be done | Picture |
|---|---|---|---|---|
| Normal | Events exist | Event list | Search | `s13.../11-audit-en-1280.png`, `12-audit-en-390.png`, `13-audit-ar-390.png` |
| No match | Text | "No matching events" | Clear | `s13.../14-audit-no-match-en-390.png` |
| No activity | New business | "No activity yet" | — | `s13.../15-audit-new-business-en-390.png` |

**Findings**

- S82 (WORDS, medium) Actor shows email for people, "Automatic" for system, and "Signed-in user" for other IDs (code). Raw action names may still show. Evidence: `s13.../11-audit-en-1280.txt`.
- S83 (MISSING, high) The audit log offers no action to reverse a colleague's change (need only; not checked edit by edit).
- S84 (FEEDBACK, low) No filter by person, action or date.

---

## 16. Missing screens (what a person needs that has no screen, or is a dead end)

Need only, no design.

**Staff: first day / busy hour / problem / end of day / new employee / lost phone**

1. **New business, first day:** no step to create the first page for a business that has none, from the overview (S14). Dead end after a failed page create with no way to start over (S4).
2. **Invitation fails to send:** no per-invitation delivery status, only a message at the top (S50). No retry-now path after the "not set up" message.
3. **Busy hour, many cards:** no way to see cards by page in one list (only by filter), and Load more behaviour is not verified (S74).
4. **Something goes wrong on publish:** no repair action; recovery is read-only (S31, S77).
5. **Undoing a change by a colleague:** no undo; audit log shows what happened but offers no reverse action (S83).
6. **Owner calls with a problem:** no screen shows what the owner sees on their side (preview as owner, owner's last sign-in, owner's pending changes list). Only "Open preview" in profile factory.
7. **Which cafés need help today:** no list of businesses needing attention (unpublished changes, failed publishes, expired invitations, pending URL requests). Each must be checked one by one.
8. **Plan renewals and payments:** no screen for renewal date, payment status or expiry. Plan tier is changed by hand with a reason only.
9. **Failed invitation delivery:** covered in 2.
10. **Lost phone / new device:** no staff screen for own sessions or sign-out; no way for an administrator to reset a staff member's access except deactivate.
11. **New employee:** no onboarding screen for staff; the app offers no first-run guide.
12. **Owner's page is taken down by mistake:** Takedown is one click (S32); no "restore last live version" action in the staff app.

**Administrator-only needs:** removing or transferring the last-admin role (the app blocks it; no screen explains the way out — S47 related).

---

## 17. Screenshots: what is missing and what misleads (requested by the coordinator)

**Missing (add these):**
- Directory with a business that has no page (orphan after slug taken), at 1280 and 390.
- Owner invitation list with an expired invitation, and with a "not set up" delivery message (environment-dependent).
- Media with a referenced photo (blocked delete) — the test did not reach this state; take it with a photo used by a page.
- Cards with more than 50 cards (Load more) and a deactivated card.
- Replace card dialog with "No unused cards available" message.
- Schedules with a live record and the cancel dialog after it is live.
- Analytics with real counts and CSV export file name.
- Recovery with a real unfinished publish (screen is only empty in tests).
- Overview with no pages (the empty-state card, at 1280).
- Staff access with publisher, editor and inventory roles (not tested in browser).
- Arabic 320 px pictures of the busiest screens (320 wide was not taken).

**Misleading or capture artifacts:**
- Full-page 1280 pictures: the sidebar stops at 800 px (artifact; not the app).
- `s01.../01-normal-en-1280.png`: the disabled Create button does not show why it is disabled (S7).
- `s08.../06-publish-failed-en-390.png`: the error code word "publication_failed" looks like a real message (S30).
- `s12.../11-filter-deactivated-en-390.png`: the filter shows "disabled" (raw code), not "Deactivated".
- `s10.../13-media-referenced-en-390.png`: looks like a referenced photo but shows "0 places used" — the state was not reached.
- `s04.../05-brand-saved-en-390.png`: the save message shows once here but the code shows it twice (S23).
- `s03.../01-normal-en-1280.png`: the Overview looks like a whole page of its own but repeats Settings (S13).

---

## 18. Eight most important findings (summary)

1. S4 (MISLEADING / BUG, high): A failed page create leaves a business with no page, and the form cannot start over.
2. S5 (FEEDBACK, high): With an owner email, the form stays locked after delivery is unconfirmed.
3. S13 (DUPLICATE, high): Overview repeats the whole Settings screen.
4. S24 (MISLEADING, high): A plan change republishes live pages at once; the staff member is not told this is a live change.
5. S32 (FEEDBACK, high): Takedown is one click with no confirm.
6. S30 / S77 (BUG / MISSING, high): Failed publish shows a raw code and there is no repair action.
7. S43 (WORDS, high): Staff access shows raw English capability words in Arabic too.
8. S57 (COMPETING, high): Schedule editor is always on screen; "New schedule" is not a button.

---

## Not seen / not checked

- Roles publisher, editor, inventory and auditor-on-other-businesses were not tested in browser. Their screen states are from code reading only.
- Cards "Load more" with more than 50 cards: not tested.
- Media referenced-photo delete block: not reached.
- Assign card, Replace card write paths: not clicked (shared test data), only the dialog states.
- Invitation delivery "not set up" and "not confirmed" messages depend on the environment; seen only in local runs.
- Plan tier republish count message ("N of M live pages republished") not seen in the text dump; the card text was seen.
- Arabic 320 px pictures: not taken.
- Order charges error texts: not captured as text; field states recorded in `s08.../order-charge-fields.json`.
- Wi-Fi leads: one lead row and the export/delete messages passed in the test but their pictures were not viewed.
- Analytics counts and CSV file content: not read.
- Pictures viewed: about 12 of about 180 taken (listed in the opening). All others are described from their text dumps and test results.
- No design or fixes were suggested, as instructed.

## Spec files and runs

All in `audit/staffapp/`:
s01-directory, s02-create-business, s03-overview, s04-settings-brand-lifecycle, s05-plan-qr, s06-palettes, s07-branches, s08-profile-factory, s09-staff-access, s10-grants-media-leads, s11-schedules, s12-cards-manufacturing, s13-url-audit-recovery-analytics (`.spec.ts`). Helpers: `common.ts`. Logs: `s*-run*.log` in the same folder.

## Reviewer notes
- S32 and S24 checked in code (`screens/profile-factory.tsx:50`, `plan-tier.tsx:27`). S24: the card's own text does say live pages are republished, so this is "no question before a live change", not hidden: medium.
- S5: the unconfirmed email is a local limit; what stands is that the form offers no way to start another business in that state.
- Not tested: publisher, editor and inventory roles.
