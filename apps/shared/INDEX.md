# Shared application runtime

Parent: [apps index](../INDEX.md). This directory owns reusable React application shell, transport, authentication context, and UI state primitives consumed by the staff and owner apps.

It excludes product feature pages and Worker authorization rules. Server authorization remains authoritative at each Worker boundary.

`api-client.ts` owns typed HTTP transport/errors; `auth.tsx` and `locale.tsx` own shared session and language context; `app-shell.tsx` and `action-palette.tsx` compose responsive shared chrome (the side menu's bottom link is an email to support unless an app passes its own `contact` link, as the owner app does; the palette's dialog, `action-palette-dialog.tsx`, loads on first use; `deferred-menu.tsx` and `when-idle.ts` load menus after first paint); `data-state.tsx` provides reusable request states; `plural.ts` words a count with its noun (English one/many, Arabic one, two, 3 to 10, 11 and more); `screen-error.tsx` is the error boundary and the small "this screen couldn't open" message both apps put around their screens (it reloads only when the person presses its button); `offer-fields.tsx` is the owner/staff scheduled-offer form and its validation. `schedule-time.ts` converts a date and time in a page's time zone to UTC and back, for the owner and staff schedule editors. `order-charges-service.ts` holds the on-site percent-or-flat service choice shared by the owner and staff charge editors. Registry components live in `components/` and are installed through this folder's `components.json`.

`qr/` draws NexTap's branded QR in the browser and turns it into files (see its [index](qr/INDEX.md)).

`tailwind-sources.ts` is a build-only Vite plugin for both apps: it bundles the app's own code with esbuild (tree-shaken, minified, npm packages left out) into `node_modules/.cache/nextap-tailwind/<app>` and points `components/styles.css` at it with `source(none)`, so each app's stylesheet holds only the classes that app ships. Dev servers keep Tailwind's folder scan. `tests/unit/app-css-coverage.test.ts` checks the built CSS against the built JS.

`dev-worker-proxy.ts` defines the loopback-only Vite proxy for Worker routes. Staff and owner development servers proxy `/admin`, `/owner`, `/api`, and `/local` to `NEXTAP_WORKER_ORIGIN`, defaulting to the normal local Worker at port 8787; production builds do not use this proxy. While the Worker is not answering (wrangler reloads it on each source change), a page load through the proxy gets a page in the site colour that reloads itself a second later (`workerRestartPage`), instead of Vite's empty 500 that a phone shows as a white screen.

The shared Button primitive preserves its compact `default`, `lg`, and icon sizes. Use `size="touch"` for a 44px-high labeled touch target and `size="touch-icon"` for a 44×44 icon-only target; choose these only where touch affordance is needed.

`api-client.ts` owns typed HTTP transport/errors; `auth.tsx` and `locale.tsx` own shared session and language context; `app-shell.tsx` and `action-palette.tsx` compose responsive shared chrome; `data-state.tsx` provides reusable request states; `offer-fields.tsx` is the owner/staff scheduled-offer form and its validation. Registry components live in `components/` and are installed through this folder's `components.json`.
