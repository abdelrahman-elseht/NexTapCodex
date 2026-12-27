// Owns two browser-side guards on the staff and owner apps (job 7): no other site may put their pages in a frame (a page
// that looks like ours, with a hidden button over it), and no other site may send a write to /admin or /owner from a
// visitor's browser (their sign-in cookie goes with it). Excludes sign-in and permission checks (identity.ts,
// authorization.ts) and the guest page, which other sites may link to and the static host serves.

/** The response with X-Frame-Options SAMEORIGIN (the owner editor frames its own preview), unless it already says. */
export function withFrameGuard(response: Response): Response {
  if (response.headers.has("x-frame-options")) return response;
  const guarded = new Response(response.body, response);
  guarded.headers.set("x-frame-options", "SAMEORIGIN");
  return guarded;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** A WebSocket opening is a GET, which the cross-site write guard lets through: staff connections require the app's own Origin. */
export function hasOwnOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
}

/** True when a write to the staff or owner app comes from another site's page. Browsers send Sec-Fetch-Site on every
 * request; an older one without it still sends Origin on a cross-site write. A request with neither (a script, a test)
 * carries no visitor's cookie by accident, so it is let through to the usual sign-in checks. */
export function isCrossSiteWrite(request: Request): boolean {
  if (SAFE_METHODS.has(request.method)) return false;
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "cross-site" || site === "same-site";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host !== new URL(request.url).host; } catch { return true; }
}
