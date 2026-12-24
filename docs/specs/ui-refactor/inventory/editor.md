# Area E: the owner's Page editor ("Pages")

Code read: `apps/owner/screens/live-editor/` (screen, top bar, preview frames, save and publish logic, translations, editors), `apps/owner/screens/pages-editor.tsx` (not routed), `screens/wifi.tsx`, `apps/owner/plan-template.tsx`, `apps/owner/publish-feedback.tsx`. The product editors (catalog, products, option groups, size chart, tags, import, photo picker, crop) belong to another agent and are not described here, except that the Pages screen opens them from the preview.

Browser: Playwright on the running owner app (phone 390x844 unless said), on fresh cafés named "Morning Bun …". Pictures are in `audit/editor/shots/`. Raw recorded text is in `audit/editor/shots/results.jsonl`. Specs are in `audit/editor/` (`e-01-open.spec.ts`, `e-02-windows.spec.ts`, `e-03-validation.spec.ts`, `e-04-save-publish.spec.ts`, `e-05-more.spec.ts`).

Labels added by the product owner are used: MISLEADING and MISSING. There is also a "Missing screens" section at the end.

---

## 0. The saving: how many ways the editor saves, and where each shows its result

The brief asked for this first. Four ways exist in the Pages area, plus the self-saving editors that open from it.

| # | Way | What the owner does | Where the result shows | Code |
|---|---|---|---|---|
| 1 | **Done** in a section or card window | Taps Done. The window closes at once. The draft is sent to `PUT /sections/profile-view` (one queue, revision fenced). | Top bar subtitle under the page name: "Saving…" then "Saved privately" (or red "Not saved yet"). A notice bar at the top of the preview area shows failures and conflicts. Nothing shows success near the window (it is already closed). | `live-editor-screen.tsx` `finishDone` (closes without waiting for the answer), `use-profile-draft.ts` `commit`/`persist`, `top-bar.tsx` |
| 2 | **Instant edits without Done** | Arrow reorder of list cards, delete of a card (after the inline Delete confirm), Hide/Show/Move up/Move down from the toolbar above a section in the preview. | Same top-bar subtitle only. | `live-editor-screen.tsx` `handleBridge` (section toolbar), `commit(moveItem…)`, `deleteCard` |
| 3 | **Automatic save** | None in the Pages screen. `autosaveMs` exists only for the setup wizard (`onboarding`). | n/a | `use-profile-draft.ts` (comment: "With autosaveMs (the wizard) …"). |
| 4 | **Self-saving editors** (own Save or Done, own API) | Catalog products and categories, Offers, Wi-Fi, Order types and times, the sold-out switch. | Each has its own line: for example Wi-Fi shows a status line "Wi-Fi saved. Publish the page to show the change to customers." (in the Wi-Fi screen, above the editor), the sold-out switch says "Saved. Guests see it after you publish the page again.", Offers keep the card with "Guests don't see it yet". | `external-editor.tsx`, `screens/wifi.tsx`, `sold-out-switch.tsx` |
| 5 | **Publish whole page** | Top bar Publish. Publishes the catalog (if changed) and then the page. | Notice bar at the top of the preview ("Your page is published." and an "Open the live page" link), or a red alert bar with the reason and buttons to the sections to fix, or a bottom sheet first (order-times notice). | `use-profile-draft.ts` `publish`, `publish.ts`, `order-times-notice.tsx`, `top-bar.tsx` |

Words: the editor never says "Save". The windows say **Done**, the self-saving Wi-Fi and order types use **Done** too, and the status word is "Saved privately". The lessons and the top bar use "Saved privately", while the owner's plain meaning of "saved" is "live for customers". See finding E-W1.

---

## Missing screens

| # | Who | When | What happens today (checked) | How often (likely) |
|---|---|---|---|---|
| M1 | Owner | After a few edits, wanting to know what customers see now | There is no list or mark of "changed, not published yet" per section. The only signal is the top bar's "Saved privately" (which means saved as draft) and the Customer view subtitle "with your unpublished changes". Nothing says which section differs from the live page. (Checked in code and in the Customer view picture.) | Every edit session |
| M2 | Owner | Wanting to undo a change after Done | No undo, no "revert to live page", no discard of unpublished changes for the whole page. The only undo is Cancel before Done, and the window's Delete for saved cards (with a confirm). (Code search: no undo or revert in live-editor, and no restore screen.) | Often: a wrong text, a deleted card |
| M3 | Owner | Going back to an older version of the page | No version history in the Pages area. (Searched: no "history", "restore", "rollback".) | Occasionally |
| M4 | Owner | Taking the page offline (a closure, a dispute, a bad menu night) | No "take the page offline" or "unpublish" action in the Pages screen (searched the owner app: the words only appear in the catalog screen's code). The owner can only edit and publish again. Sold-out is per product, not per page. | Rare, but a dead end when it happens |
| M5 | Owner | Changing the page template after the first choice | The owner can choose once; after that the picker says "contact NexTap to change it" (picture 01, 06). No self-service path. | Once per café, when they want a new look |
| M6 | Owner | Seeing the page as a customer (the Customer view) | Exists: "Customer view" button (`data-mode="customer"`). Its subtitle tells the owner it includes unpublished changes, so customers' real page can differ. See E-M1. | Often |
| M7 | Owner | Parts of the page nobody can edit in the editor | Editable parts (from `site-editor-marks.ts`): business details, footer logo, contact (phone, WhatsApp), contact buttons, update banner, services, reviews, about, gallery, social links, opening hours, branches, FAQ, payment options, top picks (offers), Wi-Fi, page labels, button messages, order types (preview), cart summary (charges and offers). Not editable here (not confirmed by a walk of the whole page): the cart's own texts beyond page labels, the "New here?" tour text, and fixed words in the Worker's templates. **Unsure** which page parts have no editor; a full walk of the public page is needed. | Sometimes |
| M8 | Owner | Customer reads an old price or hour after the owner changed it and forgot to publish | No reminder after Done or on the home screen; the Publish button is always there but has no "N changes waiting" count. (Code: top bar has no count.) | Likely often |
| M9 | Owner, new employee | First day, page not yet published, on a phone | The first screen is the template picker, which pushes the page preview down (picture 06: the picker fills about 700 px of 844; the preview is below it). No text says "your page is not live yet" in the editor (the only hint is the order-times notice at first publish). | Every new café |
| M10 | Owner | A publish that did not answer (phone lost signal) | Covered: "We couldn't confirm that it was published; it may have worked. Check your page, or publish again." (`publish-feedback.tsx`). Shown as a notice, no screen to check the live page other than the "Open the live page" link, which only appears after a successful publish. | Sometimes |

---

## E1 Pages editor (route `/pages`) — `live-editor-screen.tsx`, `top-bar.tsx`, `preview-frame.tsx`

**For**: the owner, when they edit the café page. Opened from "Pages" in the sidebar, or from the home screen's "Edit your page".

### Everything on it

| Item | What it does | Saves to | Shown when | Use |
|---|---|---|---|---|
| Page title (business name, `h1`) | Shows the business name, truncated | — | always | main |
| Status line under the title | "Saving…" / "Saved privately" / "Not saved yet" (red); in Customer view: "As customers will see it, with your unpublished changes" | — | always | main |
| "العربية" / "English" button | Switches the owner app's language (screen language, not the page's) | local | always | second |
| Edit (pencil) and Customer view (eye) switch | Edit: the page with Edit marks. Customer view: the draft as a published page. aria-label is the long hint; on phones only icons show | — | always | main |
| Publish whole page / "Publish" (phone) / "Publishing…" with spinner | Publishes catalog and page | Worker publish | always, disabled while publishing or without a model | main |
| "Button and title text" | Opens the page-labels window | labels | Edit mode only | second |
| "Button messages" | Opens the visitor-messages window | `visitorMessages` | Edit mode only | second |
| "Show me this page" | Opens the owner's preview help (`ShowPage`) | — | Edit mode only | rare |
| Page template picker (above the preview) | Pick one of 16 templates in 4 groups, preview each, choose once | `site-template` (one time) | only when the owner has not chosen (`canChooseTemplate`) | once |
| Sample note | "Parts marked Example show sample content. Customers won't see them until you add your own." (Edit). In Customer view: names the parts customers will not see, first three then a count, with an "Add in Edit" button | — | when a section has sample content | main |
| "New here? See this page in 6 steps" tour card | Covers the top of the preview; "Show me" starts the lesson, "No thanks" closes it | tour state | first open | — |
| Preview (Edit) iframe | Tap a section to open its window; edit pills; toolbar above a section (name, edit, up, down, hide/show) | — | always | main |
| Preview (Customer view) iframe | Tap-through copy of the published page with the draft | — | Customer view | second |
| Loading overlay "Loading your page" | Shown until frames load | — | first load and after a change | — |
| Notice bar (top of preview, right) | Saving failures, conflicts, publish results. Close, or Keep my change / Use the other version on conflict; "Open the live page" after a publish | — | when something to report | main |
| Publish issue alert | Plain sentence plus buttons to the sections to complete | — | after a refused publish | main |
| Slow publish line | "Still publishing. Keep this screen open." after 8 s | — | slow publish | — |
| Order-times notice (bottom sheet) | "Orders will follow your hours" with Publish, Change the times, Cancel | — | first publish when the live page does not follow order times yet | main |

### States

| State | How it happens | What the person sees (quoted) | What they can do | Picture |
|---|---|---|---|---|
| First open, template not chosen | New café, no template chosen | "Page template / Choose your page template / Preview each style on our Northside demo page. You can choose once; after that, contact NexTap to change it." and the picker fills the top of the screen. Tour card "New here? See this page in 6 steps". | Pick a template (once), or scroll to the preview | 01-edit-en-phone.png, 02-edit-ar-phone.png, 06-first-unpublished-en-phone.png |
| Template chosen, normal | After the owner's pick (tested through the owner API) | Notice "Your template is set. To change it, contact NexTap." appears in the notice list on later reads. The picker is still drawn above the preview on my test pages, so the picture of the normal state with the picker gone is **not seen** | Edit, customer view, publish | 04-edit-en-desktop-1280.png (picker still shown) |
| Edit pills on the preview | Edit frame ready | 25 pills found in the test cafe. The "About" toolbar: "About | edit | up | down | Hide" | Tap a section | about-save-500-en-phone.png (toolbar visible) |
| Preview frame loading | Load | Loading overlay "Loading your page" / Arabic "جارٍ تحميل صفحتك" | Wait | code only |
| Preview failed | Preview request answers 500 (test body "preview failed") | Seen with my own plain-text 500 reply (the test wrote "preview failed"; that words is the test's, not product text): the frame shows whatever the server answers, under the template picker, with no message and no retry, and the top bar still says "Saved privately". The product's own error screen for a real Worker failure is not checked. | Reload only | preview-500-en-phone.png |
| Preview offline | Request aborted | Seen: the top bar still says "Saved privately"; no offline message. | Reload | preview-offline-en-phone.png |
| Preview very slow | Response after 9 s | Not recorded. | — | not seen |
| Unsaved edit | Typing in a window, not yet Done | window open, Done enabled unless a rule fails | Done or Cancel | code only |
| Saving | A Done in progress | top bar "Saving…" | wait | code only |
| Saved | After Done | top bar "Saved privately" | — | seen in several pictures |
| Save failed (500) | Server refuses | window closes; top bar "Not saved yet" in red; notice "Something went wrong. Try again." with Close | Close, then retry by opening the window | about-save-500-en-phone.png |
| Conflict (another phone or tab saved first) | 409 on save | Notice: "This page was changed on another phone or tab. Your last change isn't saved yet." with "Keep my change" and "Use the other version" | Choose | about-conflict-en-phone.png |
| Publish: nothing to publish (already live, no change) | Publish again | the publish runs anyway (the page is published again); no "nothing to publish" text exists | — | code only |
| Publish: missing basics | No phone or WhatsApp in a non-published café (test cafe) | First the bottom sheet "Orders will follow your hours" (before the missing check). After Publish: "Your page is not ready to publish yet. Complete the sections listed below, then publish again." and a button "Contact buttons" | Open the listed section | publish-missing-notice-en-phone.png, publish-missing-basics-en-phone.png (see E-M2) |
| First publish | Never published | bottom sheet "Orders will follow your hours … Publish / Change the times / Cancel" | Publish, change times, cancel | 07-first-publish-result-en-phone.png |
| Order-times notice, check failed | The order-modes read fails | "Nothing was published" / "We could not check your order times. Check your connection and try again." / Try again, Cancel | Retry | code only |
| Publishing | Publish running | button "Publishing…" with spinner | wait | code only |
| Slow publish | Over 8 s | Seen: at 8066 ms the line "Still publishing. Keep this screen open." appears; the button still reads "Publishing…" | wait | publish-slow-8s-en-phone.png |
| Publish done | Success | Seen (timeline from the tap, 100 ms polling): 40 ms top button "Publishing…"; 480 ms notice "Your page is published. | Open the live page | Close", button back to "Publish". | Open the live page, Close | publish-success-0.9s.png, publish-success-end-en-phone.png |
| Publish failed | Refusal or no answer | Not reproduced. In my forced 500 test (Arabic) nothing changed in 4 s: no "Publishing…", no alert, and the test then timed out. **Unsure** whether the click reached the request. | retry | publish-failed-ar-phone.png (no alert visible) |
| Page live vs not | Published or not | the "Open the live page" link after a publish; no status badge for live or not in the top bar | — | code only |
| Undo | — | none | — | — |
| 320 wide | 320x640 | title "Mor…" truncated, subtitle "Saved …", template names cut ("NexTap …", "Olive ga…"), group tab "Street" cut off | — | 05-edit-en-320.png |
| Desktop 1280 | 1280x800 | page in a centred 390 column with the top bar full width; the template picker is the large block | — | 04-edit-en-desktop-1280.png |
| Long list 12+ | Services list with 12 items | the window "Service" (the first card) opened, see E2 | — | services-12-ar-phone.png |

### What happens by itself
- Save answers (saved, failed, conflict) arrive after the Done; the window is already closed, so the answer appears only at the top.
- After a save, the frame on screen reloads at once and the other frame 0.8 s later (`reloadPreviews`).
- Publish: after 8 s the slow line appears.
- Tour card can appear over the preview on first open.
- No sound, vibration or notification exists in this area. Not checked for other devices.

### Findings
- **E-F1 (high, FEEDBACK, MISLEADING)**: Done closes the window before the save answers (`live-editor-screen.tsx` `finishDone`: `commit` is not awaited and `closeDialog()` runs). A failed save shows only in the top bar's small red text and the top notice bar, far from the tap. Seen: about-save-500-en-phone.png shows the window gone and "Not saved yet" in red at the top, with the notice covering the template picker's title. A person can believe the change is saved, because the edit stays on screen.
- **E-F2 (medium, MISLEADING)**: "Saved privately" reads as saved, but customers see nothing until Publish. The Customer view says "with your unpublished changes", but the Edit view has no mark of unpublished changes.
- **E-F3 (high, CROWDED, LAYOUT)**: On first open with no template, the picker takes about 500 px (01-edit-en-phone.png, retaken on the fixed server: picker from y≈120 to y≈615, then the "New here?" card covers the rest). On desktop 1280x800 (04-edit-en-desktop-1280.png, retaken) the preview starts at y≈770, so only a sliver is visible until the owner scrolls. The page the owner must edit is hidden until they scroll past it or pick a template.
- **E-F4 (medium, COMPETING)**: On phone the top bar holds: "العربية", Edit, Customer view and "Publish" in one row, plus "Actions" at the top. Edit and Customer view are 40 px icon buttons (below the 44 px target). Publish is the only filled button.
- **E-F5 (medium, LAYOUT, 320)**: At 320 px the title and subtitle are cut to a few letters; template names and the "Street & poster" tab are cut (05-edit-en-320.png).
- **E-F6 (medium, MISLEADING)**: The order-times notice appears before the missing-basics check. An owner is asked "Orders will follow your hours … Publish" and only after pressing Publish learns that the page cannot be published (publish-missing-notice-en-phone.png, then publish-missing-basics-en-phone.png). Both are seen.
- **E-F7 (low, WORDS)**: Notice copy mixes registers in Arabic: "مفيش حاجة اتنشرت", "جرب تاني", "اتأكد من النت" (order-times-notice.tsx, colloquial) next to formal "تعذر نشر الصفحة" in publish.ts and "معرفناش نتأكد" (publish-feedback.tsx, colloquial).
- **E-F8 (medium, MISSING)**: No undo, no discard of unpublished changes, no take offline. See M2, M4.
- **E-F9 (low, WORDS)**: The English words "Customer view" and "Edit" appear as icon buttons on phone with long aria-labels: "Edit the page" and "See the page exactly as customers will"; a screen reader and a long-press tooltip read the longer text while the visible label is missing.
- **E-F10 (low, COMPETING)**: The "Show me this page" button sits between the template picker and the page words.

---

## E2 Section and card windows (dialog) — `section-editor.tsx`, `editor-footer.tsx`, `morph-dialog.tsx`

**For**: the owner, to change one part of the page. Opened by tapping a section in the preview, or from the page words, or from the publish alert.

Common footer: **Cancel** (outline), **Done** (filled; disabled with a red reason above it when a rule fails), **Delete** (ghost, red, only on saved cards; inline "Delete this card? This cannot be undone." with **Keep** and **Delete**). While a photo is uploading the footer says "Wait for the photo to finish uploading." and Done is disabled. A "Arabic text / English text" button appears at the top of windows when the page has the language switch on (translate button, shows "N to write").

### Window table (seen in browser unless marked)

| Window (section id) | Fields and controls | Limits, defaults, checks | Done rule | Seen |
|---|---|---|---|---|
| Business details (`profile-hero`) | Business name; Location; Open status (chips "Open today", "Open now", "Closed today" or a saved value); Rating (5 stars plus ".0" to ".9" chips); Guest page language (Arabic / English / Both, and which shows first); Logo photo; Cover photo | Name required: "Enter the business name."; default open status "Open today" (EN) | Done blocked while name empty | Seen (hero-ar, hero-empty-name-en-phone.png). Rating looks like 4 stars plus ".8" chips (picture) |
| About (`about`) | Heading (optional, placeholder "About <name>"); Description (autogrowing) | Body required: "Add the about description." | Blocked while empty | Seen (about-empty-body-en-phone.png) |
| Save contact button (`add-contact`) | Phone number (hint "Egyptian mobile, for example 01012345678."); "Show WhatsApp button" switch; "Same as phone" switch; WhatsApp number (when not the same) | Phone required; Egyptian mobile only ("Enter an Egyptian mobile number, such as 01012345678."); WhatsApp must also be Egyptian | Blocked | Seen (contact-bad-phone-en-phone.png) |
| Contact buttons (`contact-actions`) | Same as Save contact button plus Directions link (https) and Reviews link (https; button shows only when set) | Links must start with https:// ("The directions link must start with https://.") | Blocked | Seen |
| Update banner (`update`) | Label; When; Message (autogrowing); "Does this change today's hours?" No / Closed today / Different hours today (for today's date, "Thursday, 24 December" in the test) | Banner text: empty clears it. Counter "2 to write" in translate | Saves | Seen (update-ar-phone) |
| Opening hours (`opening-hours`) | "Same hours every day" button; 7 day rows (switch, Opens and Closes times, 15-min steps); Time zone (long IANA list, e.g. "Africa/Abidjan" … "Africa/Cairo" …); Special dates: From, To, open switch, times, Remove; buttons "Closed today" and "Different hours today"; max special dates | Closes-after-midnight note; "Open 24 hours" for same times; special rows checked (specialRowsProblem) | Blocked on special-date problems | Seen (hours-ar-phone). Day names in the Arabic window are English (page language), see E-W2 |
| Services card (`services`) | Photo (required); Name (32 max); Price (numbers only, currency suffix e.g. "EGP"); Short description (optional, 125 max); Back of the card (optional): Back title (31) and Points 1-3 (45 each); Book now button (optional): Button text, then "Book now sends the guest to" (WhatsApp, Call, SMS, Email, Link) with number, message (300) and placeholders {business} {service} {price} {branch} {link} | Name required ("Enter a name for this card."); Photo required ("Choose a photo for this card."); length limits | Blocked; Delete available | Seen (services-list, services-12) |
| Services list (tap outside a card) | List of cards and Add | — | — | Not seen as a list window: the first section tap opened the first card. **Unsure** how a plain tap on the section title opens the list |
| Gallery photo (`gallery`) | Photo (required); "Add a photo under this one" (up to 14 more); "Remove this photo"; count "(0 of 14)" | Photo required; at most 30 different photos in the gallery | Blocked | Seen (gallery-list) |
| Social link (`social-links`) | Platform chips: Instagram, Facebook, TikTok, Other; for Other: "Name shown to customers"; Handle (optional, 60); Paste your link (https) | Platform required ("Choose a platform."); link https only | Blocked | Seen (social list shows "Instagram"). **E-W3**: Other with empty name shows "Choose a platform." |
| FAQ question (`faq`) | Question; Answer | Both required: "Add both the question and the answer." | Blocked | Seen (faq-list: a new "سؤال جديد" with Done disabled) |
| Customer review (`reviews`) | What the customer said (quote); Customer name; Note under name (optional, 60); Rating stars | Quote and name required | Blocked | Seen (reviews-list) |
| Payment options (`payment-options`) | Chips: InstaPay, Vodafone Cash; Vodafone Cash number (11 digits) when Vodafone is on | Vodafone number required when on; 01x format | Blocked | Seen (payments) |
| Branch (`branches`) | Branch name (limit); Address (limit); Map link (https); "A tap on this branch opens": Google Maps or Another link; Link (https) | Name and address required; limits | Blocked | code only |
| Footer logo (`profile-footer`) | One photo | — | Saves | code only |
| Charges and offers (`order-charges`, opened from the cart summary in the preview) | Currency select (page currency, amounts not converted); Tax applies to chips (on-site, delivery, pickup); Tax %; Service: Percent or Flat (on-site only); Delivery fee; live example of 100 units; then the checkout offers builder (see E3) | Tax 0.01 to 100; service 0.01 to 100 (percent) or flat; fee 0 to 1,000,000; invalid → inline "Enter a number in the allowed range." | **Done is not blocked** (E-F11) | Code only (the cart needs an item in the preview; I did not reach it) |
| Button messages (`visitor-messages`, from "Button messages") | Book now on services: sends to (kind), number, message (300); placeholder chips; Start from a ready message; WhatsApp order from the cart (each part of the message, boxes showing the page default); live example of a delivery order | Message length 300; a blank box uses the default | Blocked by ctaProblem | Seen (visitor-messages-en-phone.png) |
| Button and title text (`page-labels`, from "Button and title text") | Groups: Section titles (services, top picks, reviews, gallery, social links, opening hours, branches, FAQs, payment options), Big word in the footer (12), Home page buttons (Save contact button, Book now on services, Call button…), Menu and cart; each box shows 0/limit and the default | limits per box (e.g. 28, 22, 18, 12, 10); English page warns about non-A–Z letters | Blocked by labelsProblem | Seen (page-labels-en-phone.png) |
| Order types and times (`order-modes`) | Per order type: on or off, "Follows opening hours" or "Its own times" or "Always on", start and stop buffers (0 to MAX), day rows | Minutes are numbers 0 to MAX | Saves via PUT /order-modes | code only |
| Wi-Fi (screen `/wifi` and the preview's Wi-Fi section) | Network name (1–32 chars); Open network switch; Password (8–63 chars, Show/Hide); Visitor form on/off; Keep visitor data (1–7 days); visitor fields list: label, type, Required, Move up/down, Remove field, Add field | Each message has a limit; "Visitor Wi-Fi is not included in your plan, so these details cannot be saved." on plans without it | Done (its own footer) → notice "Wi-Fi saved. Publish the page to show the change to customers." | Seen as text (wifi-page-en: "Wi-Fi setup", the text above). Picture not taken with the Edit view |
| Catalog-linked windows (products, categories, offers, import, photo picker) | Other agent's area | — | — | not covered |
| Empty / new card | "+ Add" cards on a list (new "سؤال جديد" for FAQ) | — | — | seen (faq) |

### States of windows
- First time / empty: a new card opens blank; Done is disabled with its reason shown above the buttons (seen for FAQ, About, Business name, Contact phone).
- Loading: the window body waits for the catalog for order deals ("Loading items"), and the Wi-Fi editor shows "Loading Wi-Fi".
- Saving: no spinner in the window; the top bar says "Saving…".
- Saved: window closes; top bar "Saved privately".
- Failed: window closes; top bar "Not saved yet" and the notice (seen).
- Conflict: notice with two choices (seen).
- Long names: counters on each field show "16/32", "40/125" (services card), etc.
- Translation: section "Arabic text · N to write" button (seen, "16 texts on your page have nothing in Arabic yet, so guests see them in English" on the Business details window).
- Locked by plan: Wi-Fi shows "Visitor Wi-Fi is not included in your plan…" (code).

### Findings
- **E-F11 (high, BUG, CONFIRMED in browser)**: Charges and offers: 140 typed as tax → the red line "أدخل رقمًا ضمن الحد المسموح." (charges-140-ar-phone.png); Done closed the window; stored tax stayed 14; on reopen the field showed 14. The owner gets no message after Done: a silent revert. Code: `validation.ts` has no order-charges case, so Done is never blocked. `editValidation` has no case for `order-charges`, so Done closes and keeps the last valid charges without a warning. (`order-charges-editor.tsx` `commit`, `validation.ts` switch.)
- **E-F26 (high, BUG, CONFIRMED in browser)**: Letters typed in Tax ("abc") leave the field empty (the input strips non-digits). Done then removed the tax from all three order types: stored orderCharges went from `taxPercent: 14` on each type to only `servicePercent` and `deliveryFeeMinor`. No message. Orders are then charged no tax after one mistyped letter.
- **E-F12 (medium, BUG, code only)**: Tax of 0 cannot be typed (minimum 0.01 with "Enter a number in the allowed range."). A person who wants 0% must leave the field empty; the message does not say so. (`parsePercent`.)
- **E-F13 (medium, FEEDBACK)**: Delete of a saved card, "Remove" of a special date, "Remove this photo", "Delete offer" (charges builder) and "Same hours every day" (which sets every day open, including closed days) act at once or on the inline confirm only for cards. Special dates, photos and offers have no confirm.
- **E-F14 (low, WORDS)**: Hours: Same hours every day sets every day open. The name does not say that closed days become open.
- **E-F15 (low, WORDS)**: "Closed today" and "Different hours today" buttons in Special dates add a special date for today, but the section text says "A day off, a holiday or different hours" (picture hours-ar-phone): the two meanings differ.
- **E-W3 (low, WORDS, code and screen)**: Social link "Other" with an empty name shows "Choose a platform." even though "Other" is already selected (`validation.ts` social-links).
- **E-F16 (medium, CROWDED)**: Services card has seven groups; with all opened it is long (about the full scroll of the window; not measured in screens of 844 px).
- **E-F17 (medium, LAYOUT)**: Opening hours time zone list is the full IANA list (about 400 names, English only, no search).
- **E-F18 (low, COMPETING)**: Rating shows stars and ".0 to .9" chips together (picture). A person may read the chips as a second rating.

---

## E3 Checkout offers ("Offers at checkout", inside the charges window) — `order-deals-editor.tsx`, `order-deal-builder.ts`

**For**: the owner, to add cart discounts (free delivery, free or cheaper items, off the whole order) with conditions.

Table of controls: each offer: name (40 max, optional); What guests get (Items free or off, Off the whole order, Free delivery); for items: They buy / They get (digits), item checkboxes with "+ All of <category>" quick buttons, "They get other items", Free or Percent off, "The cheapest units get the offer."; for whole order: Percent or amount, value; When it applies: Minimum order (optional), "Count the total after other discounts" (item offers with minimum), Order types (checkboxes, none = all), Days (checkboxes, none = all), From time / To time, First day / Last day; Delete offer (no confirm). Per offer: on/off switch (label "Offer on"). Bottom: "Whole-order discounts add up" checkbox (ticked by default); "Add an offer:" ready-made shortcuts (chips "+ …").

States: each card shows "Off", "Ended", "On now", "Not on right now", or the red line "… Not saved until it's finished." when incomplete. Overlap: amber text "… is also in ‘…’, which the cart applies first." (seen in code only).

Findings:
- **E-F19 (medium, MISLEADING, code only)**: An incomplete offer is not saved, but its card still shows its name and the sentence; the reason is only the line "Not saved until it's finished." and the model saves the other offers. Saved offers and unsaved drafts look the same until the owner checks.
- **E-F20 (medium, PURPOSE, code only)**: The card title is the sentence the builder makes; the name a guest sees is optional. The builder's own shortcuts add an offer and open it at once.
- **E-F21 (low, COMPETING)**: The guest-facing name, the sentence and the state are three lines in one button.
- **E-F22 (medium, MISSING)**: No preview of how the offer looks in the cart before Done (the Customer view shows the page, not the cart's discount line; not checked).

---

## E4 Translation panel ("Arabic text" / "English text") — `translations/`

**For**: an owner whose page shows both languages (languageSwitch on), who must write the other language for each section.

Seen (translate-panel-en-phone.png): the panel opens inside the window with keyword chips ("About · عن", "Since · منذ", "Our story · قصتنا"…), one box per text. Seen: the button at the top of a window ("Arabic text" with "N to write" count, EN page; "النص العربي" with "N متبقي" in AR). The count on the hero window said 16 texts on the whole page. Panel: keywords as chips, each text with its box in the other language, Suggest per box, Fill empty boxes. Suggestions are marked until edited; nothing saves until the section's Done. The panel was not opened in the browser (my test step timed out; **not seen**).

Findings:
- **E-F23 (medium, MISLEADING, seen)**: The count "16 texts … have nothing in Arabic yet, so guests see them in English" appears on the English owner window as "1 to write" on single sections. The total is for the whole page; the number on the button is for the section. Two numbers with different scopes.
- **E-F24 (low, WORDS, code only)**: The panel's suggestions come from a browser glossary or on-device translation; the owner is not told which source was used.

---

## E5 Guest page language (`guest-language.tsx`) — inside Business details

Controls: Guest page language chips: Arabic, English, Both; with Both, "Shows first" (Arabic or English). Note text: "Guests see English first and can switch with the EN/ع button." or "Guests see your page in … only." and the missing-text warning (seen above).

Findings: **E-F25 (low, WORDS)**: "EN/ع" is the guest-side button; the owner app uses "العربية/English". Two different switch labels for the same idea.

---

## E6 Notices, alerts and words across the area

- Status words: "Saving…", "Saved privately", "Not saved yet", "Saved", "تم الحفظ". Same idea, different words in different places (E-W1).
- E-W1 (medium, WORDS): "Saved privately" is the top bar's word for saved as a draft. Customers see nothing until Publish. The word "Saved" alone is used in the list windows ("Saved" under a list). "Saved" is not the same as "live".
- E-W2 (low, WORDS): Day names in the Arabic hours window are English because the page language is English (picture hours-ar-phone shows "Monday … Sunday" among Arabic labels).
- E-W4 (low, WORDS): Arabic "Customer view" = "عرض العميل" (ok), but "Publish whole page" = "نشر الصفحة كاملة" and the phone label "Publish" = "نشر" — ok.
- E-M1 (medium, MISLEADING): The Customer view says "As customers will see it, with your unpublished changes". A person may believe this is the live page. It is the draft; the public page does not yet show it.

---

## E7 Pages-only items not in the list above

- `pages-editor.tsx` (form-based editor): not routed (no importers). Not reviewed in detail.
- `plan-palette.tsx`: palette picker for brand colours (`/profile-palettes`). Not walked in browser; code only.
- `profile-section-editor.tsx` (apps/owner): validation at save time for the whole profile (`ownerProfileSectionValidation`); code only.
- `publish-feedback.tsx`: publish wording and slow line (seen as text).

---

## Round 2: browser proof (fixed local server)

The earlier {"error":"unauthorized"} preview frames were local setup. They are removed from this report, and first-open pictures were retaken (01-edit-en-phone.png, 04-edit-en-desktop-1280.png, 05-edit-en-320.png in editor-01/).

Browser-proved now (were "code only" before):
- **Checkout offers** (offers-empty-en-phone.png, offers-one-en-phone.png, offers-many-en-phone.png): empty state shows the add chips "+ …". One added: "Free delivery · orders of 200 EGP or more · On now", stored as `orderDeals` (`kind: free_delivery`, `minSubtotalMinor: 20000`). Twelve added: 12 cards, 12 stored; the add chips stop at 12. The "Whole-order discounts add up" box was not toggled in this run.
- **Charges** (E-F11, E-F26): tax 14 reads back "14"; 140 → error line, Done closes, stored stays 14; "abc" → field empty, Done removes the tax from every order type. Values read from the owner draft API (section profile-view, `orderCharges`).
- **Translation panel** (translate-panel-en-phone.png): see E4.
- **Footer logo**: the window shows "Change photo", Cancel, Done only (no picture).
- **Publish success and slow** (E1 table), **preview 500 and offline** (E1 table).

Still code only or not reached in this round:
- Order types and times: the cart's `cart-receive` marker (order-modes) is not on the page while the cart is empty. Not reached.
- Branches window: my test with two branches did not open a window from `[data-edit-section="branches"]`. Not reached.
- Wi-Fi window from the preview `wifi` section: no window opened in my test. Wi-Fi as a screen was read as text earlier.
- Publish with a conflict between Done and Publish: not completed (the test timed out). Conflict during Done was seen (about-conflict-en-phone.png).
- FAQ at 12+, payments, reviews beyond one, gallery beyond two: not re-run.

## E8 Guest page (the published café): every text, link, picture and its editor
Read in browser at 390 px: `/b/<slug>` home, catalog, item window, empty cart and full cart (pictures guest-home-en-phone.png, guest-catalog-en-phone.png, guest-item-window-en-phone.png, guest-cart-empty-en-phone.png, guest-cart-full-en-phone.png under editor-deep/). The three tabs are one page for the text dumps.

| Guest text or picture | Editor that changes it |
|---|---|
| Business name (large, and the top line) | Business details (profile-hero) |
| Cover, logo and footer logo images | Business details (cover, logo); Footer logo (profile-footer) |
| "EN ع" language switch | Business details → Guest page language (languageSwitch) |
| Location "Zamalek, Cairo" | Business details → Location |
| "Open now until 11:00 PM" | Derived from Opening hours (and the Open status chips in Business details) |
| Rating 4.8 | Business details → Rating |
| "Add to contacts" | Save contact button (add-contact); title also in Button and title text |
| "TODAY'S UPDATE, 15 MIN AGO" and its message | Update banner (update) |
| CALL, WHATSAPP, DIRECTIONS, REVIEWS buttons | Contact buttons (contact-actions); words in Button and title text |
| WI-FI button | Wi-Fi (wifi); word in Button and title text |
| "Services", service titles, descriptions, "Book now" buttons | Services cards; section title in Button and title text; default Book now message in Button messages |
| "Reviews", stars, quote, MAYA R., "Regular since 2022" | Customer review (reviews); title in Button and title text |
| "About <business>" heading and description | About |
| "Gallery" heading and photos | Gallery; title in Button and title text |
| "Social links", INSTAGRAM, @testcafe | Social links; title in Button and title text |
| "Opening hours", "EVERY DAY 8:00 AM - 11:00 PM" | Opening hours; title in Button and title text |
| "FAQs", question and answer | FAQ; title in Button and title text |
| "Share profile" (href #), "Save contact", "Get directions" | Get directions → Contact buttons (directions link). Save contact → Save contact button. **Share profile: no editor found** |
| "MORNING" (big footer word) | Button and title text → Big word in the footer |
| "© 2026", "POWERED BY" | **No editor** (unsure; probably fixed text) |
| "Find your next favorite.", "Browse categories", category chips, "Recommended in …", "SEE MORE" | Catalog screen (other agent) for categories and products. The "Find your next favorite" line and "SEE MORE": **no editor found** here (unsure) |
| Product names, prices (EGP), descriptions, photos | Catalog products (other agent) |
| Cart titles and buttons: "Review your items", "Your cart is empty", "Add something from the menu…", "Edit", "Remove", "Add to cart" | Button and title text (menu and cart group) for titles and buttons; the item price and "made fresh to order" are catalog |
| Cart: "How would you like…" and the receive choices | Order types and times (order-modes) |
| Cart totals, tax, service and delivery lines, currency | Charges and offers (order-charges); currency select |
| Cart discount lines | Charges and offers → Offers at checkout |
| WhatsApp order text from the cart | Button messages → WhatsApp order from the cart |
| Visitor Wi-Fi form | Wi-Fi |

Findings from E8:
- **E-F27 (medium, MISSING)**: Share profile, "Find your next favorite.", "SEE MORE", the copyright and "POWERED BY" have no editor in this area (unsure which Button and title text boxes cover them).
- **E-F28 (low, MISLEADING, code only)**: The guest page's "Open now until 11:00 PM" comes from the opening hours, so an owner who sets "Closed today" in Business details may see the page still say open (not tested).

## Not seen

- The cart-summary route into Charges and offers (needs a cart item in the preview). Code only.
- The translation panel (test step timed out). Code only.
- Preview very slow (9 s): not recorded.
- Publish with a conflict (another phone saves between Done and Publish): not seen (the test timed out).
- Order-times notice "check failed" branch and publish "no answer" branch: code only.
- Order types window, Offers window, Wi-Fi window in Edit (screen seen as text only, not as a picture), branches, footer logo, plan palette, catalog-linked windows (other agent).
- Long list of 12+ offers, branches, reviews, FAQ, gallery at 12+ items: only services at 12 seen.
- Customer view on the 1280 desktop, and all states in English for the Wi-Fi page.
- Sound, vibration, notifications: none in this area (not checked on a device).
- Pictures the coordinator asked for: missing or shaded screens. Still missing: Edit view with the template chosen on the 1280 desktop (the picker is always shown in the current shots), Publish done, the cart charges window, the translation panel, offers, Wi-Fi window pictures, the list windows at 12+ items, and a shot without the tour card in the English first open.
- Time and speed of saves: not measured.

## Round 3: windows opened by the bridge, Arabic pictures, digit tests, publish results

How: the Edit frame posts a bridge `nextap-editor:select` message with the shape from `bridge-messages.ts` (`frame.evaluate(... parent.postMessage(m, location.origin))`). This opens any window without the cart. Pictures: `shots/editor-deep/<name>-ar-phone.png`.

Windows seen (Arabic):
- **Order types and times** (order-types-ar-ar-phone.png): opens with the three types (On-site, Delivery, Pickup) as chips; Done saves through the order-modes route. **Reachable for the owner only by tapping the cart's receive section, which needs an item in the cart** (cart-receive has no marker on an empty cart). Finding E-F33 (medium, hard to find).
- **Stacking switch** (stacking-unticked-ar-phone.png): with one offer, unticking "خصومات الطلب كله تُجمع معًا" and Done stores `orderDealsBestOnly: true`. Ticked (default) stores nothing. Works.
- **Branches** (branches-0-ar, branches-1-ar, branches-3-ar): the list window opens for 0, 1 and 3 branches (pictures named above).
- **Payments** (payments-ar-ar-phone.png): InstaPay and Vodafone Cash chips.
- **Gallery** 0 photos (gallery-0-ar-ar-phone.png): "إضافة" and no photo; **6 photos** (gallery-6-ar-ar-phone.png): six photo rows.
- **Reviews list** (reviews-list-ar-ar-phone.png).
- **FAQ, 12 items** (faq-12-list-ar-ar-phone.png): the list shows all 12 questions with the "إضافة" button.
- **Page labels** (page-labels-ar): groups (section titles, footer word, home buttons, menu and cart, offers) with limits 0/28, 0/12, 0/22, 0/18, 0/10, 0/32, 0/14.
- **Visitor messages** (visitor-messages-ar): Book now sends to (واتساب, اتصال, رسالة SMS, بريد, رابط, رقم واتساب), message box 0/300, chips "+ اسم النشاط", "+ الخدمة", "+ السعر", "+ الفرع", "+ رابط الصفحة", WhatsApp order-from-cart parts.
- **Footer logo** (footer-logo-ar): "تغيير الصورة", إلغاء, تم.
- **Wi-Fi in the Edit view** (wifi-edit-ar-phone.png): network name, open network, password with "إظهار", visitor form. Test typed 33 characters into the first text box (wifi-name-33-ar-phone.png); whether the value was really entered is **unsure** (innerText does not show values). No limit message seen after Done.
- **Palette**: not reached (no opening route found in the Edit preview). Not seen.
- **Wi-Fi in Customer view**: not reached in this round.

Arabic digits (the new bug). Typed ١٤ (Arabic-Indic digits) in:
- Tax, service (%), delivery fee: the field shows empty after typing. Done stored `orderCharges: {}`: tax, service and delivery fee all removed (E-F29).
- Offer minimum (offer from the shortcut, which starts with a 200 EGP minimum): the field shows empty; Done stored the offer with no minimum, so it applies to every order (E-F30).
- Service price (card 0, was "60.00 EGP"): empty field; stored price "" (E-F31).
- Offer discount (percent or amount off the whole order): **not reached** this round (my step was lost in a timed-out run). Not tested.

Publish (EN, published café, the order-times sheet was confirmed first):
- Failed: POST /publish answered 500 (test route). Notice: "We couldn't confirm that it was published; it may have worked. Check your page, or publish again." The top bar still says "Saved privately". No retry button (E-F34, medium; the sentence itself is product text).
- Conflict: draft changed through the owner API after load; the Worker answered and the notice reads "This changed since you opened it. Reload and try again." The top bar still says "Saved privately", and the notice has no Reload button (E-F35, medium).

## Reviewer corrections (these win over the text above)
- **NEW BUG, high (CONFIRMED in browser, Round 3): Arabic digits are deleted.** Six number fields keep only 0-9, so typing "١٤" gives an empty field; for charges, empty means "no charge", so the tax is removed. Fields: tax, service, delivery fee (`order-charges-editor.tsx:147,185,191`), offer discount and minimum (`order-deals-editor.tsx:195,201`), service price (`card-item-editor.tsx:82`). The helper that converts Arabic digits already exists: `apps/owner/number-text.ts` `decimalText`.
- E-F26 "letters remove the tax" is lower than stated: letters are filtered out, the field is visibly empty, and empty means no charge. The high part is the Arabic digits above.
- E-F11 stands: 140 shows an error, Done still closes, and the last valid number typed on the way (14) stays.
- "Raw 'preview failed' text" was the test's own reply, not the product's. What stands: the frame shows whatever the server answered, with no retry, and the top bar says nothing.
