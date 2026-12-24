# Area H report: Owner Home, Orders, Reports, and access (owner app)

Round 2 (this version) adds full tables for navigation, Home, arrival of orders, no staff phone, order history, Arabic, desktop, 320 px, and URL requests. Round 1 findings are kept where still true.

Scope: Home (overview), side menu, Actions palette, business switcher, top bar, + quick-actions menu, Orders now card and stop sheet, Order history (keep notice, export reminder, clear dialog, "Being made" list, order card), Share & QR code, Wi-Fi sign-ups, Plan & usage, Change page link, team-member views. **Analytics pages were handed to another agent: partial notes only (section 16b).**

## 0. Method and evidence

- Browser: iPhone 13 size (390 x 844) unless marked; desktop 1280 x 800; 320 x 568 for narrow. Reduced motion. Local demo data. Every café is its own "Morning Bun <id>".
- Pictures: `audit/ownerhome/shots/ownerhome/` (about 115 files). Full-page pictures are tall: Home heights are in section 6, others in section 19.
- Text and status codes: `audit/ownerhome/notes.jsonl`.
- Specs (ownerhome folder only): `h-helpers.ts`, `home-a.spec.ts`, `home-b.spec.ts`, `orders-a.spec.ts`, `orders-b.spec.ts`, `share-leads.spec.ts`, `share-desktop.spec.ts`, `usage-requests-access.spec.ts`, `states-home-ar.spec.ts`, `states-history.spec.ts`, `live-arrival.spec.ts`, `guest-no-staff.spec.ts`, `wide-and-urls.spec.ts`.
- **Seeded:** order history rows are written by the test into the phone's IndexedDB (dev runs no service worker). Prices in the seed were in the wrong unit (EGP 1.50 shown for 150 minor units). Treat seeded prices as wrong, not as a finding.
- **Not seen in the browser** items are marked "code" (read in code only) or "not seen".
- Labels: PURPOSE, COMPETING, CROWDED, SPEED, FEEDBACK, MOTION, WORDS, LAYOUT, DUPLICATE, BUG, MISLEADING, MISSING.

---

## 1. Side menu (every entry in order)

Source: `apps/owner/workspace.tsx` (navGroups), `apps/owner/ui.tsx` (labels), `apps/shared/app-shell.tsx`. "Member" = a team member with only Page read, unless noted. The side menu does not hide any item by permission or tier (code); the screen decides.

| # | Group (EN / AR) | English | Arabic | Opens | Tier 1 | Tier 2 | Tier 3 | Tier 4 | Member without permission | Branch page | Main page of a business with branches |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Orders / الطلبات | Order history | سجل الطلبات | order-history | shown; screen works (local) | same | same | same | shown; screen works (a-03: opens) | shown | group hidden; screen shows "This is set up for each branch" (code) |
| 2 | Orders | Loyalty stamps | أختام الولاء | loyalty | shown; screen locked (code: tier 4) | locked (code) | locked (code) | opens | shown; screen decides (not checked) | shown | group hidden; branch note |
| 3 | Orders | Pager devices | أجهزة الاستدعاء | pager-devices | shown; tier lock not checked | not checked | not checked | opens | not checked | shown | group hidden; branch note |
| 4 | Start / البداية | Home | الرئيسية | overview | shown | shown | shown | shown | shown; actions visible but not all usable (see Home) | shown | shown |
| 5 | Start | Share & QR code | المشاركة ورمز QR | share | shown | shown | shown | shown | shown (not checked) | shown | shown |
| 6 | Start | How to use | طريقة الاستخدام | help | shown | shown | shown | shown | shown | shown | shown |
| 7 | Your page / صفحتك | Pages | الصفحات | pages (live editor) | shown | shown | shown | shown | shown (not checked) | shown | shown |
| 8 | Your page | Products | المنتجات | catalog | shown; catalog feature starts at tier 2 (code) | opens | opens | opens | shown (not checked) | shown | shown |
| 9 | Your page | Planned changes | تغييرات مجدولة | schedules | shown | shown | shown | shown | shown (not checked) | shown | shown |
| 10 | Your page | Media | الوسائط | media | shown | shown | shown | shown | shown (not checked) | shown | shown |
| 11 | Customers / العملاء | Stats | الإحصائيات | analytics (another agent) | shown; tap counts locked below tier 3 (code) | same | opens | opens | shown (not checked) | shown | shown |
| 12 | Customers | Wi-Fi sign-ups | تسجيلات الواي فاي | leads | shown (not checked at tier 1) | shown | shown | shown | opens for Wi-Fi sign-ups member (a-02 list shows it) | shown | shown |
| 13 | Settings / الإعدادات | Wi-Fi setup | إعداد Wi-Fi | wifi | shown | shown | shown | shown | shown | shown | shown |
| 14 | Settings | Change page link | تغيير رابط الصفحة | requests | shown | shown | shown | shown | shown | shown | shown |
| 15 | Settings | People & access | الأشخاص والصلاحيات | collaborators | shown | shown | shown | shown | shown (not checked) | shown | shown |
| 16 | Settings | Plan & usage | الخطة والاستخدام | usage | shown | shown | shown | shown | shown | shown | shown |
| 17 | footer | Contact NexTap | كلّم NexTap | WhatsApp link, new tab (code) | shown | shown | shown | shown | shown | shown | shown |

Notes:
- Group order in the menu: Orders (only in-store pages, above Start), Start, Your page, Customers, Settings. Arabic group names: البداية, صفحتك, العملاء, الإعدادات.
- The Sign out button is not in the side menu. It is only in the business switcher (section 4).
- The logo at the top of the side menu ("N" and "NexTap Owner") links to "/" (code: this goes to the access landing page, not Home).
- Hidden text "Sidebar | Displays the mobile sidebar." exists for screen readers (not visible).
- **MISLEADING (WORDS):** "Wi-Fi setup" (Settings) and "Wi-Fi sign-ups" (Customers) sit in different groups with similar names.
- **WORDS:** "Planned changes" and "Stats" do not say what they hold. Arabic "الإحصائيات" likewise.
- **DUPLICATE:** "Share & QR code" appears in the side menu, the Home list, and the + menu.
- Tier and permission gating is per screen. Not all tier and member cases were opened in the browser (marked "not checked").

---

## 2. Top bar (every control)

| Control | EN | AR | Shown where | Notes |
|---|---|---|---|---|
| Sidebar toggle | aria "Toggle navigation" | aria "إظهار أو إخفاء القائمة" | every screen | On a phone it opens the side menu. Its visible text in Arabic mode was English "Toggle Sidebar" (screen-reader text, seen in innerText; WORDS, low). |
| Language button | shows "العربية" (EN mode) / "English" (AR mode) | same | every screen except the live editor | Switches language and keeps it after reload (code). |
| Actions | "Actions" (aria "Open action palette") | "الإجراءات" (aria "فتح قائمة الإجراءات") | every screen | Opens the palette (section 3). Desktop shows Ctrl K (⌘ K on Mac); hidden on phones. |
| Business switcher | business name, or "Business" if not loaded (aria "Switch business") | name, or "النشاط التجاري" (aria "تغيير النشاط التجاري") | overview bar | Menu in section 4. |
| Quick actions (+) | phone: round + button (aria "Open quick actions"); wider: "Quick actions" button | "فتح الإجراءات السريعة" / "إجراءات سريعة" | every screen except Help and Wi-Fi setup (phone) | Entries in section 5. Hidden while a text field has focus (code: `isTypingField`). |
| Context line | building icon + business name / pin icon + page title; fallback "Business" / "Page" (EN), "النشاط التجاري" / "الصفحة" (AR) | same | every screen except the live editor | |
| Demo notice | "Local demo owner — synthetic data only…" | same | local demo owners only | Not for real owners. |
| Update banner | "A new version of NexTap is ready." Update / Later | same | production only (code) | Not visible in dev (h-home-19). |

- **LAYOUT (seen):** On a phone the top bar holds the sidebar toggle, language button and Actions. The business name and page title sit on the next line and truncate ("...rning Bun eb…" in ar-h10).
- **MISLEADING (WORDS, low):** The language button reads "English" while the app is in Arabic. Correct for a switch, but the button does not say which language is current.

---

## 3. Actions palette (every command)

Opened by the Actions button or Ctrl/⌘ K. Title "Actions" / "قائمة الإجراءات". Search "Find an action…" / "ابحث عن إجراء…". Empty result "No matching actions." / "لا توجد إجراءات مطابقة."

The palette has one command per side-menu item (same names, same order), plus the language switch. Orders items appear only on in-store pages.

| Command (EN) | Command (AR) | Group | Opens |
|---|---|---|---|
| Order history | سجل الطلبات | Orders | order-history (in-store only) |
| Loyalty stamps | أختام الولاء | Orders | loyalty (in-store only) |
| Pager devices | أجهزة الاستدعاء | Orders | pager-devices (in-store only) |
| Home | الرئيسية | Start | overview |
| Share & QR code | المشاركة ورمز QR | Start | share |
| How to use | طريقة الاستخدام | Start | help |
| Pages | الصفحات | Your page | pages |
| Products | المنتجات | Your page | catalog |
| Planned changes | تغييرات مجدولة | Your page | schedules |
| Media | الوسائط | Your page | media |
| Stats | الإحصائيات | Customers | analytics (another agent) |
| Wi-Fi sign-ups | تسجيلات الواي فاي | Customers | leads |
| Wi-Fi setup | إعداد Wi-Fi | Settings | wifi |
| Change page link | تغيير رابط الصفحة | Settings | requests |
| People & access | الأشخاص والصلاحيات | Settings | collaborators |
| Plan & usage | الخطة والاستخدام | Settings | usage |
| Language switch | العربية / English | General / عام | switches language (no screen) |

- Seen in the browser: EN list (h-home-17, H-home-9 notes) and AR list (ar-h13-palette-ar notes).
- **COMPETING (minor):** The palette shows all screens with no suggestion for the current screen. The + menu handles per-screen actions; the two menus do not repeat.
- **MISSING (minor):** No search on how-to or "what can I do here" text inside the palette.
- Members see the same palette (code). Not checked in the browser.

---

## 4. Business and page switcher

Opened from the business name in the top bar.

| Item | EN | AR | When shown | Action |
|---|---|---|---|---|
| Group title | Accessible businesses | الأنشطة المتاحة | always | none |
| Business row | business name + role: Owner / Team member (المالك / عضو في الفريق) | same | one row per business the person can open | opens that business's first page on Home |
| Page rows | page titles | page titles | only for the business you are in | opens that page on Home |
| Retry | Retry access list | إعادة تحميل قائمة الوصول | only when the business list failed to load (code) | reloads the list |
| Sign out | Sign out | تسجيل الخروج | always, last item | signs out |

Seen in the browser:
- One business (h-home-20): one row, role Owner, sign out at the bottom.
- Several businesses (ar-h09): 320 menu items. **Environment artifact:** the demo owner sees every test café. A real owner sees a few.
- Failed load (ar-h10): Home loses its Orders card, Orders group and pager items with no message; see section 10e.

- **MISSING (only with many businesses):** No search and no paging in the list.
- **COMPETING (code):** Choosing another business lands on its Home, not on the screen you were on.

---

## 5. + quick-actions menu (every entry, by screen)

Title "On this screen" / "في هذه الشاشة". An entry shows only when its control is on the screen and enabled, or when it opens another screen. Pager-only entries are hidden on pages that do not run in store.

| Screen | Entry (EN) | Entry (AR) | Kind | Shown when |
|---|---|---|---|---|
| Home | Copy workspace link | نسخ رابط مساحة العمل | presses the Home copy button | always on Home |
| Home | Edit profile | تحرير الملف | opens Pages | always |
| Home | Share & QR code | المشاركة ورمز QR | opens Share | always |
| Share | Edit profile; Manage catalog | تحرير الملف; إدارة الكتالوج | opens | always |
| Products | Add product; Mark items sold out; Add category; Schedule an offer | إضافة منتج; تحديد الأصناف النافدة; إضافة فئة; جدولة عرض | presses or opens | when the control exists |
| Planned changes | New schedule; Manage catalog | جدول جديد; إدارة الكتالوج | presses or opens | when the control exists |
| Media | Add an item photo; Change cover or logo | إضافة صورة صنف; تغيير الغلاف أو الشعار | opens | always |
| Stats (other agent) | Share & QR code; Open leads | | opens | always |
| Wi-Fi sign-ups | Export CSV; Guest Wi-Fi form | تصدير CSV; نموذج Wi-Fi للعملاء | presses or opens | when the control exists |
| Wi-Fi setup | Open leads | فتح العملاء المحتملين | opens | always |
| Pager devices | Connect this device; Send test ring; Counter mode; Order history | ربط هذا الجهاز; إرسال رنة تجريبية; وضع الكاونتر; سجل الطلبات | presses or opens | in-store pages |
| Order history | Download CSV; Show today; Pager devices | تنزيل CSV; عرض اليوم; أجهزة الاستدعاء | presses or opens | in-store pages (pager entry) |
| Loyalty | Order history; Pager devices | | opens | in-store pages |
| People & access | Invite collaborator | دعوة متعاون | presses | when the control exists |
| Any other screen | Pager devices; Manage catalog; Share & QR code | | opens | pager entry hidden when not in store |

- **MISLEADING:** Home has "Copy workspace link" in the + menu and "Copy the editing link" as the button. Both copy the owner's editing address, not the guest page. Use one name and say "for your team".
- **DUPLICATE:** Home's + menu repeats its own list and the side menu.
- Not tested in browser: the + menu on Products, Planned changes and People & access (code only).

---

## 6. Home (overview): every card, line and button

Source: `apps/owner/screens/overview.tsx`, `onboarding/home-cards.tsx`, `order-stops/*`, `order-history/made-orders.tsx`. Measured in browser unless marked.

| Element | EN | AR | Shown when | Notes |
|---|---|---|---|---|
| Title and line | Home; "Pick what you want to do." | الرئيسية; "اختر ما تريد فعله." | always | |
| Show me this page | Show me this page | وريني الصفحة دي | always | Starts the tour. |
| Edit your page (primary) | Edit your page | تعديل صفحتك | always | Opens Pages. |
| Copy the editing link | Copy the editing link | نسخ رابط التعديل | always | Copies the staff editing address (MISLEADING, section 5). |
| Orders now card | Orders now | الطلبات دلوقتي (AR text in picture: "الطلبات دلوقتي") | in-store page, tier 3 and 4 only (tier 1 and 2 hidden) | Lines below. |
| Line: On-site | On-site | الطلب داخل المكان | when the page has on-site orders | "Open" pill (AR "مفتوح"), or red "Stopped until 4:00 AM" (AR "واقف لحد 4:00 ص") plus "Turn on" button. |
| Line: Delivery | Delivery | التوصيل | when delivery is set | same |
| Line: Pickup | Pickup | الاستلام | when pickup is set | same; salon pages show booking requests instead (code). |
| Stop orders button | Stop orders | وقف الطلبات | when at least one line is open and can stop | Opens the stop sheet (section 7). |
| All stopped line state | Stopped until you turn it on | واقف لحد ما تشغّل | after "Until I turn it on" | seen: ar-h04 |
| Publish first (code) | "Publish your page once. After that you can stop orders." | | page never published | not seen in browser |
| Checklist | Get your page ready for customers | جهّز صفحتك للزباين | page setup done (not wizard) and not hidden | Progress count "n of N". |
| Checklist: Add your menu | Add your menu | ضيف المنيو | tier 2 and up | ticked when a menu exists |
| Checklist: Set your opening hours | Set your opening hours | حدد مواعيد الشغل | always | |
| Checklist: Set up Wi-Fi | Set up Wi-Fi | جهّز الواي فاي | when Wi-Fi is available | shown on tier 1 too |
| Checklist: Get your QR code | Get your QR code | خد رمز QR | always | **MISLEADING:** ticked by opening the QR screen once (code: `nextap.owner.qr-opened`). |
| Checklist: Hide | Hide | إخفاء | always | Stored per phone (code). |
| Setup wizard redirect | (page goes to setup) | | page never published and setup not done | Outside the workspace: no Home. Seen: h-home-01 (EN), ar-h01 (AR). |
| Resume card (code) | Finish setting up your page; Continue | كمّل تجهيز صفحتك; كمّل | published, setup not finished (code) | not seen in browser |
| What do you want to do? | What do you want to do? | ماذا تريد أن تفعل؟ | always | List below. |
| List: Order history | Order history | سجل الطلبات | in-store pages | |
| List: Loyalty stamps | Loyalty stamps | أختام الولاء | in-store pages | shown on tier 1 with no lock (MISLEADING) |
| List: Pager devices | Pager devices | أجهزة الاستدعاء | in-store pages | |
| List: Share & QR code | Share & QR code | المشاركة ورمز QR | always | |
| List: Products | Products | المنتجات | always | |
| List: Pages | Pages | الصفحات | always | |
| List: Planned changes | Planned changes | تغييرات مجدولة | always | |
| List: Wi-Fi setup | Wi-Fi setup | إعداد Wi-Fi | always | |
| List: Wi-Fi sign-ups | Wi-Fi sign-ups | تسجيلات الواي فاي | always | |
| List: How to use | How to use | طريقة الاستخدام | always | |
| Not on Home list | Stats, Media, Change page link, People & access, Plan & usage | | — | reach them from the side menu |
| "Being made" list (folded) | Being made (n); Ready, not collected (n); Received (n) | (AR wording not checked) | in-store page, idle, when orders are open | Hidden when empty (o-18, o-19). o-20 captured, not reviewed in detail. |
| Export reminder bar | "N orders on this phone aren't downloaded yet…" Download CSV / Later | | in-store pages, once a day, idle (code: shown on Home too) | Not seen on Home in browser (no orders). |
| Tour offer | New here? See this page in N steps; Show me / No thanks | أول مرة هنا؟ شوف الصفحة دي في 5 خطوات; وريني / لا، شكرًا | first visit (h-home-21, H-home-11 counted 1) | Covers part of the page in some pictures (s-03). |
| + button | Open quick actions | فتح الإجراءات السريعة | phone, not on Wi-Fi setup or Help | Covers the right edge of rows (LAYOUT). |
| Demo notice | | | demo owners only | |

**Page height (full page, 390 px):**

| Home state | Height | Screens (844 px) |
|---|---|---|
| Live, owner, tier 3 (h-home-tier3-en) | 1752 px | 2.1 |
| Live, tier 4 (h-home-tier4-en) | 1752 px | 2.1 |
| Live, tier 1 (h-home-tier1-en) | 1420 px | 1.7 |
| Live, tier 2 (h-home-tier2-en) | 1468 px | 1.7 |
| Checklist hidden (h-home-04) | 1448 px | 1.7 |
| Saved edits not published (h-home-05, EN) | 1752 px | 2.1 |
| Saved edits not published (ar-h03, AR) | 1752 px | 2.1 |
| One type stopped (h-home-10, EN; ar-h04, AR) | 1752 px | 2.1 |
| All stopped until turned on (ar-h04) | 1752 px | 2.1 |
| Stopped and turned on again (h-home-14) | 1768 px | 2.1 |
| Member with page read (a-01) | 1404 px | 1.7 |
| Member with Wi-Fi sign-ups (a-02) | 1236 px | 1.5 |
| Tier 1, AR (ar-h06) | 1420 px | 1.7 |
| Tier 2, AR (ar-h06) | 1468 px | 1.7 |
| Member page read, AR (ar-h08) | 1420 px | 1.7 |
| Live with 7 orders (o-20) | 1752 px | 2.1 |
| Desktop 1280, live (d-home-desktop-1280-en) | 1244 px | 1.5 |
| 320 px wide, live (n-home-320-en) | 1808 px | 2.1 |
| Brand-new page (wizard, ar-h01) | 844 px | 1.0 (one screen, no Home) |

- **CROWDED:** A live café Home is about 2 phone screens. The list "What do you want to do?" starts below the first screen.
- **Horizontal scroll:** none on 320 px (scroll width 320 for Home and history).

**Home findings (round 2 additions):**
- **MISLEADING:** Team member with page read (a-01, a-02): Home shows "Edit your page", the checklist, and links they cannot use. Not verified what a tap shows.
- **MISSING:** No page status on Home ("live", "not live", "changes not published"). h-home-05 has saved edits not published and Home shows nothing (EN and AR).
- **MISSING:** No warning on Home that no staff phone is connected (see section 9: a guest order is refused, the owner sees nothing).
- **WORDS:** "Open" pills next to On-site, Delivery and Pickup mean "taking orders", but they read like buttons.
- **LAYOUT:** The + button covers the right end of checklist and list rows.

---

## 7. Orders now: stop sheet and states

| Element | EN | AR | Notes |
|---|---|---|---|
| Sheet title | Stop orders | وقف الطلبات | no close (X); Cancel only |
| "What stops?" | All orders, then each type | | the list hides when only one type exists (code) |
| "Until when?" | 30 minutes; Rest of today; Until I turn it on | | "Rest of today" ends 4:00 AM café time (ar-h04: "4:00 ص") |
| Submit | Stop delivery, etc. | | disabled until a choice is made (H-home-6: disabled first) |
| Errors | Orders could not be read.; Not saved. Try again.; No internet connection… | | code |

- **MISLEADING (WORDS):** "Rest of today" means 4:00 AM the next morning in café time. The option does not show that time before you tap.
- **MISSING:** No reminder when orders stay stopped (for example from another screen). Only Home shows the red state.
- **MISSING (not checked):** Whether staff phones or the cashier see that orders are stopped.

---

## 8. Arriving orders (owner has the app open)

Tested with the same ring message the service worker sends (`deliverToCounter`, `ringMessage` in `tests/e2e/journey-cashier.ts`). Source: `apps/owner/public/pager-sw.js`, `apps/owner/counter-ring/store.ts`, `counter-ring-host.tsx`.

| Case | What the owner sees | Typing kept? | Test |
|---|---|---|---|
| On Home, counter mode off (default) | **Nothing changes on the page.** No text change, no ring (la1-changed: "no change"). In production the service worker shows a system notification, with sound and vibration, and the page does not change (code). | not affected | LA-1 |
| While typing a product name, counter mode off | Nothing changes. Typed text kept: "Typing test cake". | yes | LA-2 |
| On Home, counter mode on | **Tap gate first:** "Tap anywhere to turn the ring on" (la-03). After the tap, a **full-screen red ring**: "New order", "Table 4 · Mona", "1× Flat white", button **Got it** (la-04). The ring replaces the screen; the page stays underneath. Sound: looping ring until tapped (code; not heard in test). | n/a | LA-3 |
| While typing a product name, counter mode on | Full-screen ring appears (la-05). Typed text kept: "Typing test cake". | yes | LA-4 |
| With Stop orders sheet open, counter mode on | **Inconclusive:** the test could not confirm the sheet was open when the ring came (sheet check read 0). Rerun needed. | — | LA-5 |
| In Wi-Fi sign-ups search, counter mode off | Nothing changes. Typed text kept: "Sara". | yes | LA-6 |

- **MISSING (important):** With counter mode off, an order that arrives while the owner is on Home or typing shows nothing inside the app. The owner only learns of it from the system notification (production), or by opening Order history.
- **FEEDBACK:** In counter mode the ring covers the whole screen. It takes the owner off the screen they were on, even while typing (la-05). Typed text survives, but the owner cannot see the field.
- **CROWDED:** Counter ring shows one order at a time on a phone (la-04: most of the screen is red and empty).
- **WORDS:** "Got it" closes the ring; the order stays in the list (code: "Not confirmed" list). The owner is not told where it went.

---

## 9. No staff phone connected: what the customer and the owner see

Test G-1: real guest page (Worker, `/b/<slug>`), one item, on-site table order, no pager device connected. Source: `journey-guest.ts` (`sendTableOrder`), Worker `/api/pager/:slug`.

**What the Worker answers:** `503 {"error":"staff_unavailable"}` (g1-api-status).

**What the customer reads** (g-01 picture, after "Send"):
- Stamp text: **"Not sent"**.
- Dialog: "Not sent" / "Show this to your waiter" / "Table 3 · 57.46 EGP" / buttons **Order code** and **Done**.

- **MISLEADING (serious):** The customer is told to show the code to the waiter, but the order was not sent to any staff phone. Nothing tells the customer that the café cannot take orders right now. The line "Show this to your waiter" suggests the waiter will get it.
- **MISSING:** No message to the customer like "the café cannot take orders right now, please ask a waiter". (Copy not checked beyond this dialog.)

**What the owner sees** (g-02, g-03):
- Home: unchanged: "Orders now" still shows On-site, Delivery and Pickup as **Open** (g1-owner-home-text). No warning that the order failed.
- Order history: **"No orders on this phone yet"** (g-03). The refused order leaves no trace anywhere on the owner side.

- **MISSING (serious):** There is no record of a refused guest order on the owner side (Home, history, or a notice). The owner cannot tell that customers tried to order and failed.
- **MISSING:** No "no staff phone connected" warning on Home or in Pager devices (not opened here).

---

## 10. Order history: every button, filter and row state

Source: `apps/owner/screens/order-history.tsx`, `order-history/*.ts(x)`, `pager-sw.js`. Storage: IndexedDB `nextap-orders`, 60 days, newest 5,000, saved on this phone only.

### 10a. Buttons and filters

| Element | EN | AR | State | Result (browser) |
|---|---|---|---|---|
| How to do this | How to do this | طريقة العمل | always | link to help |
| Show me this page | Show me this page | وريني الصفحة دي | always | tour |
| Download CSV | Download CSV | تنزيل CSV | enabled when at least one order (code: disabled when empty) | downloads `orders-<date>.csv` (O-5) |
| Share CSV | Share CSV | | only when the browser can share files (code) | not visible in headless |
| Clear history | Clear history | مسح السجل | always | opens the clear dialog |
| Range: Last 7 days | Last 7 days | آخر 7 أيام | always | 7 orders · 10 items (test rows, all within an hour) |
| Range: Last 30 days | Last 30 days | آخر 30 يومًا | always | same |
| Range: Today | Today | اليوم | default | same |
| Range: All kept | All kept | كل المحفوظ | always | same |
| Summary | "N orders · M items" | | when rows exist | no money total (MISSING) |
| Open (per row) | Open | فتح | every row | opens the order card at the top of the screen (URL gets `#order=…`) |
| Show more | Show more | | more than 30 rows | 30 at a time (o-07: 120 rows) |
| Chat / Call | Chat; Call | | delivery and pickup rows | WhatsApp chat and phone call links |
| Keep notice | "Saved only on this phone" + warning + keep line | | always | section 10d |
| Clear dialog | "Clear this page's order history on this phone?" | | after Clear history | **Clear** (red, top) and **Keep** (grey) (o-16). Keep = cancel. |
| After clear | "N orders removed from this phone." | | after Clear | o-17 |
| Empty | "No orders on this phone yet" + "Orders appear here once this phone gets them as pager notifications. Test rings are not kept." | | none stored | g-03, o-01 |
| Empty range | "No orders in this time range." | | a range with no rows | code |
| Failed | "That didn't work. Try again." | | a save or clear fails | code (`setNotice`) |

- The range buttons gave the same count in the test because every test row was inside the last hour. A real range test needs older rows.
- **MISSING:** No totals for the range (money), no count of cancelled orders, no end-of-day view (section 18).
- **COMPETING (minor):** Clear history sits beside Download CSV in the same style (o-11).

### 10b. Row states

| Badge | Meaning (as shown) | Seen |
|---|---|---|
| (none) | open or done with no marker | o-11 |
| Done | confirmed | o-11 |
| Ignored | ignored by staff | o-11, oh-07 |
| Stamped | loyalty stamp given | o-11 |
| Cancelled by guest | guest cancelled | o-11 |
| Check | flagged for a second look | o-11, oh-07 |
| Late | open and old enough (open card; threshold not checked) | oh-07 (both) |

- **WORDS:** "Check" is not explained. "Ignored" does not say who ignored it. "Stamped" is not explained.
- **MISSING:** A cancelled-by-staff badge (not seen; code path exists).

### 10c. Order card (after Open): on-site, delivery, pickup

| Kind | What the card shows | Picture |
|---|---|---|
| Delivery (Mona) | Title "Delivery · Mona", badge **Late**, "Received at 12:55", **Close**; items "2× Croissant"; box: Delivery address, Building / floor / apartment, Delivery instructions, Offers, Note; Subtotal, Delivery fee, Total (values in the seed were wrong unit); "Guest's number" with WhatsApp and Call; buttons **Confirm order** and **Ignore (fake order)** | oh-07-open-mona-detail-en |
| Pickup (Omar) | "Pickup · Omar", **Late**, items "1× Cold brew", box with "Pickup: 18:30", Guest's number, WhatsApp, Call; **Confirm order** and **Ignore (fake order)** | oh-07-open-omar-detail-en |
| On-site (table) | Not captured as a picture in this round. Code: table number in the heading. | not seen |

- **WORDS (serious):** The second button says **"Ignore (fake order)"**. Staff use it for real orders as well; "fake" suggests spam. Use "Ignore order".
- **CROWDED:** The card is long, and the keep notice follows it, so the list starts about 2.7 phone screens down.
- **LAYOUT:** The + button sits on top of the card and the keep notice text on the right edge (oh-07).

### 10d. Storage and keep-notice variants

| Variant | Test | Top warning | Keep line | Picture |
|---|---|---|---|---|
| iPhone, Safari tab, storage not kept | OH-1 | "You opened this in a Safari tab. The pager saves orders in the NexTap app on your Home Screen, so open it from there to see and download them." | "Not downloaded on this phone yet. This phone didn't promise to keep them when space runs low, so download often." | oh-01 |
| iPhone, installed app, storage kept | OH-2 | none | "This iPhone agreed to keep them when space runs low. You can undo that by removing the app from the Home Screen, which also deletes the orders here, so download them first." (code wording) | oh-02 |
| Android Chrome, storage not kept | OH-3 | none | "Not downloaded…" line (not kept) | oh-03 |
| Computer browser, storage kept | OH-4 | none | "This browser agreed to keep them…" (code) | oh-04 |
| Storage blocked (AR) | OH-5 | red line: "This browser can't save orders on this phone." | — (list empty) | oh-05 |

Shared text in every variant: "Saved only on this phone. These orders are not on NexTap's server. They can be lost if Safari's website data is cleared or the phone runs very low on space, and the iPhone can delete a website's data after about a week without opening it. Another phone or web address has its own list. Download the CSV regularly, for example every day."

- **CROWDED:** The keep notice is about a third of the screen (oh-01: 1840 px total page, the notice is about 500 px). The Safari warning repeats the "saved only on this phone" text.
- **WORDS:** "This phone didn't promise to keep them when space runs low" is unclear.
- **MISSING (lost phone):** No copy on NexTap's server. The CSV is the only backup. Nothing reminds the owner to back up before a phone change (the export reminder is hidden on this screen by design).

### 10e. Offline and failed

- **Offline:** OH-7 went offline, then clicked "Last 30 days": the picture is **blank white** (oh-08). AR-H12 (offline, then open Products) is also **blank white** (ar-h12-offline-products-ar). The page error captured in AR-H12: `Failed to fetch dynamically imported module: …/order-history/export-reminder.tsx` (a lazy-loaded module that is not in memory yet). The screen then goes blank and shows no message. **BUG (observed):** the app has no offline message and no error screen; a screen that was not loaded before goes blank when the network drops. Order history itself is local, so it could work offline (OH-7 error not captured).
- **Failed load of the business list (AR-H10), reproduced (ar-h10-failed-business-list-ar):** Home still loads, but the **Orders now card, the Orders group in the side menu and the order items (Order history, Loyalty stamps, Pager devices) disappear** and the names fall back to "النشاط التجاري" and "الصفحة". No message on Home. The only sign is the switcher menu's "Retry access list". **MISLEADING:** a café with a failed business list looks like a café with no in-store orders.
- **Failed load of the orders-card read (AR-H11): not reproduced.** My first route also matched the dev module `order-stops/order-stops-card` and broke the Home module, which blanked the page. That blank was my test's mistake, not the product's (page error: "Failed to fetch dynamically imported module …/screens/overview.tsx"). A route limited to the API path did not change the response either (Home loaded with "مفتوح" on each line). Cause unknown; the card's own error text was not seen.

---

## 11. Export reminder, "Being made", clear dialog

- Export reminder (o-15, EN): amber bar, "N orders on this phone aren't downloaded yet", Download CSV and Later. Once a day, when idle, on in-store pages (not on Order history). **Words OK.**
- "Being made" (o-18, o-19, o-20): folded groups; empty when nothing is open. Rows show Open or Close and "N min left" or "Due now" (code). o-20 captured, not reviewed in detail.
- Clear dialog (o-16): title "Clear this page's order history on this phone?"; text "This removes the saved orders from this phone only. Other phones keep theirs. It can't be undone. Download the CSV first if you still need them." Good wording. **WORDS:** the grey "Keep" button means Cancel.

---

## 12. Share & QR code

| Element | EN | AR | Notes |
|---|---|---|---|
| Title and line | Share & QR code; "Your page's link and QR code to share, print or download. Each branch has its own." | المشاركة ورمز QR | |
| Branch buttons | one per page | | only when more than one page |
| QR | QR code with the page's address (about 240 px) | | |
| Address line | address | | |
| Not-live note | "This page isn't live yet. The link and code will open it once it's published." | | only when not published |
| Buttons | Share; Copy link; Print QR; PNG; SVG | (AR wording not checked) | enabled even when not live |
| Status | "Link copied."; "Copy didn't work here…" | | |

Seen: EN (s-01), AR (s-02), not live (S-2 text, s-03), main page with branch (s-04), branch (s-05), desktop 1280 (s-07).

- **MISLEADING (main):** When the page is not live, Share, Copy link, Print QR, PNG and SVG are all enabled (notes: share-buttons-disabled = false). A guest who opens the link gets a page that is not live. The amber note is the only warning.
- **CROWDED:** On a fresh visit the tour card covers the buttons (s-03).
- **Not seen:** the printed QR and the PNG/SVG file contents.

---

## 13. Wi-Fi sign-ups

Round 2 result: the search and filters work (L-1, L-2, LA-6).

| Element | EN | AR | Notes |
|---|---|---|---|
| Title and line | Wi-Fi sign-ups; "People who filled in your Wi-Fi form. Old, expired sign-ups are not shown." | تسجيلات الواي فاي; "من ملأوا نموذج الواي فاي في صفحتك. لا تظهر التسجيلات القديمة المنتهية." | |
| Export CSV | Export CSV | تصدير CSV | CSV columns: id, created_at, Name, Phone (L-1) |
| Search | "Search submitted text" (placeholder) | | typed text kept under counter ring |
| Source | "All Wi-Fi forms" + each form | | |
| From / Through (UTC) | date inputs | | **MISLEADING:** UTC; Egypt is UTC+2 |
| Apply filters | Apply filters | | disabled when range is over 7 days |
| Recent leads | Submitted fields; Received; Action (Delete) | | rows: Name, Phone |
| Delete | Delete → "Delete this sign-up for good?" → Confirm delete / Cancel | | no success message after delete (l-06) |
| Empty | "No active leads" + "Check that the form is turned on in Wi-Fi setup." + link | | |

- **LAYOUT:** At 390 px the Received date is cut ("12/24/2026, 12…") and the Action column sits off screen (l-06).
- **MISSING:** No consent or privacy line for the Wi-Fi form (code search: none found in owner app or Worker).
- **WORDS:** "Old, expired sign-ups are not shown" does not say how many days are kept. "No active leads" is unclear.
- **BUG (code):** Errors show the raw technical text at the top.
- Arabic normal state: ar-n-wifi-signups-normal-ar (captured; not reviewed in detail).
- Desktop: d-wifi-signups-desktop-1280-en (captured).

---

## 14. Change page link

| State | Picture | Notes |
|---|---|---|
| None | r-01 | form and "Request status" empty |
| Name already used | r-02 | "That URL name is already used by a NexTap page or kept as a redirect…" |
| Waiting | r-03 | "URL change request sent." |
| Refused (EN) | r-04 | badge "rejected" in lowercase; raw timestamp "2026-12-24T12:38:38.944Z" |
| Refused (AR) | r-05 | captured |
| Approved (EN) | r-06 | badge "approved" in lowercase; raw timestamp "2026-12-24T13:09:37.594Z"; **new address not shown**; "Your current link keeps working until NexTap approves it." still on the page |
| Approved (AR) | r-07 | captured |
| Normal, AR | ar-n-change-link-normal-ar | captured |
| Desktop 1280 | d-change-link-desktop-1280-en | captured |

- **WORDS / BUG:** Status badge shows the raw word.
- **FEEDBACK:** The date is a raw machine timestamp.
- **MISSING:** After approval the owner does not see the new address, or what changes (the old link stops or keeps working).
- **MISSING:** The form takes a name only; no preview of the full address.
- **MISSING (not checked):** Whether a waiting request can be cancelled.

---

## 15. Plan & usage

| State | Picture | Notes |
|---|---|---|
| Tier 1, 2, 3, 4 | u-01 to u-04 | tier name, "Images on your fullest page", ring, features with Included or Tier N |
| Near limit (tier 2, 53 of 65) | u-05 | "You have used most of your image limit." |
| Over limit (tier 1, 53 of 35) | u-06 | "Your page has 18 more photos than this plan allows. You can still edit it; to add a photo, remove 19 first." (red) |
| Normal, AR (tier 3) | ar-n-plan-usage-normal-ar | captured |
| Desktop 1280 | d-plan-usage-desktop-1280-en | captured |

- **PURPOSE (serious):** A design control (**Page template**: five style tabs and cards) sits on the Plan page, with the words "You can choose once; after that, contact NexTap to change it." Owners reading "Plan & usage" will not expect it. Move it to Pages or the design area.
- **WORDS:** "Images on your fullest page" does not say which page. "Tier 1" to "Tier 4" say nothing about what the owner gets.
- **WORDS:** "remove 19 first to add a photo" reads oddly. Say "Remove 19 photos to add one more."
- **MISSING:** Over limit, the owner is not shown which photos to remove.

---

## 16. Team member views

- Page read only (a-01, 1404 px): Home shows the same actions as the owner: Edit your page, Copy the editing link, the checklist, and every list item.
- Wi-Fi sign-ups only (a-02, 1236 px): Home shows "Edit your page", the checklist ("Set your opening hours", "Set up Wi-Fi", "Get your QR code") and links to Products, Pages, Planned changes, Wi-Fi setup. Order history opens (a-03).
- **MISLEADING:** Actions a member cannot use look usable. Not verified what a tap shows (code: "You don't have access to this. Ask the business owner.").
- Arabic version of the page-read member: ar-h08-member-page-read-ar (captured).

---

## 16b. Analytics (PARTIAL, code only, another agent)

Not browsed. Code strings seen: "Numbers aren't connected yet", "No taps yet…", "Tap counts come with tier 3", "Busiest hours come with tier 3.", "No orders counted in the last 7 days…". Tap counts need Analytics Engine, not available locally.

---

## 17. Arrivals and the other moments (code and browser)

Summary of section 8 and 9: the owner sees nothing new on Home or in the page when an order arrives and counter mode is off; the notification (production) is the only signal. A refused guest order leaves no trace.

---

## 18. Missing screens (whole walk of a real day)

Search done: owner app, shared app and Worker source for "activity log", "audit log", "who changed", "changed by", "history of changes", "consent", "privacy". Worker stores actions (for example `page.order_stops.stop`) but no owner screen reads them.

| Moment | Who | When | What happens today | How often | Gap |
|---|---|---|---|---|---|
| First day, page not ready | Owner | New café | Redirected to the setup wizard (Arabic and English seen) | Once per café | Wizard outside the shell; no Home until done |
| Busy hour, many orders | Owner, cashier | Lunch, dinner | Order history grows; Show more 30 at a time; no count on Home; orders arrive by notification (production) | Daily | **MISSING** live count or alert on Home when the owner is elsewhere |
| Order arrives while typing | Owner | Busy hour | Counter mode off: nothing shown; counter mode on: full-screen ring | Daily | **MISSING** calm in-page signal; **FEEDBACK** ring hides the field |
| No staff phone connected | Owner, guest | Any time | Guest sees "Not sent" + "Show this to your waiter"; owner sees nothing | Unknown | **MISSING** warning on Home; **MISLEADING** guest message |
| Something wrong: guest cancels | Owner | Busy hour | "Cancelled by guest" row (o-11); system notification "guest cancelled" (code) | Several a day | OK in history; no alert on Home |
| Stop left on by mistake | Owner | After closing | Red line on Home only; "Rest of today" ends 4:00 AM | Rare | **MISSING** reminder away from Home |
| Problem while away from the café | Owner | Evening, weekend | No status on Home for the page, staff phones or devices | Weekly | **MISSING** status line |
| End of day: sales and cancellations | Owner | Close | Order history (Today range), CSV download; no money totals; no cancelled count | Daily | **MISSING** day totals and cancelled list |
| New employee | Owner, staff | Hiring | Team member sees owner-like Home with actions they cannot use | Monthly | **MISSING** role-based Home and a short "what you can do" note |
| Lost or new phone | Owner, staff | Phone change | History is on that phone only; the CSV is the only copy | Rare | **MISSING** back-up reminder before a phone change; no server copy |
| "Is my page working?" | Owner | Any time | Share says "not live" (with buttons still enabled); Home says nothing; saved edits not published are not shown | Weekly | **MISSING** status on Home |
| "Are my staff's phones ringing?" | Owner | Busy hour | Pager devices (not opened here); "Send test ring" quick action only | Weekly | Partial; check Pager devices |
| "What changed and who did it?" | Owner | After a complaint | Nothing shown | Monthly | **MISSING** activity list |
| Guest Wi-Fi sign-up data | Owner, guest | Always | No consent or privacy line | Every sign-up | **MISSING** consent |
| Web address change | Owner | Rarely | Form, raw status word, raw date; approved address not shown | Rare | **MISSING** approved address; no preview; no cancel (not checked) |
| Plan limit reached | Owner | Upload | "Remove N first"; no list of photos | Monthly | **MISSING** list of photos to remove |

---

## 19. Arabic normal states, desktop, 320 px

| Screen | Arabic normal | Desktop 1280 | 320 px |
|---|---|---|---|
| Home (live) | ar-h03 (unpublished), ar-h04 (stopped), ar-h06 (tier 1 and 2), ar-h08 (member), ar-h09 (switcher), ar-h13 (side menu, palette), h-home-03 (live checklist AR) | d-home-desktop-1280-en (1244 px, side menu open) | n-home-320-en (1808 px, no horizontal scroll) |
| Order history | o-02 (none AR), o-08 (many AR), o-12 (kinds AR), oh-05 (storage blocked AR) | d-history-desktop-1280-en (800 px, two seeded rows) | n-history-320-en (1435 px, no horizontal scroll) |
| Wi-Fi sign-ups | ar-n-wifi-signups-normal-ar | d-wifi-signups-desktop-1280-en | not captured |
| Plan & usage | ar-n-plan-usage-normal-ar | d-plan-usage-desktop-1280-en | not captured |
| Change page link | ar-n-change-link-normal-ar, r-05, r-07 | d-change-link-desktop-1280-en | not captured |
| Share & QR | s-02 | s-07-share-1280-en | not captured |
| Side menu | ar-h13-side-menu-ar | in d-home | not captured |
| Actions palette | ar-h13-palette-ar | not captured | not captured |
| Business switcher | ar-h09-switcher-ar | not captured | not captured |

- Desktop pictures use the sidebar open (default on wide screens).
- 320 px: no horizontal scroll on Home or history (scroll width 320).

---

## 20. URL requests, approved and refused: summary

See section 14. Both outcomes now have pictures in EN and AR.

---

## 21. Round 1 findings still true (short list)

1. MISLEADING: Share actions stay enabled when the page is not live.
2. MISLEADING: "Copy the editing link" vs "Copy workspace link".
3. MISLEADING: QR checklist ticked by opening the QR screen.
4. MISLEADING: Team members see actions they cannot use; tier 1 shows Loyalty and Pager devices with no lock.
5. MISSING: consent for the Wi-Fi form.
6. MISSING: page status on Home; no staff-phone warning.
7. MISSING: day totals, activity list, back-up reminder.
8. LAYOUT/CROWDED: Wi-Fi sign-ups Received date cut at 390 px; keep notice a third of the screen; Plan page holds a design picker.
9. WORDS: "Ignore (fake order)"; "Check", "Ignored" unexplained; "Keep" means cancel in clear dialog.
10. MISLEADING (new): guest sees "Not sent" with "Show this to your waiter" when no staff phone is connected.
11. BUG (observed): offline, the history and Products screens go blank (a lazy module fails to load, no error screen).
13. MISLEADING (observed): a failed business list hides the Orders card, the Orders group and the pager items with no message.

---

## 22. Not seen

- Pager devices screen: not opened.
- Loyalty stamps screen: not opened (tier lock seen on Home only).
- Order card for on-site (table) orders: not captured.
- Brand-new café Home (wizard shown; Home not reached).
- Setup unfinished but published (resume card): code only.
- Page not live with setup complete: not reproduced.
- Failed loads: business list reproduced (section 10e); orders-card failure not reproduced (section 10e).
- Offline: blank screen; page error names a lazy module, export-reminder.tsx (section 10e).
- Order arriving while the owner is on another page (service-worker notification): needs production or a service worker.
- Update banner (production only).
- Stop sheet publish-first message (code only).
- Share: printed QR; PNG and SVG file contents.
- URL request: cancel of a waiting request (not checked).
- Team member: what a tap on an unusable action shows (not checked).
- Tier 1 and tier 2 screens for Products, Pages, Media, People & access, Plan (not opened in browser).
- Tour steps after "Show me".
- Business switcher with a realistic number of businesses (demo has 320 items).
- Desktop for Order history with rows, and 320 px for Share, Wi-Fi sign-ups, Plan.

---

## 23. Gaps: screenshots to add or retake

1. Share, not live, tour card hidden (s-03): tour card covers the buttons and the notice.
2. Order history, on-site order card (not captured).
3. Order history, with the Clear dialog and rows at 1280 (not captured).
4. Failed loads: ar-h10 is a real picture (Home without Orders items); ar-h11 shows Home loading normally (card failure not reproduced). Offline: ar-h12 and oh-08 are blank. Add a picture of the intended offline message once one exists.
5. Counter ring with the Stop sheet open (LA-5): inconclusive.
6. Brand-new café Home: not reached (wizard only).
7. Tour card dismissed on Share and Wi-Fi sign-ups (s-03 and later).
8. Overlays (dimmed): h-home-12, h-home-13 (stop sheet), h-home-16 (+ menu), h-home-17 (palette), h-home-18 (side menu), o-16 (clear dialog), la-03 (tap gate). Keep for flow review; take clean retakes of Home, Order history and Share for design.
9. Full-page shots show the sticky top bar in the middle of the page (l-06, l-02, o-04, oh-07). Retake as viewport shots.
10. Wi-Fi sign-ups at 320 px; Plan & usage at 320 px; Share at 320 px.

---

## 24. What I did not do

- Did not change code, did not start or stop servers, did not commit.
- Did not run the analytics pages (other agent).
- Did not verify production-only paths (update banner, service-worker notification).
- Did not hear sound (ring sound not verified by ear).
- Did not open downloaded PNG, SVG or printed Share output.

---

## Appendix: spec status

Latest runs (this round, runs 12 to 17): all new specs ran. Passed: AR-H1, AR-H3, AR-H4, AR-H6, AR-H8, AR-H9, AR-H10, AR-H12, AR-H13, OH-1 to OH-7, LA-1 to LA-6, G-1, D-home, D-history, D-wifi-signups, D-change-link, D-plan-usage, N-home-320, N-history-320, AR-N, URL-2, AR-H11 (ran; failure not reproduced). H-home-1 fails by design: a brand-new page goes to the setup wizard, which is outside the owner shell (no owner-main element).

## Reviewer corrections (these win over the text above)
- "Offline: Products and Order history go blank" is NOT a confirmed product bug. The real build keeps every screen's files on the phone (`apps/owner/precache-plugin.ts`; `export-reminder`, `catalog` and `order-history` are in the built `pager-sw.js`); `vite dev` keeps none. To check on the built app: a screen file that fails to load with no saved copy (first visit, bad connection).
- "Refused order leaves no trace" is confirmed: `routes/pager.ts` releases the order when no phone got it, and answers `staff_unavailable`.
- The guest window has a working way out ("Order code", which a waiter or cashier can scan), so the order is not lost if the guest shows it.
