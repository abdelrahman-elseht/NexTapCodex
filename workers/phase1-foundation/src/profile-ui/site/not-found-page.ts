// Owns the guest page's "not available" page: the one HTML 404 every guest address shares (/b/<anything> with no page
// behind it), and the rule for a missing second-language address. Used by the Worker's not-found handler (index.ts),
// the staff Worker standing in for the static host (app-host.ts), and publication, which writes the same bytes to
// PUBLIC_OUTPUT as `b/404.html` for the production static host (domain/public-static-host.ts; setup in
// infra/cloudflare/README.md). Excludes JSON 404s for /api, /owner and /admin (index.ts keeps those).
//
// Self-contained on purpose: inline CSS, system fonts, no script, no request besides the page itself. Colours are the
// guest page's burgundy, cream and gold (public/profile-assets/site/site.css :root).
//
// Map: NOT_FOUND_PAGE_KEY, NOT_FOUND_HTML, guestMissResponse.

/** The R2 key of this page in PUBLIC_OUTPUT, under /b/ so the host's allow-list already serves it. No slug can match it (slugs have no dot). */
export const NOT_FOUND_PAGE_KEY = "b/404.html";

export const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#2d0917">
<title>Page not available | الصفحة غير متاحة</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px;background:#2d0917;color:#f8f4ec;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Tahoma,sans-serif;text-align:center}
main{width:min(100%,360px)}
.code{margin:0 0 8px;font-size:56px;line-height:1;font-weight:700;color:#d7ad58;letter-spacing:2px}
h1{margin:0 0 6px;font-size:22px;line-height:1.3}
p{margin:0;color:rgb(248 244 236/.7);font-size:14px}
section+section{margin-top:20px;padding-top:20px;border-top:1px solid rgb(215 173 88/.35)}
a{display:inline-block;margin-top:28px;padding:12px 24px;border-radius:999px;background:#d7ad58;color:#2d0917;font-weight:700;text-decoration:none}
a:focus-visible{outline:2px solid #f8f4ec;outline-offset:3px}
</style>
</head>
<body>
<main>
<p class="code" aria-hidden="true">404</p>
<section lang="en"><h1>This page isn't available</h1><p>The link may be wrong, or the page isn't published yet.</p></section>
<section lang="ar" dir="rtl"><h1>هذه الصفحة غير متاحة</h1><p>قد يكون الرابط غير صحيح، أو لم يتم نشر الصفحة بعد.</p></section>
<a href="/" lang="en">Back to NexTap</a>
<a href="/" lang="ar" dir="rtl">العودة إلى NexTap</a>
</main>
</body>
</html>
`;

const SECOND_LANGUAGE = /^\/b\/([^/]+)\/(?:en|ar)\/?$/;

/**
 * What a guest address with no stored page answers, or null when the path is not a guest page address (the caller then
 * keeps its own 404, JSON for the APIs). A second-language address the page does not publish goes to the page itself
 * (302); anything else under /b/ is the 404 page.
 */
export function guestMissResponse(pathname: string): Response | null {
  const second = SECOND_LANGUAGE.exec(pathname);
  if (second) return new Response(null, { status: 302, headers: { location: `/b/${second[1]}`, "cache-control": "no-store" } });
  if (!pathname.startsWith("/b/")) return null;
  return new Response(NOT_FOUND_HTML, { status: 404, headers: {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  } });
}
