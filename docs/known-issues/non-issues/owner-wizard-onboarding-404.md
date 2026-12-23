# Owner setup wizard: a 404 on `GET .../pages/:pageId/onboarding`

Status: not an app defect (checked 2026-12-20).

- Seen: a real-owner browser run of the setup wizard logged `GET /owner/businesses/:b/pages/:p/onboarding 404` once at the start of a run and read it as "every load requests a route that does not exist".
- Cause: that request was made by the run's own seeding script (a probe of the page's onboarding state before the browser started), not by the owner app. No code under `apps/owner` requests that path; the wizard loads `.../onboarding/progress` and the AI routes (`.../onboarding/profile`, `/brand`, `/menu`, `/photos`), all of which exist. The other 404s in the same log (`/owner/businesses`, `/owner/businesses/:b`, `.../setup`) are the same kind of harness probe.
- What to check next time: filter the Worker log by the browser's requests (after the seeding finished) before reading a 404 as an app defect.
