// Owns the owner sign-in HTTP side: ask for a code, check it (sets the session cookie), sign out this phone or all the
// others. Rules and limits live in security/owner-sign-in.ts. Answers never say whether an address has an account. The
// cookie is host-only, HttpOnly, Secure and SameSite=Strict, so another site can neither read it nor make the owner's
// phone send it.
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { canonicalOwnerEmail } from "../security/identity";
import { checkSignInCode, OWNER_SESSION_COOKIE, OWNER_SESSION_COOKIE_DAYS, requestSignInCode, revokeOtherOwnerSessions, revokeOwnerSession } from "../security/owner-sign-in";
import { counterGate } from "./owner-counter";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

const emailField = z.string().trim().min(3).max(320);

/** False when this network address has asked too often (OWNER_SIGN_IN_IP_LIMITER; unbound locally). */
async function addressAllowed(context: Context<App>, action: "code" | "verify"): Promise<boolean> {
  const limiter = context.env.OWNER_SIGN_IN_IP_LIMITER;
  if (!limiter) return true;
  const ip = context.req.header("CF-Connecting-IP") ?? "unknown";
  return (await limiter.limit({ key: `${action}:${ip}` })).success;
}

function emailKeyOf(value: string): string | null {
  // People type addresses with capitals in the domain and spaces around; the key keeps the local part as typed.
  return canonicalOwnerEmail(value.trim());
}

router.post("/owner/sign-in/code", async (context) => {
  context.header("cache-control", "private, no-store");
  const body = z.object({ email: emailField, locale: z.enum(["en", "ar"]).default("en") }).strict().parse(await context.req.json());
  const emailKey = emailKeyOf(body.email);
  if (!emailKey) return context.json({ error: "email_invalid" }, 422);
  if (!await addressAllowed(context, "code")) return context.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  const result = await requestSignInCode(context.env, { emailKey, locale: body.locale });
  if (result.status === "delivery_failed") return context.json({ error: "sign_in_email_unavailable" }, 503);
  if (result.status !== "sent") {
    const error = result.status === "too_soon" ? "code_recently_sent" : "code_send_limit";
    return context.json({ error, retryAfterSeconds: result.retryAfterSeconds }, 429, { "Retry-After": String(result.retryAfterSeconds) });
  }
  return context.json({ sent: true, resendAfterSeconds: result.resendAfterSeconds, ...(result.devCode ? { devCode: result.devCode } : {}) });
});

router.post("/owner/sign-in/verify", async (context) => {
  context.header("cache-control", "private, no-store");
  const body = z.object({ email: emailField, code: z.string().trim().max(12) }).strict().parse(await context.req.json());
  const emailKey = emailKeyOf(body.email);
  if (!emailKey) return context.json({ error: "email_invalid" }, 422);
  if (!await addressAllowed(context, "verify")) return context.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  const result = await checkSignInCode(context.env.DB, { emailKey, code: body.code.replace(/\s+/g, "") });
  if (result.status === "expired") return context.json({ error: "code_expired" }, 401);
  if (result.status === "wrong") return context.json({ error: "code_wrong", triesLeft: result.triesLeft }, 401);
  setCookie(context, OWNER_SESSION_COOKIE, result.sessionToken, { path: "/", httpOnly: true, secure: true, sameSite: "Strict",
    maxAge: OWNER_SESSION_COOKIE_DAYS * 86_400, prefix: "host" });
  return context.json({ signedIn: true, email: result.claims.email });
});

router.post("/owner/sign-out", async (context) => {
  context.header("cache-control", "private, no-store");
  await revokeOwnerSession(context.env.DB, getCookie(context, OWNER_SESSION_COOKIE, "host"));
  deleteCookie(context, OWNER_SESSION_COOKIE, { path: "/", secure: true, prefix: "host" });
  return context.json({ signedOut: true });
});

// Gated like the owner routes: this router is mounted before them, and a phone in cashier mode must not sign the owner out.
router.post("/owner/sign-out-others", counterGate, async (context) => {
  context.header("cache-control", "private, no-store");
  if (!await revokeOtherOwnerSessions(context.env.DB, getCookie(context, OWNER_SESSION_COOKIE, "host"))) return context.json({ error: "unauthorized" }, 401);
  return context.json({ signedOutOthers: true });
});

export default router;
