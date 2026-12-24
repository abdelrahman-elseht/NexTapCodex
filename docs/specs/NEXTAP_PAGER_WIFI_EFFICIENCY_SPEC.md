# NexTap Pager and Wi-Fi Efficiency Implementation Spec

Status: proposed implementation contract  
Owner: NexTap Core engineering  
Scope: restaurant pager scoped to the page that runs in-store operations (each branch, or the main page of a business with no branches), existing Wi-Fi lead path, scheduled work, and public delivery architecture

## 1. Scope and non-goals

Add a dine-in request pager: the guest types the number printed on the table stand into a short cart input and confirms; subscribed staff devices receive a standard Web Push notification with the request details. Delivery and pickup keep their existing WhatsApp handoff. NexTap requests staff attention; staff confirm the request with the guest.

Do not integrate with POS, persist orders, validate submitted items against the server catalog, add Durable Objects, WebSockets, a polling queue, a database, or per-table QR codes. Pager payloads are ephemeral push requests. Existing Wi-Fi lead collection remains persisted, permission-checked, idempotent, and retained for no more than seven days. Static Wi-Fi details cause zero Worker requests.

Changed since (this page is the 2026-12-10 spec): each page has an order book Durable Object since Phase 3, and from 2026-12-22 the guest's page keeps one hibernating WebSocket to it while an order is on the way (`docs/ARCHITECTURE.md`).

## 2. Decisions

| Decision | Rationale |
| --- | --- |
| Use Web Push to all subscribed staff devices for an operating page (a branch, or the main page while the business has no branches). | Reaches waiter phones and cashier PCs without a live connection or server queue. |
| Keep a submitted order in the push payload and the guest screen, and, sealed, on the order's row while nobody has answered it, given back for at most 60 minutes, under a key that is destroyed within hours (owner, 2026-12-24). | NexTap is not an ordering system and keeps no order history; the short copy lets staff recover an order whose alert did not arrive. |
| The late-minutes read a staff screen already makes on open and return (`?have=<ids of the whole copies it has>`) also returns `orders.waiting`: at most 50 unanswered orders of the last 60 minutes it lacks, oldest first, to a signed-in cashier or owner who may see the page, for the tables that phone rings for. | No polling and no new request; a normal order costs nothing more. |
| Each staff phone may keep the orders it received in its own browser storage (owner decision Dec 12): `apps/owner/public/pager-sw.js` saves them in IndexedDB for 60 days, newest 5,000, and the owner app's "Order history" screen lists them and exports CSV. | The owner wanted order records without server cost. The server keeps no order history (see the kept contents above) and makes no extra request; each phone has only its own orders, and clearing the browser's data removes them. |
| Let the guest type the printed table number in the cart; no owner table settings or table QR. | Matches the restaurant's physical table stand and needs no per-table setup. |
| Cache the page's subscription rows in Worker isolate memory for 60 seconds. | Keeps the hot path to one indexed D1 read while avoiding a database schema for cache state. Cache misses across isolates are expected. |
| Rate-limit by IP+page and page; use the guest idempotency key as a separate 1-per-60-second key. | Limits abuse and suppresses double taps without idempotency storage. Cloudflare binding cost remains to verify. |
| Set push TTL to 1800 seconds for an order alert and its cancel notice, 300 for the test ring, and urgency to high. | A phone asleep or out of signal for some minutes must still get the order (owner, 2026-12-24); a late alert shows the order's own time. |
| Use separate five-minute work and hourly expiry cron triggers; probe due work before schedule/catalog processing. | Reduces idle invocations and expiry query frequency. Publishing can be delayed up to five minutes; owner confirmation is open. |
| Serve published pages and media from R2 through a Cloudflare custom domain. | Avoids r2.dev's development-only rate limits and per-publish Cloudflare Pages deploy limits. |

## 3. Pager data and cryptographic material

Add migration `0015_pager_push_subscriptions.sql` after current highest migration `0014_staff_lifecycle.sql`. Append it to `infra/cloudflare/d1/migrations/INDEX.md`; migrations remain append-only.

Create `pager_push_subscriptions` with:

| Column | Contract |
| --- | --- |
| `id TEXT PRIMARY KEY` | Random server-generated identifier. |
| `page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE` | Operating page that owns the device: a branch, or the main page while the business has no live branches. Enforced in the application boundary by `domain/operating-pages.ts`. |
| `endpoint TEXT NOT NULL` | Push service endpoint; unique per page. |
| `p256dh TEXT NOT NULL` | Web Push public key. |
| `auth TEXT NOT NULL` | Web Push authentication secret. |
| `created_at TEXT NOT NULL` | ISO UTC timestamp. |
| `updated_at TEXT NOT NULL` | ISO UTC timestamp. |

Add `UNIQUE(page_id, endpoint)` and an index on `(page_id, id)` for the hot-path lookup. Do not log endpoints, keys, VAPID material, or push payloads. Remove a subscription when its push service returns HTTP 404 or 410. No time-based expiration is required; unsubscribe and dead endpoint cleanup are the retention rules. Store VAPID public/private keys and subject as Worker secrets/bindings; never put private key material in D1 or source. Use RFC 8291 `aes128gcm` encryption and VAPID authentication. Implement sender cryptography with Workers built-in WebCrypto only: ECDH P-256, HKDF, AES-128-GCM, and ES256 VAPID JWT. Add no npm dependency.

## 4. API and payload contracts

All route inputs are strict Zod-style schemas. Unknown keys fail with 400. JSON body limit is 8 KiB for pager submission and 2 KiB for subscription management. Public routes return generic errors and do not reveal whether a page or subscription endpoint exists.

### Guest submit

`POST /api/pager/:slug` with `Content-Type: application/json`:

```json
{
  "idempotencyKey": "UUID",
  "tableNumber": "12",
  "customerName": "Karim",
  "note": "No onions",
  "items": [
    { "name": "Falafel wrap", "quantity": 2, "options": ["No onions", "Extra tahini"] }
  ]
}
```

Schema: UUID idempotency key; table number is a trimmed 1–12 character string matching `^[A-Za-z0-9-]+$`; customer name is required, trimmed, 1–40 characters on one line (no control characters), passed on in the push and kept only in the sealed contents of the waiting order; note is optional, trimmed, max 100 characters; 1–40 items; item name is trimmed, nonempty, max 80 characters; quantity integer 1–99; up to 8 option strings per item, each trimmed, nonempty, max 60 characters. The input uses `inputmode="numeric"` but permits letters such as `A3`. Input is shape-validated only. Do not query or validate catalog entries. Cap body and encoded notification data to 4,096 UTF-8 bytes; the formatter retains as many complete item lines as fit and adds `+N more items`. Guest page retains and displays the full cart.

Success: `202 {"accepted":true}` once dispatch to all currently subscribed push services has completed or timed out. No subscriptions: `503 {"error":"staff_unavailable"}` and guest UI displays the request details with “If no one comes, show this screen to staff”. Invalid JSON/schema: `400 {"error":"invalid_request"}`. Missing/unpublished/unavailable slug: `404 {"error":"not_found"}`. Rate limit: `429 {"error":"rate_limited","retryAfterSeconds":60}` with `Retry-After: 60`. Push failure after at least one accepted delivery still returns 202; if every device fails/times out, return `503 {"error":"staff_unavailable"}`. A second send of the same idempotency key within 60 seconds is a retry (the guest's answer was lost, or the guest was told the order was not sent; `cart.js` keeps the key for the same cart). Retries count on their own key (`replay:` on `PAGER_PHONE_LIMITER`, 6 a minute per order id). The sender is the phone that sent the order (its `nx_pager` cookie) or, for a phone with no cookie, its address (an order a waiter scanned in belongs to whoever holds its id). Their order still waiting rings again with the contents of this request and uses no order limit; their order answered or closed gets `202 {"accepted":true,"orderId":...,"already":true}` with nothing written or rung; an order id no order holds goes on as a new order under the limits; anyone else's answers 429 `rate_limited`. After 60 seconds a resend passes the limits, and the sender's waiting order rings again the same way. One order rings again at most 6 times, ever (`domain/order-book-send.ts`; owner, 2026-12-24).

**Sent means a push service took it** (owner, 2026-12-24): 202 is answered only when a push service accepted the alert for at least one staff phone, on this try or another of the same order. Everything from the order-book write to the end of the ring is one piece of work given to `waitUntil`, so a guest who disconnects does not stop it, and any error in the ring counts as no phone reached. The try that wrote the order removes it when nothing took it, unless a later try was accepted or staff answered it meanwhile. One case is answered cautiously: a later try that reaches no phone after the first one was already accepted answers 503 (nothing records the first success, which would cost a write on every order); the order stays and the next Confirm rings it again. The waiter's scan follows the same rules.

Table count and waiter sections (owner decision 2026-12-11): when the operating page has a table count (`page_pager_settings`), the table number must be a whole number from 1 to that count, otherwise `422 {"error":"table_out_of_range","tableCount":N}` and the guest page shows "Table numbers here go from 1 to N" under the table field. Without a count any table text above is accepted. The order rings the phones whose waiter section has that table plus the phones with every table; if no phone has the table, or none of those phones accept the push, every other phone is rung, so an order is never missed. Section changes reach other Worker isolates within the 60-second subscription cache.

Apply Cloudflare Workers Rate Limiting binding(s): per-IP+page and per-page limits, with an initial limit of 10 requests per 60 seconds; separately key the idempotency key at 1 per 60 seconds. Use 429 consistently. Final binding names, limits, and billing must be checked against current Cloudflare capabilities before rollout.

### Staff subscription management and test ring

Waiters receive no edit rights and have no NexTap login. An owner/manager with the existing `page:edit` capability must connect each device once from their own authenticated session on that device by choosing “Connect this device”; browser permission and subscription are then stored on that device. The subscription remains active after the owner/manager logs out. Subscription management and test ring use the existing owner service authorization chain, branch page scope, and grant/service revision fences. Do not create a new identity or staff permission system.

- `GET /owner/businesses/:businessId/pages/:pageId/pager/subscriptions` → `{ "subscriptions": [{"id":"...","createdAt":"..."}], "vapidPublicKey":"..." }`; `vapidPublicKey` is null when unconfigured. Never return endpoints or subscription keys.
- `POST /owner/businesses/:businessId/pages/:pageId/pager/subscriptions` body `{ "endpoint": "https URL", "keys": {"p256dh":"base64url","auth":"base64url"} }` → 201 created or 200 updated, `{ "id":"..." }`. Validate HTTPS endpoint, max 2,048 characters, p256dh max 128 characters, auth max 64 characters; upsert on `(page_id, endpoint)`.
- `DELETE /owner/businesses/:businessId/pages/:pageId/pager/subscriptions/:subscriptionId` → 204; repeat deletion also 204.
- `PATCH /owner/businesses/:businessId/pages/:pageId/pager/subscriptions/:subscriptionId` body `{ "label": "Ahmed" | null, "tables": "1-5, 8" | null }` → 200 with the stored, normalized values; `tables` null means every table; 422 `tables_invalid` or `tables_out_of_range`; 404 for another page's device.
- `PUT /owner/businesses/:businessId/pages/:pageId/pager/settings` body `{ "tableCount": 1–500 | null }` → 200 `{ "tableCount", "clipped" }`; lowering the count trims every section to it in the same batch, and a section left empty becomes every table. The GET listing also returns `tableCount` and each device's `label` and `tables`.
- `POST /owner/businesses/:businessId/pages/:pageId/pager/test-ring` body `{}` → 202 when any delivery succeeds, otherwise 503 with `no_devices` (none connected), `ring_failed` (every connected device failed) or `pager_not_configured` (push keys missing); the owner screen turns each code into a plain sentence. The guest route keeps the single `staff_unavailable` code. This endpoint was implemented in slice 1b. Payload is a fixed localized test message and contains no guest/order data.

All six paths require the existing `page:edit` authorization and verify the page belongs to the business and runs in-store operations (`operatingPageCondition`: every branch, or the main page while the business has no live branches).

### Web Push payload

Compact JSON fields: `{ "v":1, "kind":"pager", "table":"12", "name":"Karim", "items":[{"n":"Falafel wrap","q":2,"o":["No onions"]}], "note":"No onions", "truncated":2, "b":"biz-…", "p":"page-…" }`. Omit `note` and `truncated` when absent. `b`/`p` are the business and page ids of the page that rang; they only tell a tap where to open. Enforce 4,096 bytes after UTF-8 encoding and before encryption; include `+N more items` in the final visible item name when truncating. Notification title: `Table 12 · Karim` (`طاولة 12 · Karim` on an Arabic phone); body is the compact item summary and note, or `New order` / `طلب جديد` when empty. Each order is its own notification. Tapping it opens that order on that page in the owner app (owner decision 2026-12-11): the owner stays signed in on the device, so an open app moves to the order and a closed app opens on it; sign-in is asked only when the session has expired, and the order shows after sign-in. The order travels in the address after `#order=`, which never reaches a server, and the app shows it only once the owner's sign-in and access to that page are confirmed. A test ring opens the page's Pager devices screen. Never include prices or order IDs; the guest's name is the only guest detail. (Later additions, owner decisions Dec 11-12: `o` order id and `f` spam flag for Done and Ignore; for delivery and pickup `m` mode, `ph` the guest's WhatsApp number, `ad` the address or pickup time, `bu` the delivery form's building / floor / apartment line (at most 100 characters), `di` delivery instructions kept apart from the address (at most 100 characters), `s` one-tap stamp, `l:1` on a table order with no number while loyalty is on (staff can type the guest's WhatsApp number on the card to stamp it), and `q:1` when the owner set counter mode to ring for table orders only. The notification body lists one item per line, then the note on its own line.)

## 5. Wi-Fi and cron contracts

### Wi-Fi lead hot path

At publication, include the stable `wifi_form_id` in the published page data whenever the Wi-Fi lead form is enabled. Keep public Wi-Fi network name/password/QR details static and avoid a request when there is no lead form. Use `POST /api/wifi-forms/:formId/leads` so the slug-registry join disappears. Preserve current field and idempotency semantics, seven-day maximum retention, owner read/export/delete permissions, and redaction of submitted values/passwords from logs. Replace the remaining sequential D1 statements with one `db.batch()` in existing transaction order. Do not change result codes or create lead records for non-submissions.

### Scheduled work

Set two `wrangler.jsonc` cron triggers: `*/5 * * * *` for schedule/catalog work and `0 * * * *` for Wi-Fi lead expiry. Route by `controller.cron` in the scheduled handler. The five-minute trigger runs one cheap indexed “any due schedule or catalog repair?” existence query first and exits before loading/claiming work when none is due. The hourly trigger runs only the indexed Wi-Fi lead expiry delete. Remove any persistent hourly guard and do not add migration `0016` for it. A failed expiry is retried on the next hourly trigger.

Acceptance requires proving the five-minute due-work probe uses indexed predicates from the current schema, a no-work invocation exits before claim/repair queries, the hourly trigger only runs lead expiry, and a failed expiry retries on the next hourly trigger. Scheduled publication lag is bounded by the five-minute cadence plus execution time.

## 6. Public delivery and documentation decision

Serve published profile HTML and media through a Cloudflare custom domain backed by R2; never use `r2.dev`. Configure Cache Everything and Smart Tiered Cache. Use immutable long TTLs for versioned assets. On publish, purge the changed page URLs by URL; confirm the account plan's purge limits and obey the Free-plan limit of 800 URLs/second. Do not deploy one Cloudflare Pages project per business or publish.

The docs implementation slice must update `docs/ARCHITECTURE.md` public profile runtime and caching sections to make this the current decision, while preserving static hot-path guarantees. Reconcile `docs/DATA_MODEL.md` with the new subscription entity, ephemeral pager data, Wi-Fi identifier, and cron contract; update `infra/cloudflare/d1/SCHEMA_DECISIONS.md`, migration and relevant route/domain/public-assets indexes, and focused traceability references as applicable. Do not implement publishing platform changes in this spec task.

## 7. Failure behavior

| Condition | API/runtime behavior | Guest/staff behavior |
| --- | --- | --- |
| Push service returns 404/410 | Delete only that subscription and drop the page's kept phone list; continue other sends. Below tier 4, where one phone rings, try the next phone at once (at most 5 in one ring). | Other staff devices can still ring. |
| Push service timeout | Bound each send to 3 seconds; continue sends concurrently; return 202 if any succeeds, otherwise 503. A device that failed for a temporary reason (timeout, network error, 408, 5xx, or 429 whose `Retry-After` is 3 seconds or less) gets one more try with the same encrypted push (no new crypto). When another phone already took it, that try runs after the response (`waitUntil`); otherwise the guest waits for it. 404/410 remove the device and other 4xx are not retried. An alert a push service did not take logs one line (`pager_push_failed`: its host, the answer, `counter` or `owner` phone); an accepted one logs nothing. | Guest sees the on-screen fallback after 503. |
| Owner/manager logs out after connecting a device | Keep the browser push subscription active; no logged-in session is needed to receive notifications. | Notification click displays content only, with no auth-required destination. |
| Rate limited | 429 and `Retry-After: 60`; no push or D1 subscription read. | Guest sees “Please wait a moment, then try again.” |
| No subscribed device | 503 `staff_unavailable`; no payload is stored. | Guest screen shows full request and “If no one comes, show this screen to staff”. |
| iOS notifications unavailable | Connection screen explains that Web Push requires iOS 16.4+ and Add to Home Screen. | Owner/manager sees setup guidance; no false “connected” state. |
| Oversize order | Truncate complete item lines to fit 4,096 encoded bytes and include `+N more items`; reject only if fixed fields alone exceed limit. | Guest screen always retains the full list. |
| Invalid or unavailable page | 400 for malformed input; 404 for unavailable slug. | No subscription details leak. |
| Test ring fails | 503 and sanitized error code; do not delete subscription for transient errors. | Show retry action and per-device delivery status only where known. |

## 8. Cost model and measurement

Cloudflare Workers Paid is $5/month minimum and includes 10M requests and 30M CPU ms; overage is $0.30/M requests and $0.02/M CPU ms. Static asset requests are free. D1 includes 25B rows read, 50M rows written, and 5 GB; writes cost $1/M rows, storage $0.75/GB-month, and each index adds a written row. R2 includes 10 GB then costs $0.0185/GB-month; Class B costs $0.36/M and egress is free.

Per restaurant/month at 500 guests/day (all CPU figures are estimates to measure in the first implementation slice):

| Case | Pager calls/day | Leads/day | Requests/month | CPU ms/month | R2 media |
| --- | ---: | ---: | ---: | ---: | ---: |
| Heavy | 450 | 90 | ~17,700 | ~77,000 | ~50 MB |
| Realistic | 120 | 45 | ~6,450 | ~33,000 | ~50 MB |

Owner/staff API assumption: ~50 requests/day per restaurant. The former one-minute cron fixed cost was estimated ~86,000 CPU ms/month; the five-minute schedule/catalog trigger targets about 17,200 ms/month before probe savings, plus the hourly expiry trigger. Capacity estimates: at $5, ~370 heavy or ~800 realistic restaurants; at $10, ~1,000 heavy or ~2,250 realistic; at $20, ~2,300 heavy or ~5,000 realistic. Pager order details add ~0.1 ms CPU per call (<1% capacity); server-side catalog validation would add ~15% and is excluded.

Measure CPU with Wrangler local inspector/Workers metrics in staging: run fixed synthetic payloads for guest submit (0/1/5/40 items), test ring, Wi-Fi lead submit, idle cron, and due cron; record request CPU duration, D1 query count, rows read/written, and push latency at p50/p95. Compare a 100-call sample against each estimate and record runtime, account plan, payload size, and cache hit/miss. Do not treat local CPU as production billing evidence; staging/account metrics are the billing check. D1 watch items: one database is single-threaded (roughly 1,000 queries/s at 1 ms queries) with a 10 GB cap; alert on `overloaded` errors and at 5 GB. Do not shard now.

## 9. Bounded implementation slices

Every slice owns no more than five listed files; if an established module boundary requires another file, split the slice. Do not change unrelated product behavior. Run the named acceptance checks and only the listed gates for that slice.

| Order / owner lane | Exact files | Acceptance and allowed gates |
| --- | --- | --- |
| 1a. Subscription schema and authorized routes — **Sol (backend/tests)** | `infra/cloudflare/d1/migrations/0015_pager_push_subscriptions.sql`; `infra/cloudflare/d1/migrations/INDEX.md`; `workers/phase1-foundation/src/routes/owner-pager.ts`; `workers/phase1-foundation/src/index.ts`; `workers/phase1-foundation/src/security/authorization.ts` | Add schema and owner/manager subscription list, connect, and disconnect authorization. Only a `page:edit` owner/manager session may connect a device; waiters have no login or edit rights. Test-ring implementation moved to slice 1b. Tests (slice outputs): `tests/integration/phase1-pager-subscriptions.test.ts` covers branch scope, capability denial, upsert, and remove. Allowed: focused Vitest, `npm.cmd run check:types`, `npm.cmd run check:architecture`. |
| 1b. Web Push sender and guest submit — **Sol (backend/tests)** | `wrangler.jsonc`; `workers/phase1-foundation/src/routes/pager.ts`; `workers/phase1-foundation/src/domain/pager-push.ts`; `workers/phase1-foundation/src/domain/pager-crypto.ts`; `workers/phase1-foundation/src/index.ts` | Implement guest route, 60-second isolate subscription cache, payload formatter/truncation, rate-limit bindings, delivery cleanup/statuses, and RFC 8291/VAPID with built-in WebCrypto (ECDH P-256, HKDF, AES-128-GCM, ES256 JWT); add no npm dependency. This slice also implements the owner test-ring route. Tests: `tests/integration/phase1-pager-submit.test.ts`, `tests/unit/pager-payload.test.ts`, and `tests/unit/pager-crypto.test.ts` cover validation, rates, 404/410, timeout/partial delivery, no subscriptions, cryptography, and 4 KiB UTF-8 truncation. Measure CPU for 0/1/5/40 items in staging. Allowed: focused Vitest, `check:types`, `check:architecture`. |
| 2. Guest cart table entry and submit — **Haiku UI** | `workers/phase1-foundation/public/profile-assets/site/cart.js`; `workers/phase1-foundation/public/profile-assets/site/cart-order.js`; `workers/phase1-foundation/src/profile-ui/site/cart.ts`; `workers/phase1-foundation/src/profile-ui/site/INDEX.md` | Dine-in shows a short text input for the number printed on the table stand; no list or owner setting. Set `inputmode="numeric"` while accepting letters such as `A3`. Confirm submits the full current cart and note. Delivery/pickup WhatsApp is unchanged. States: input, submitting, sent, rate limited, and no-staff/failed fallback. Exact copy: EN “Table number”, placeholder “e.g. 1”, “Confirm request”, “Sending…”, “Request sent. Staff will be with you soon.”, “Please wait a moment, then try again.”, “If no one comes, show this screen to staff”; AR “رقم الطاولة”, placeholder “مثال: 1”, “تأكيد الطلب”, “جارٍ الإرسال…”, “تم إرسال الطلب. سيأتيك أحد أفراد الطاقم قريبًا.”, “انتظر لحظة ثم حاول مرة أخرى.”, “إذا لم يأتِ أحد، اعرض هذه الشاشة على الموظف”. Acceptance: keyboard-operable input and full-list fallback; run relevant cart/browser tests and `check:encoding`. |
| 3. Owner device connection and test ring UI — **Haiku UI** | `apps/owner/screens/pager-notifications.tsx`; `apps/owner/api.ts`; `apps/owner/navigation.ts`; `apps/owner/INDEX.md`; `apps/owner/screens/INDEX.md` | Owner/manager connects each device from their own session on that device; waiters have no login or edit controls. Show subscribed devices, remove action, test ring, loading/empty/error/success/permission-denied states, and iOS guidance. Subscription remains active after logout. Notification click displays content only. Exact copy: EN “Pager notifications”, “Connect this device”, “Test ring”, “No devices connected”, “Allow notifications to receive table requests.”, “On iPhone or iPad, add this site to your Home Screen first. Web Push requires iOS 16.4 or later.”; AR “إشعارات النداء”, “ربط هذا الجهاز”, “اختبار الرنين”, “لا توجد أجهزة متصلة”, “اسمح بالإشعارات لاستقبال طلبات الطاولات.”, “على iPhone أو iPad، أضف هذا الموقع إلى الشاشة الرئيسية أولًا. تتطلب إشعارات الويب iOS 16.4 أو أحدث.” Acceptance: permission denial never appears connected; test failure can retry; subscription still receives after logout; Arabic/English match. Allowed: UI tests, `check:types`, `check:encoding`. |
| 4. Wi-Fi lookup and batch path — **Sol (backend/tests)** | `workers/phase1-foundation/src/routes/domain.ts`; `workers/phase1-foundation/src/domain/owner-features.ts`; `workers/phase1-foundation/src/profile-ui/site/site-data.ts`; `workers/phase1-foundation/public/profile-assets/site/windows.js`; `tests/integration/phase1-wifi-leads.test.ts` | Publish stable form ID, remove slug join, batch remaining D1 statements, preserve behavior and retention. Acceptance: tests cover form/page binding, retries, owner permissions, expiry, and no-request static Wi-Fi; run focused integration and type checks. |
| 5. Cron routing and capacity safeguards — **Sol (backend/tests)** | `wrangler.jsonc`; `workers/phase1-foundation/src/index.ts`; `workers/phase1-foundation/src/domain/owner-features.ts`; `tests/integration/phase1-scheduled-publication.test.ts` | Add `*/5 * * * *` and `0 * * * *`, route via `controller.cron`, keep the indexed early-exit probe on the five-minute schedule/catalog path, and run lead expiry only on the hourly path. No guard or migration. Acceptance: no-work exits before claim/repair; hourly trigger only expires leads; failed expiry retries next hour. Scheduled work may run up to five minutes late plus execution time. Allowed: focused integration, `check:types`, `check:architecture`. |
| 6. Public delivery and docs — **Sol (docs)** | `docs/DATA_MODEL.md`; `infra/cloudflare/d1/SCHEMA_DECISIONS.md`; `docs/implementation/TRACEABILITY.md`; `docs/specs/NEXTAP_PAGER_WIFI_EFFICIENCY_SPEC.md`; `infra/cloudflare/README.md` | R2 custom-domain delivery, cache/purge policy, and no per-business Pages deploy are already current in `docs/ARCHITECTURE.md`. Reconcile pager, Wi-Fi, and cron contracts; record required Phase 3 names and open owner decisions. Acceptance: no stale docs claim the superseded delivery path; pointers resolve. Allowed: `check:docs`, `check:encoding`, `check:file-budget`. Status: done. |

Implementation status: all slices are done locally (UI slices 2 and 3 landed 2026-12-10). Since 2026-12-11 the guest's name is required, and the pager runs on each branch page or, when the business has no branches, on the main page (`domain/operating-pages.ts`). Phase 3 account configuration, operational measurement, and hosted acceptance remain pending.

Slice ownership notes: backend/tests lane creates its acceptance tests as part of implementation; the named test files are future slice outputs, not files changed by this spec. UI copy is fixed above; component layout must follow the existing owner app and profile cart patterns. Any required binding/config file beyond the listed limit moves into a separate backend slice before UI integration.

## 10. Open questions for owner

1. Resolved — Owner approved 2026-12-09: scheduled publishing and other scheduled work may be up to five minutes late, plus execution time.
2. Confirm Cloudflare Workers Rate Limiting binding availability and billing for the proposed per-IP+page, per-page, and idempotency-key rules.
3. Confirm custom-domain/R2 ownership, cache rules, and purge-by-URL availability/limits in the target Cloudflare account before rollout.
4. Confirm acceptable guest fallback when all staff push deliveries fail: this spec keeps the full request on screen and displays the staff prompt, without claiming the request was delivered.
