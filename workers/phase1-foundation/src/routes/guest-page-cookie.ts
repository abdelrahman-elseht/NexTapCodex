// Owns the signed cookie that tells a guest's later calls which page their slug names, so status, live, cancel, notify and
// got need no D1 read to learn it, in any Worker isolate. It is set on every accepted order, for that slug's calls only
// (Path=/api/pager/<slug>). slug_registry rows are never deleted or moved to another page, so what it says cannot go stale.
// It holds the page id and an HMAC over the slug and that id, nothing about the guest. A cookie that is missing or wrong,
// or a Worker without the loyalty secret, means the D1 read as before (domain/pager-order-guard.ts pageOfSlug).
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { AppVariables, Env } from "../env";
import { loyaltyCardSecret, signBytes } from "../domain/loyalty-keys";
import { pageOfSlug } from "../domain/pager-order-guard";

type App = { Bindings: Env; Variables: AppVariables };
const NAME = "nx_page";
/** How long a guest's phone keeps this cookie and its order cookie (routes/pager.ts). */
export const GUEST_COOKIE_SECONDS = 30 * 86_400;

/** The signature, or null without a secret. "guest-page" keeps it apart from everything else the same secret signs. */
async function signature(env: Env, slug: string, pageId: string): Promise<string | null> {
  let secret: string;
  try { secret = loyaltyCardSecret(env); } catch { return null; }
  const bytes = await signBytes(secret, `guest-page\n${slug}\n${pageId}`);
  return Array.from(bytes.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The answer for an accepted order, with this page's cookie. */
export async function orderAccepted(c: Context<App>, slug: string, pageId: string, body: object): Promise<Response> {
  const signed = await signature(c.env, slug, pageId);
  // the slug as the guest page writes it in the address, which is what a cookie's path is matched against
  if (signed) setCookie(c, NAME, `${pageId}.${signed}`, { path: `/api/pager/${encodeURIComponent(slug)}`, httpOnly: true, secure: true, sameSite: "Strict", maxAge: GUEST_COOKIE_SECONDS });
  return c.json(body, 202);
}

/** The page this slug names: from the guest's cookie when it is signed for this slug, else as pageOfSlug reads it. */
export async function guestPageOfSlug(c: Context<App>, slug: string): Promise<string | null> {
  const kept = getCookie(c, NAME) ?? "", dot = kept.lastIndexOf(".");
  if (dot > 0) {
    const pageId = kept.slice(0, dot), given = kept.slice(dot + 1), expected = await signature(c.env, slug, pageId);
    if (expected && given.length === expected.length) {
      // compared in constant time
      let difference = 0;
      for (let index = 0; index < expected.length; index += 1) difference |= expected.charCodeAt(index) ^ given.charCodeAt(index);
      if (difference === 0) return pageId;
    }
  }
  return pageOfSlug(c.env.DB, slug);
}
