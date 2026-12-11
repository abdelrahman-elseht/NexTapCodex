// Owns the site template's page colour for everything drawn before site.css applies: the html background in the page's
// first bytes, the browser bar colour (theme-color) and the intro's cover. It is site.css's --primary, which the intro's
// panels also use; tests/unit/site-profile-body.test.ts holds the two together. No imports, so the local dev proxy
// (apps/shared/dev-worker-proxy.ts) can paint its restart page in the same colour.
export const sitePageColor = "#490f24";
