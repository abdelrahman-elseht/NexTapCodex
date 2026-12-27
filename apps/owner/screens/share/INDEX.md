# Owner Share & QR

Parent: [owner screens index](../INDEX.md). This folder owns the owner app's Share & QR route for one page or branch.

- `share-screen.tsx`: the page's canonical `/b/{slug}` link with Share (the QR as a PNG plus the link where the phone can share files, else the link), Copy, Print, PNG and SVG, and links to the other pages the person can open. While `page.live` is false there is no code, Share, Print, PNG or SVG: "Publish your page" (or, for a turned off page, the NexTap contact) and Copy link stay. The QR is drawn in the browser by `apps/shared/qr/branded-qr.ts` in the look NexTap staff set for the business; owners cannot change it. Server details come from `GET /owner/businesses/:businessId/pages/:pageId/share` (`routes/owner-share.ts`).
- `gold-swarm.ts`: loads the Wi-Fi QR's gold swarm script on demand and plays it once; the settled animation stays as the on-screen code, as on the customer page's Wi-Fi window, so nothing swaps. Its logo is sized to the logo the printed QR placed and checked, so it never clears more of the code. Skipped (static QR shown) with reduced motion, a business photo logo or a non-ASCII link.
