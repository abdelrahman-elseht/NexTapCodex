# Profile assets

Purpose: Stores shared contact and font assets plus the prototype public site's static assets.

Boundary: Prototype page assets live in `site/`; profile rendering logic belongs in `src/profile-ui/site`. Shared charge routing and service-worker routing stay at this level. Generated encoder output is outside this folder.

Important files: `profile-cart-routing.js` (shared cart charge and WhatsApp URL rules), `profile-sw-routing.js` (service-worker routing rules), `waiter.js` (the waiter scan page's script: reads a guest's order code, prices it from the published menu with `site/cart-order.js`, keeps today's orders on that phone, one open and the rest a line each, and hands one to the cashier from its "To cashier" window, as a QR in the café's colours when the page sets `data-qr`; loaded only by `/b/<slug>/waiter`, so it is outside the guest page's size budget), `waiter-help.js` (the waiter page's Help, English and Egyptian Arabic: `waiter.js` fetches it only when the waiter taps Help; it opens its own window, never over the scan, code or cashier-number window, and takes the button names from the page), `northside-contact.vcf`, and the generated [subset WOFF2 fonts](fonts/INDEX.md). Prototype styles, scripts, and imagery live under [site](site/INDEX.md); root `public/sw.js` owns offline cache behavior.

Navigation: Parent [public index](../INDEX.md).
