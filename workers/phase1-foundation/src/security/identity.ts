import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { AppVariables, Env, OwnerActor, StaffRole } from "../env";
import { roleCapabilities } from "./capabilities";
import { OWNER_SESSION_COOKIE, ownerSessionClaimsFrom, ownerSessionRead, sessionCookieDigest, type OwnerSessionRow } from "./owner-sign-in";

const validRoles = new Set<StaffRole>(["administrator", "publisher", "editor", "inventory", "auditor"]);
export const localOwnerDemo = {
  databaseName: "nextap-owner-demo",
  persistDirectory: ".wrangler/owner-demo",
  issuer: "https://owner-demo.cloudflareaccess.com",
  subject: "nextap-local-owner-demo",
  email: "owner-demo@example.test",
  identityId: "owner-demo-fixed-identity",
  businessId: "owner-demo-business",
  pageId: "owner-demo-page",
} as const;

export interface VerifiedOwnerClaims {
  issuer: string;
  subject: string;
  email: string;
  emailKey: string;
  /** The active identity these claims stand for (null: none), when it was read with them; undefined: not read yet. */
  identity?: IdentityRow | null;
}
type IdentityRow = { id: string; issuer: string; subject: string; verified_email: string; email_key: string };

/** Canonical email for invitation matching: preserve the local part, lowercase only the domain. */
export function canonicalOwnerEmail(email: string): string | null {
  if (email.length > 320 || email.trim() !== email) return null;
  const separator = email.lastIndexOf("@");
  if (separator < 1 || separator === email.length - 1 || email.indexOf("@") !== separator) return null;
  const local = email.slice(0, separator);
  const domain = email.slice(separator + 1);
  const localAtom = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+";
  const domainLabels = domain.split(".");
  if (local.length > 64 || !new RegExp(`^${localAtom}(?:\\.${localAtom})*$`).test(local) ||
    domain.length > 253 || domainLabels.length < 2 || domainLabels.some((label) =>
      label.length < 1 || label.length > 63 || !/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label))) return null;
  return `${local}@${domain.toLowerCase()}`;
}

/** Verifies the separate owner Access assertion and preserves its signed issuer, subject, and email claims. */
export async function verifyOwnerIdentityToken(
  assertion: string,
  input: { issuer: string; audience: string; keySet: JWTVerifyGetKey },
): Promise<VerifiedOwnerClaims | null> {
  const issuer = trustedAccessIssuer(input.issuer);
  if (!issuer || !input.audience) return null;
  try {
    const { payload } = await jwtVerify(assertion, input.keySet, {
      algorithms: ["RS256"], issuer, audience: input.audience, requiredClaims: ["exp", "iat", "sub", "email"], clockTolerance: 5,
    });
    if (typeof payload.iat !== "number" || payload.iat > Math.floor(Date.now() / 1000) + 5) return null;
    const email = typeof payload.email === "string" ? payload.email : "";
    const emailKey = canonicalOwnerEmail(email);
    if (!payload.sub || !emailKey) return null;
    return { issuer, subject: payload.sub, email, emailKey };
  } catch {
    return null;
  }
}

/** Owner authentication (emailed-code session) is independent from staff roles and grants. */
export const authenticateOwner: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (context, next) => {
  const demoConfigPresent = context.env.LOCAL_OWNER_DEMO !== undefined ||
    context.env.LOCAL_OWNER_DEMO_DATABASE_NAME !== undefined || context.env.LOCAL_OWNER_DEMO_PERSIST_DIRECTORY !== undefined;
  if (context.env.APP_ENV !== "local" && demoConfigPresent) {
    return context.json({ error: "local_owner_demo_unavailable" }, 503);
  }
  if (context.env.LOCAL_OWNER_DEMO !== undefined && context.env.LOCAL_OWNER_DEMO !== "1") {
    return context.json({ error: "local_owner_demo_unavailable" }, 503);
  }
  if (demoConfigPresent && context.env.LOCAL_OWNER_DEMO !== "1") {
    return context.json({ error: "local_owner_demo_unavailable" }, 503);
  }
  if (context.env.LOCAL_OWNER_DEMO === "1") {
    if (context.env.APP_ENV !== "local" || context.env.LOCAL_OWNER_DEMO_DATABASE_NAME !== localOwnerDemo.databaseName ||
      context.env.LOCAL_OWNER_DEMO_PERSIST_DIRECTORY !== localOwnerDemo.persistDirectory) {
      return context.json({ error: "local_owner_demo_unavailable" }, 503);
    }
    const identity = await context.env.DB.prepare(`SELECT id,issuer,subject,verified_email,email_key
      FROM owner_identities WHERE id=? AND issuer=? AND subject=? AND verified_email=? AND email_key=? AND active=1`)
      .bind(localOwnerDemo.identityId, localOwnerDemo.issuer, localOwnerDemo.subject, localOwnerDemo.email, localOwnerDemo.email)
      .first<{ id: string; issuer: string; subject: string; verified_email: string; email_key: string }>();
    const membership = await context.env.DB.prepare(`SELECT m.business_id FROM owner_memberships m
      JOIN owner_service_settings s ON s.business_id=m.business_id AND s.enabled=1
      WHERE m.id='owner-demo-fixed-membership' AND m.identity_id=? AND m.business_id=?
        AND m.membership_kind='owner' AND m.active=1`)
      .bind(localOwnerDemo.identityId, localOwnerDemo.businessId).first<{ business_id: string }>();
    const otherMembership = await context.env.DB.prepare(`SELECT 1 AS found FROM owner_memberships
      WHERE identity_id=? AND active=1 AND (id!='owner-demo-fixed-membership' OR business_id!=?) LIMIT 1`)
      .bind(localOwnerDemo.identityId, localOwnerDemo.businessId).first();
    const page = await context.env.DB.prepare(`SELECT 1 AS found FROM business_pages
      WHERE id=? AND business_id=? AND deleted_at IS NULL`)
      .bind(localOwnerDemo.pageId, localOwnerDemo.businessId).first();
    if (!identity || !membership || otherMembership || !page) return context.json({ error: "local_owner_demo_unavailable" }, 503);
    context.set("ownerActor", { identityId: identity.id, issuer: identity.issuer, subject: identity.subject,
      email: identity.verified_email, isLocalDemoOwner: true });
    await next();
    return;
  }
  const claims = await (context.get("ownerClaims") ?? resolveOwnerClaims(context));
  // `signedOut`: this session was ended by a sign-out, not by age; the app then clears the phone fully
  if (!claims) return context.json({ error: "unauthorized", ...(context.get("sessionSignedOut") ? { signedOut: true } : {}) }, 401);
  if (claims.issuer === localOwnerDemo.issuer && claims.subject === localOwnerDemo.subject && claims.email === localOwnerDemo.email) {
    return context.json({ error: "local_owner_demo_unavailable" }, 503);
  }
  const identity = claims.identity !== undefined ? claims.identity : await context.env.DB.prepare(`SELECT id, issuer, subject, verified_email, email_key
    FROM owner_identities WHERE issuer = ? AND subject = ? AND active = 1`)
    .bind(claims.issuer, claims.subject).first<IdentityRow>();
  if (!identity || identity.email_key !== claims.emailKey) return context.json({ error: "forbidden" }, 403);
  const actor: OwnerActor = {
    identityId: identity.id,
    issuer: identity.issuer,
    subject: identity.subject,
    email: identity.verified_email,
  };
  context.set("ownerActor", actor);
  await next();
};

/** Local test auth is on: the x-local-test-owner headers sign in, and no session is looked up. */
const testHeadersSignIn = (env: Env) => env.APP_ENV === "local" && env.LOCAL_TEST_AUTH === "true";

/** The digest of the emailed-code session resolveOwnerClaims looks up for this request, or null when it looks up none. Costs
 *  no read. A tap over a staff connection looks up the session it was opened with (order-book-staff-calls.ts). */
export async function ownerSessionAsked(context: Context<{ Bindings: Env; Variables: AppVariables }>): Promise<string | null> {
  const live = context.env.LIVE_SIGN_IN;
  if (live) return live.session;
  return testHeadersSignIn(context.env) ? null : sessionCookieDigest(getCookie(context, OWNER_SESSION_COOKIE, "host"));
}

/** Owner claims for a request: the local test-auth headers when local test auth is on, otherwise the emailed-code session
 *  cookie (security/owner-sign-in.ts), otherwise a verified Access assertion where an older setup still configures one.
 *  `found`: the row of ownerSessionAsked's session when the caller has just read it (null: there is none); it is judged
 *  here as if read here. */
export async function resolveOwnerClaims(context: Context<{ Bindings: Env; Variables: AppVariables }>, found?: OwnerSessionRow | null): Promise<VerifiedOwnerClaims | null> {
  const { OWNER_ACCESS_ISSUER, LIVE_SIGN_IN, DB } = context.env;
  if (!LIVE_SIGN_IN && testHeadersSignIn(context.env)) {
    const issuer = trustedAccessIssuer(OWNER_ACCESS_ISSUER ?? "");
    const subject = context.req.header("x-local-test-owner")?.trim();
    const email = context.req.header("x-local-test-owner-email");
    const emailKey = email ? canonicalOwnerEmail(email) : null;
    return issuer && subject && email && emailKey ? { issuer, subject, email, emailKey } : null;
  }
  const digest = await ownerSessionAsked(context);
  if (digest) {
    const row = found !== undefined ? found : await ownerSessionRead(DB, digest).first<OwnerSessionRow>();
    const session = await ownerSessionClaimsFrom(DB, digest, row, new Date(), () => context.set("sessionSignedOut", true));
    if (session) return session;
  }
  // a tap over a staff connection has only that session
  return LIVE_SIGN_IN ? null : resolveVerifiedOwnerClaims(context);
}

/** Verifies a real Access assertion without the local test-auth header shortcut. */
export async function resolveVerifiedOwnerClaims(context: Context<{ Bindings: Env; Variables: AppVariables }>): Promise<VerifiedOwnerClaims | null> {
  const { OWNER_ACCESS_ISSUER, OWNER_ACCESS_AUD } = context.env;
  const assertion = context.req.header("Cf-Access-Jwt-Assertion");
  if (!assertion || !OWNER_ACCESS_ISSUER || !OWNER_ACCESS_AUD) return null;
  const issuer = trustedAccessIssuer(OWNER_ACCESS_ISSUER);
  if (!issuer) return null;
  const keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
  return verifyOwnerIdentityToken(assertion, { issuer, audience: OWNER_ACCESS_AUD, keySet: keys });
}

function trustedAccessIssuer(value: string): string | null {
  try {
    const issuer = new URL(value);
    if (issuer.protocol !== "https:" || !issuer.hostname.endsWith(".cloudflareaccess.com") ||
      issuer.username || issuer.password || issuer.pathname !== "/" || issuer.search || issuer.hash) return null;
    return issuer.origin;
  } catch {
    return null;
  }
}

export const authenticateStaff: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (context, next) => {
  const subject = await resolveSubject(context);
  if (!subject) return context.json({ error: "unauthorized" }, 401);

  const identity = await context.env.DB.prepare(
    "SELECT subject, role FROM staff_identities WHERE subject = ? AND active = 1",
  ).bind(subject).first<{ subject: string; role: string }>();

  if (!identity || !validRoles.has(identity.role as StaffRole)) {
    return context.json({ error: "forbidden" }, 403);
  }

  const role = identity.role as StaffRole;
  context.set("actor", {
    subject: identity.subject,
    role,
    capabilities: new Set(roleCapabilities[role]),
  });
  await next();
};

async function resolveSubject(context: Context<{ Bindings: Env; Variables: AppVariables }>): Promise<string | null> {
  const { APP_ENV, LOCAL_TEST_AUTH, CLOUDFLARE_ACCESS_ISSUER, CLOUDFLARE_ACCESS_AUD } = context.env;
  if (APP_ENV === "local" && LOCAL_TEST_AUTH === "true") {
    return context.req.header("x-local-test-staff")?.trim() || null;
  }

  const assertion = context.req.header("Cf-Access-Jwt-Assertion");
  if (!assertion || !CLOUDFLARE_ACCESS_ISSUER || !CLOUDFLARE_ACCESS_AUD) return null;
  try {
    const issuer = new URL(CLOUDFLARE_ACCESS_ISSUER);
    if (issuer.protocol !== "https:" || !issuer.hostname.endsWith(".cloudflareaccess.com") ||
      issuer.username || issuer.password || issuer.pathname !== "/" || issuer.search || issuer.hash) return null;
    const keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
    const { payload } = await jwtVerify(assertion, keys, {
      algorithms: ["RS256"], issuer: issuer.origin, audience: CLOUDFLARE_ACCESS_AUD,
      requiredClaims: ["exp", "iat", "sub"],
    });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export function requireCapability(
  context: Context<{ Bindings: Env; Variables: AppVariables }>,
  capability: string,
): Response | null {
  return context.get("actor").capabilities.has(capability)
    ? null
    : context.json({ error: "forbidden" }, 403);
}
