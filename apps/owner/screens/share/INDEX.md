# Owner Share & QR

Parent: [owner screens index](../INDEX.md). This folder owns the owner app's Share & QR route for one page or branch.

- `share-screen.tsx`: the page's canonical `/b/{slug}` link with Share, Copy, Print, PNG and SVG, and links to the other pages the person can open. The QR is drawn in the browser by `apps/shared/qr/branded-qr.ts` in the look NexTap staff set for the business; owners cannot change it. Server details come from `GET /owner/businesses/:businessId/pages/:pageId/share` (`routes/owner-share.ts`).
- `gold-swarm.ts`: loads the Wi-Fi QR's gold swarm script on demand and plays it once, then the exact printed QR fades in. Skipped with reduced motion or a business photo logo.
