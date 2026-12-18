# Customer page on slow 3G and a weak CPU (review)

Purpose: Measures, and records on video, every tap, swipe, scroll, window and animation of the customer page
(`/local/preview/site`) on a throttled phone, so the team can see where a guest on a weak phone feels a delay. Review
only: nothing here changes or re-times the page.

Boundary: Local Worker and synthetic data only (`tests/e2e/start-local-worker.mjs`). No staging, production or
Cloudflare resource. Runs on GitHub's machines through `.github/workflows/perf-3g.yml` (push to `j10-perf-3g` or a
`j10-perf-*` branch with `[perf-smoke]`, `[perf-run]`, `[perf-weak]` (weak profile only) or `[perf-noavif]` (control
loads, with and without AVIF) in the commit message).

Profiles (Chrome DevTools Protocol, exact values): `weak` = Slow 3G (2000 ms latency, 400 kbit/s down and up) + 6x CPU
slowdown; `mid` = the same network + 4x CPU (loads only); `control` = no throttling. Phone: 390x844, device pixel ratio 2,
Android Chrome user agent, touch, motion on.

Files:
- `playwright.config.mjs`: one Chromium, one worker; starts the local Worker and the proxy.
- `prod-like-proxy.mjs`: 127.0.0.1:8790 in front of the Worker; minifies the site JS/CSS like the real build and
  Brotli-compresses text, as production sends it (wrangler dev sends neither). With `PERF_TWINS`, it also wraps the demo
  photos in `<picture>` as a published page sends them, and logs every response it serves (`GET /__perf/wire`), so a
  load row shows what the page and the service worker really downloaded, AVIF and WebP counted apart.
- `harness.mjs`: in-page recorders (long tasks, long animation frames with script names, layout shifts, event timing,
  LCP/FCP, every frame, DOM changes, CSS animation events) and the per-interaction `begin`/`settle` numbers. Test-only
  stubs: links that leave the page and `window.open` are recorded, not followed.
- `actions.mjs`: measured tap, swipe, scroll, typing and watch steps; one row each, screenshot after it settles.
- `journey.mjs`: the scripted guest journey (Home, Catalog, Cart).
- `customer-3g.spec.mjs`: cold and repeat loads, first taps right after the intro, the journey, a sweep that taps every
  control the journey missed, the language switch, the control inventory and the animation coverage.
- `PERF_TWINS=1` / `PERF_NO_AVIF=1`: WebP-twin fixture and a browser that cannot show AVIF (see README).
- `report.mjs`: `node tests/perf-3g/report.mjs perf-out` writes `summary.md` and `rows.tsv`, worst first.
- `README.md`: how to run it (GitHub flags `[perf-smoke]` and `[perf-run]`, or locally) and what each test measures.

How a row reads: response = the later of the tap's event duration (input to next paint) and the first visible change;
felt = instant (100 ms or less), slight delay (to 300), noticeable delay (to 1 s), feels stuck (over 1 s); smooth = share
of dropped frames and the longest frame gap while it moved. A headless runner has no GPU, so absolute frame numbers are
worse than a real phone's; compare with the control run.

Navigation: Parent [tests index](../INDEX.md).
