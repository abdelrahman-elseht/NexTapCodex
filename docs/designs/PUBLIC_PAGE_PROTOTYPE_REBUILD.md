# Public page rebuild from the prototype (owner decision 2026-12-08)

Source of truth (owner decision 2026-12-11): the live demo, the customer page on branch `claude/project-thread-yl8kz5`. It started from F:/projects/Components/receipt-printer/confirm-bottom-up/index.html (+ assets/) and was rebased on the `final-next` prototype on 2026-12-10/11; that original is now history. The prototype renderer and static assets under `workers/phase1-foundation/src/profile-ui/site/` and `workers/phase1-foundation/public/profile-assets/site/` are now the only public-page design.

## Principles
- Verbatim first: prototype CSS, markup and JS are copied unchanged. Changes are allowed only where data must flow in, and each change must keep the pixel diff vs the prototype at ~0 with the prototype's own content.
- The prototype is a 390px canvas fitted with CSS zoom (script block "Fit the 390px design"); keep that, so every phone width matches.
- Profile bands in the prototype use absolute `top:` offsets. Converting them to normal flow is allowed only if it renders identically with prototype content (diff ~0), because real content has variable lengths.
- Prototype JS reads data from constants (PRODUCTS, SECTIONS, OFFERS, CHIPS, MILK_OPTIONS, TEMP_OPTIONS, cart ITEMS/SEGMENTS). Replace only those constants with data from one JSON block the server embeds (or the published catalog JSON), via a small adapter. Engine code stays verbatim.
- New code lives in: workers/phase1-foundation/public/profile-assets/site/ (site.css, one JS file per prototype script block, assets/), and workers/phase1-foundation/src/profile-ui/site/ (server templates per prototype section). Each new folder gets INDEX.md.

## Slices (one fresh agent each, verify by pixel diff before moving on)
1. Foundation: copy CSS/JS/assets verbatim into site/; server renders the prototype document 1:1 from a fixture equal to the prototype content; serve it at /local/preview/demo. Acceptance: pixel diff vs prototype <0.5% per tab (profile, catalog, cart, item window, Wi-Fi, Vodafone, receipt) at 360/375/390/430, and animation frames match.
2. Data binding: profile sections from the view model (empty sections omitted, variable counts and text lengths), catalog constants from catalog JSON (categories, products, options, offers), business name/brand, links (call, WhatsApp, directions, reviews, social), hours, branches, FAQ, payments. Same diff with prototype content.
3. Behaviour integrations: cart -> order modes and charges, WhatsApp inquiry + receipt, Wi-Fi visitor form + lead submit, Vodafone Cash code, Services "Book now" with the business WhatsApp, analytics tracking markers, service worker/offline, preloader gating.
4. Arabic/RTL: dir=rtl rendering of the same markup (logical mirroring) with Arabic copy.
5. Editor: owner preview uses the new page; bridge markers (data-edit-section/item, + Add, Example chips) must not change layout; editor contract tests.
6. Complete: remove the previous public renderer/assets and old-only tests; publication/static export uses the prototype site assets.
7. One Northside run end to end, then the single approved speed test.
