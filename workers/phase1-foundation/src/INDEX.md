# Foundation worker source

Purpose: Contains the worker entry point, environment typing, template registration, and cohesive runtime modules for the Phase 1 application.

Boundary: Source modules own runtime behavior; SQL schema and test-only fixtures are maintained in `infra` and `tests`.

Important child folders: [bot](bot/INDEX.md) (the Telegram operations bot), [onboarding](onboarding/INDEX.md) (the AI menu reader and brand assistant), [browser-media](browser-media/INDEX.md), [domain](domain/INDEX.md), [profile-ui](profile-ui/INDEX.md), [routes](routes/INDEX.md), and [security](security/INDEX.md). Entry points include `index.ts`, `env.ts`, and `profile-templates.ts`. `order-book-object.ts` is each page's order book (a Durable Object), and `order-book-unrung.ts` its side of an order on the staff's screens: the staff apps' live connections, catching one up, and the held content of an order that rang no phone. `cron-schedules.ts` holds the scheduled handler's cron expressions (kept out of `index.ts`: Wrangler rejects non-handler exports of the Worker entry). `scheduled-work.ts` runs the cron jobs and stops each run before the subrequest limit. `demo-host.ts` is the entry of the open public demo Workers only (infra/cloudflare/PUBLIC_DEMO.md): local test mode with a fixed demo identity per app. `app-host.ts` is the entry of the real hosted Workers (staging first, infra/cloudflare/STAGING.md): refuses local test mode, drops test identities, serves the staff or owner app, and runs crons on the staff Worker only.

Navigation: Parent [Phase 1 foundation index](../INDEX.md).
`order-book-staff-calls.ts` answers staff's order taps sent over their live connection: it runs each through the app itself (`index.ts`) inside the page's order book, with the connection's sign-in checked again every time.
