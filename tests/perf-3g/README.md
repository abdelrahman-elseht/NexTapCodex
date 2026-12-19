# How to run the 3G / weak-CPU review

Written 2026-12-17. The code is written but has **not been run yet** (owner's choice: a cheaper model runs it). Expect
to fix small selector or timing issues on the first run; the spec records a "not found" or "error" row instead of
stopping, so one bad step never hides the rest. What each file does is in [INDEX.md](INDEX.md).

## Run on GitHub (the usual way; the cloud session has no browser)

1. Push a commit to branch `j10-perf-3g` whose message holds a flag. Pushes without a flag run nothing.
   - `[perf-smoke]`: control profile only (no throttling), about 15 to 25 minutes. Do this first to check the script.
   - `[perf-run]`: all four runs, one after the other (weak, control, mid loads, weak with video). Allow 2 to 4 hours.
   Never push the flag twice while a run is going; a new push cancels the older run (`concurrency`).
2. Read the result through the API (no browser needed):
   - Check run named **3G review** on the commit: `gh api repos/abdelrahman-elseht/NexTapCodex/commits/<sha>/check-runs`
     holds the summary and the last 40 lines of each run's log.
   - Artifacts: `gh api repos/abdelrahman-elseht/NexTapCodex/actions/runs/<run id>/artifacts`, then download
     `perf-3g-results` (JSON, summary.md, rows.tsv, screenshots) and `perf-3g-videos` (journey.webm) with
     `gh api .../actions/artifacts/<id>/zip > file.zip`.
3. If a step shows many "not found" rows, read `perf-out/<profile>/rows.json` and the screenshot of the row before it,
   fix the selector in `journey.mjs`, and smoke again.

## Run on a machine with a browser

```
npm ci
npx playwright install chromium
PERF_PROFILE=control npx playwright test -c tests/perf-3g/playwright.config.mjs
PERF_PROFILE=weak    npx playwright test -c tests/perf-3g/playwright.config.mjs
PERF_PROFILE=weak PERF_RECORD=1 npx playwright test -c tests/perf-3g/playwright.config.mjs
node tests/perf-3g/report.mjs perf-out
```

Only one Playwright run at a time on one machine (ports 8787 and 8790). Options: `PERF_PROFILE` (weak, mid, control),
`PERF_RECORD=1` (video, no screenshots), `PERF_LOAD_ONLY=1` (loads only), `PERF_COLD_RUNS` (default 3),
`PERF_OUT` (default `perf-out`).

## Repeat visits and WebP (added 2026-12-18)

- Each load records `savedCopy` (`<html data-saved-copy>`, set by `sw.js` when it answers the page from its saved copy) and
  `swControlled` (`navigator.serviceWorker.controller`). The summary counts them per pass for cold and repeat visits. A repeat
  visit is a plain `page.goto` of the same URL in the same context (no route interception, no forced reload); a cold visit is
  a new context with no service worker and empty caches.
- `PERF_TWINS=1` publishes the demo photos like the real page does: `prod-like-proxy.mjs` rewrites the demo's
  `/profile-assets/site/assets/<name>.avif` to `/media/perf-<name>.avif` and serves `/media/perf-<name>.webp` as the twin
  (made with sharp). `PERF_NO_AVIF=1` (implies twins) also tells the browser it cannot show AVIF (CDP
  `Emulation.setDisabledImageTypes`), so the page's own `SitePhoto` picks the twins. Results go to
  `perf-out/<profile>-twins` and `perf-out/<profile>-noavif`; the summary lists `.avif` and `.webp` request counts and bytes
  per visit and for the whole journey.
  The no-AVIF browser is faked, not a real iOS 15.
- With twins, the proxy also puts the demo's markup photos in `<picture>` (AVIF `<source>`, WebP img), the shape a
  published page has (`sitePicture`); the gallery extras stay plain in their `<template>`, as on a published page. It logs
  every response it sends (`GET /__perf/wire`), so each visit counts what crossed the wire for the page and its service
  worker alike, plus 20 s after each repeat visit (the service worker saves the menu photos once catalog.js says the page's own photos are in, at most 60 s).
- GitHub flags besides `[perf-run]` and `[perf-smoke]` (push to `j10-perf-3g` or any `j10-perf-*` branch): `[perf-weak]`
  runs the weak profile only; `[perf-noavif]` runs loads only, unthrottled, once in a browser without AVIF and once with
  it (both with twins), for the photo counts.

## What it measures

| Test | What it gives |
|---|---|
| loads | 3 cold visits and 3 repeat visits: LCP, FCP, CLS (largest 5 s window), TBT (FCP until 5 s with no long task), longest task and the frame that caused it (script name), when the intro ended, when the catalog cards were ready, bytes transferred by type and the largest files |
| first taps | a fresh visit that taps the Catalog tab the moment the intro ends, then an item photo: does the first touch wait for scripts that are still loading |
| journey | every step a guest takes on Home, Catalog and Cart (list in `journey.mjs`), one row each |
| sweep | every visible control on each tab the journey did not touch gets one measured tap |
| language | the language link as a full page load, timed from the tap |
| inventory, coverage | every control (size, whether it was touched, under 44x44 px), every keyframe the CSS defines and which ran |

Each row: response ms (the later of input-to-next-paint and the first visible change), how it feels (instant up to
100 ms, slight delay to 300, noticeable delay to 1 s, feels stuck over 1 s), how long until it stopped moving, dropped
frames and the longest frame gap while it moved, long tasks over 50 ms with the scripts behind the longest frames,
layout shift, network bytes during the step, a screenshot and the second it appears in the video.

## Read the numbers with care

- The runner has no GPU and its own CPU speed; 6x is relative to it. Compare each weak row with its control row.
- The proxy sends minified, Brotli-compressed files like production, over HTTP/1.1 (production uses HTTP/2 or 3, so
  real loads can be a little faster).
- Test-only stubs: links that leave the page and `window.open` are recorded, not followed.
- Video recording costs CPU, so numbers come from the run without video; the video is for looking.

HTTP/2 (2026-12-19): `[perf-h2]` with `[perf-weak]` (or `PERF_H2=1` locally) makes the proxy speak HTTPS and HTTP/2 with a
throwaway certificate for 127.0.0.1, as Cloudflare serves the page. Over plain HTTP Chrome uses HTTP/1.1 with at most 6
connections, so with Slow 3G's 2 s per request the ~25 first files queued six at a time and the catalog files arrived last
(asked at 2.1 s, arrived 10.7 to 12.1 s). Numbers with and without it are not comparable. The report also prints the
intro's own end (page clock): "Intro done (wall)" waits for the load event first.
