# Profile assets

Purpose: Stores shared contact and font assets plus the prototype public site's static assets.

Boundary: Prototype page assets live in `site/`; profile rendering logic belongs in `src/profile-ui/site`. Shared charge routing and service-worker routing stay at this level. Generated encoder output is outside this folder.

Important files: `profile-cart-routing.js` (shared cart charge and WhatsApp URL rules), `profile-sw-routing.js` (service-worker routing rules), `northside-contact.vcf`, and the generated [subset WOFF2 fonts](fonts/INDEX.md). Prototype styles, scripts, and imagery live under [site](site/INDEX.md); root `public/sw.js` owns offline cache behavior.

Navigation: Parent [public index](../INDEX.md).
