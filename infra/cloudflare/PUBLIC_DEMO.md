# Public demo (open, no sign-in)

Owner decision 2026-12-12: a public demo link that anyone can open with no sign-in, for the customer page, the owner app and the staff app, updated on every push to `claude/project-thread-yl8kz5`. It replaces the PC tunnels for testing. It is a demo, not staging for a release: it runs the local test mode on demo data only.

## What runs

| Worker | Serves | Acts as |
|---|---|---|
| `nextap-public-demo-staff` | staff app, customer page (`/local/preview/site`), its waiter scan page (`/b/synthetic-profile/waiter`) | staff `test-admin` |
| `nextap-public-demo-owner` | owner app (`/owner/`), customer page | owner `local-browser-owner` (`owner@example.test`) |

Both Workers run first for `/profile-assets/*`, as staging's staff Worker does, because a page's content-hashed site files (the waiter page's cart scripts) are in R2, not in the assets folder; without it the assets layer answered them with the app's `index.html` (Dec 15). The demo's page `synthetic-profile` is never published, so `/local/live/b/synthetic-profile` answers 404 there; the waiter page is drawn from the same Northside content as `/local/preview/site` and needs no publication (Dec 15).

Both use the demo's own resources and nothing else: D1 `nextap-public-demo`, R2 `nextap-public-demo-public-output` and `nextap-public-demo-private-media`, KV `nextap-public-demo-cache`. They have no crons, no mail keys (invitation emails are never sent), no cache-purge token, no GA4 and no pager push keys.

- Front door: `workers/phase1-foundation/src/demo-host.ts`. It refuses to answer unless the Worker is in local test mode with `DEMO_APP` set, drops any test identity a visitor sends and adds the app's fixed one, so the demo can only act as those two identities.
- Placement: D1 `nextap-public-demo` runs in eastern Europe (EEUR), so both Workers set `placement.region` `aws:eu-central-1` (`DEMO_PLACEMENT_REGION`) and run next to it; static assets are still served from the nearest edge.
- Build: `scripts/build-demo-hosted.mjs` writes each Worker's files and `wrangler.json` under `.wrangler/demo-hosted/`, and stops if any resource name is not `nextap-public-demo*` or a mail, purge or cron setting appears.
- Deploy: `.github/workflows/public-demo.yml` on each push: build the apps, find or create the demo resources, apply migrations and the demo seed (`tests/fixtures/phase1-d1/seed.sql`, `tests/fixtures/public-demo/owner-link.sql`), deploy both Workers. Data is kept between pushes. GitHub shows the **Run workflow** button only for workflows on the default branch, which this branch never touches, so the demo runs on each push and when a run is re-run (**Re-run all jobs**; a re-run uses the current secrets). To empty the demo database and load the demo data again: add the repository variable `DEMO_RESET` = `yes`, re-run the latest run, then delete the variable (or push a commit whose message has `[demo reset]`).

## One-time setup (owner)

1. Cloudflare: **My Profile > API Tokens > Create Token**, template **Edit Cloudflare Workers**, add the permission **Account > D1 > Edit**, limit it to this account. Copy the token.
2. Cloudflare: copy the **Account ID** (Workers & Pages overview, right side).
3. GitHub repository: **Settings > Environments > staging > Add environment secret** (the deploy job runs in the `staging` environment; repository secrets of the same names work too): `DEMO_CLOUDFLARE_API_TOKEN` (the token) and `DEMO_CLOUDFLARE_ACCOUNT_ID` (the account id).
4. GitHub: **Actions > Public demo**, open the latest run (it stopped at its first step while the secrets were missing) and press **Re-run all jobs**. The next push does the same. The first run that has the secrets creates the four demo resources.
5. Links, with `<sub>` your workers.dev subdomain (Workers & Pages overview): `https://nextap-public-demo-staff.<sub>.workers.dev/` (staff), `.../local/preview/site` (customer page), `https://nextap-public-demo-owner.<sub>.workers.dev/owner/` (owner).

Without the two secrets every run stops at its first step and changes nothing.

## Owner access on the demo

The demo owner is the owner of the seeded business (biz-test-001) with every owner module on its page, on the top plan (T4),
so pages, catalog, pager, loyalty, schedule, Wi-Fi leads and tracking all open (tests/fixtures/public-demo/owner-link.sql,
applied on every deploy). A business made in the demo staff app links to the same owner and gets every module, as locally.

## Pager on the demo

The deploy handles the pager's push keys itself (scripts/demo-pager-keys.mjs): the first deploy makes one key pair for the
demo and stores it as Worker secrets on both demo Workers, with the owner demo's address as the push subject; later deploys
keep it, so connected phones keep ringing. No key is printed or committed. To use a pair of your own instead, add
`DEMO_VAPID_PUBLIC_KEY`, `DEMO_VAPID_PRIVATE_KEY` and `DEMO_VAPID_SUBJECT` as staging secrets (a new pair disconnects every
connected phone).

On-site orders from the customer demo (`/local/preview/site`) go to the seeded page `synthetic-profile`. That page is never
published, so the order route accepts it unpublished only in a Worker with `APP_ENV=local` and `LOCAL_DEMO_PAGE_SLUG` naming
it (routes/pager.ts); every real page still has to be published. The receipt says Sent once a connected phone took the push.
Delivery and pickup orders go to the same phones when the guest leaves for WhatsApp. Every order the server saved, of any
kind, stays locked on the customer page until staff confirm it, then clears (cart.js keepSentOrder, sent-order.js).

## Offers on the demo

The customer demo carries 15 sample checkout offers, one of each shape the owner's offer builder makes (free delivery over an
amount and at the weekend, buy 2 get 1, buy 1 get 1 on Mondays, buy 3 get 2 over an amount, a free bun with any coffee, the
second bag half price, morning bakery 20% off, a 3 to 5 PM happy hour, percent and amount off over a total, pickup 10% off, a
free gift over a total, weekday on-site breakfast 15% off and a dated Friday family offer). They live in
`src/profile-ui/demo-order-deals.ts`. The seed (owner-link.sql) puts the same 15 on the demo page's draft while it has none,
and the customer demo's items (combos left out) and categories in its catalog while it has no items, so the owner app's offer
builder has items to pick. An owner who deletes every offer gets the 15 back on the next push. Demo prices are minor units.

## Loyalty on the demo

The seed turns stamps on for the demo business: 8 stamps for a free coffee, no wait between stamps (owner-link.sql, `INSERT OR
IGNORE`, so settings the owner saved in the demo stay). An order with a WhatsApp number (required for delivery and pickup,
optional on-site) shows a stamp button on its order card in the pager; the owner's Loyalty stamps screen sets the program.

On an iPhone the owner app has to be added to the Home Screen (Share > Add to Home Screen) and opened from there before
it can connect, as on the real site.

## Risks of an open demo

- Anyone with a link can act as the demo owner and as a staff administrator: edit, publish, delete, invite (no email goes out) and upload photos. Use demo content only; reset when it gets messy.
- Uploaded photos and published pages are served from the demo Worker's address on your account, so a stranger could put their own pictures there. The links are not listed anywhere, but anyone can share them.
- Requests count against the account's Workers, D1 and R2 usage. Delete the two Workers (or remove the secrets) to switch the demo off.
- The token can edit Workers, D1, KV and R2 across the account. The workflow only names demo resources, but keep the token in GitHub secrets only, and delete it if the demo is no longer needed.

## Local check

`npm run build:apps`, `node scripts/build-demo-hosted.mjs`, `node scripts/build-demo-hosted.mjs --data reset --local`, then `npx wrangler dev --local --config .wrangler/demo-hosted/staff/wrangler.json` (and the owner config with `--persist-to` the staff config's `.wrangler/state`).
