// Owns owner sign-in by emailed code (Phase 3 task 4, docs/REBUILD_EXECUTION_PLAN.md "Owner sign-in"): making, sending
// and checking the 6-digit code, its limits, and the session a right code opens. Cloudflare Access protects staff only.
// Limits: a code works for 10 minutes and 5 tries; one email address gets at most one code a minute and 5 an hour; each
// network address is held by OWNER_SIGN_IN_IP_LIMITER (routes/owner-sign-in.ts). A code goes out only to an address that
// has an active owner identity or an open invitation; any other address gets the same answer and no email.
// Sessions: a random cookie value whose SHA-256 is stored with the claims the code proved (owner_sessions, 0041), valid 30
// days from last use or until sign-out (owner's choice 2026-12-14: an owner who keeps using the app is never signed out;
// a phone left unused loses access after 30 days). Renewal writes only once less than OWNER_SESSION_RENEW_DAYS are left,
// so a busy owner costs about two writes a month, not one per request. An address that already has an identity (for example one made under Cloudflare Access) signs in
// as that identity, so its memberships carry over; a new address signs in under OWNER_EMAIL_CODE_ISSUER and becomes an
// identity when it redeems its invitation (invitations.ts). Excludes the email's words (domain/sign-in-code-email.ts).
import type { D1Database } from "@cloudflare/workers-types";
import type { Env } from "../env";
import { renderSignInCodeEmail, type SignInCodeEmailLocale } from "../domain/sign-in-code-email";
import type { VerifiedOwnerClaims } from "./identity";

export const OWNER_EMAIL_CODE_ISSUER = "nextap:owner-email-code";
export const OWNER_SESSION_COOKIE = "nextap_owner_session";
export const SIGN_IN_CODE_MINUTES = 10;
export const SIGN_IN_CODE_TRIES = 5;
export const SIGN_IN_RESEND_SECONDS = 60;
export const SIGN_IN_SENDS_PER_HOUR = 5;
export const OWNER_SESSION_DAYS = 30;
export const OWNER_SESSION_RENEW_DAYS = 15;
// The browser keeps the cookie this long (Chrome's cap); the server's expires_at is what ends a session.
export const OWNER_SESSION_COOKIE_DAYS = 400;

export type CodeRequestResult =
  | { status: "sent"; resendAfterSeconds: number; devCode?: string }
  | { status: "too_soon"; retryAfterSeconds: number }
  | { status: "hour_limit"; retryAfterSeconds: number }
  | { status: "delivery_failed" };

export type CodeCheckResult =
  | { status: "signed_in"; claims: VerifiedOwnerClaims; sessionToken: string; expiresAt: string }
  | { status: "wrong"; triesLeft: number }
  | { status: "expired" };

interface CodeRow { code_digest: string; expires_at: string; attempts: number; last_sent_at: string; window_started_at: string; window_sends: number }

/** Makes a code for the address and emails it when the address may sign in; otherwise stores an unusable code. */
export async function requestSignInCode(
  env: Pick<Env, "DB" | "APP_ENV" | "RESEND_API_KEY" | "RESEND_FROM">,
  input: { emailKey: string; locale: SignInCodeEmailLocale; now?: Date },
  fetcher: typeof fetch = fetch,
): Promise<CodeRequestResult> {
  const db = env.DB;
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const row = await db.prepare(`SELECT code_digest,expires_at,attempts,last_sent_at,window_started_at,window_sends
    FROM owner_sign_in_codes WHERE email_key=?`).bind(input.emailKey).first<CodeRow>();
  const sinceLast = row ? (nowMs - Date.parse(row.last_sent_at)) / 1000 : Infinity;
  if (sinceLast < SIGN_IN_RESEND_SECONDS) return { status: "too_soon", retryAfterSeconds: Math.ceil(SIGN_IN_RESEND_SECONDS - sinceLast) };
  const windowAge = row ? (nowMs - Date.parse(row.window_started_at)) / 1000 : Infinity;
  const sameWindow = windowAge < 3600;
  if (row && sameWindow && row.window_sends >= SIGN_IN_SENDS_PER_HOUR) {
    return { status: "hour_limit", retryAfterSeconds: Math.ceil(3600 - windowAge) };
  }
  const allowed = await mayReceiveCode(db, input.emailKey, now.toISOString());
  const code = randomCode();
  const expiresAt = new Date(nowMs + SIGN_IN_CODE_MINUTES * 60_000).toISOString();
  // An address that may not sign in still gets a row, so it is limited and answered exactly like one that may.
  const digest = await codeDigest(input.emailKey, allowed ? code : `unusable:${randomToken()}`, expiresAt);
  const windowStartedAt = row && sameWindow ? row.window_started_at : now.toISOString();
  const windowSends = row && sameWindow ? row.window_sends + 1 : 1;
  await db.prepare(`INSERT INTO owner_sign_in_codes (email_key,code_digest,expires_at,attempts,last_sent_at,window_started_at,window_sends)
    VALUES (?,?,?,0,?,?,?) ON CONFLICT(email_key) DO UPDATE SET code_digest=excluded.code_digest,expires_at=excluded.expires_at,
    attempts=0,last_sent_at=excluded.last_sent_at,window_started_at=excluded.window_started_at,window_sends=excluded.window_sends`)
    .bind(input.emailKey, digest, expiresAt, now.toISOString(), windowStartedAt, windowSends).run();
  if (!allowed) return { status: "sent", resendAfterSeconds: SIGN_IN_RESEND_SECONDS };
  if (!env.RESEND_API_KEY || !env.RESEND_FROM) {
    // Local runs without a mail key show the code on screen instead; a hosted environment never runs as local.
    if (env.APP_ENV === "local") return { status: "sent", resendAfterSeconds: SIGN_IN_RESEND_SECONDS, devCode: code };
    return { status: "delivery_failed" };
  }
  const email = renderSignInCodeEmail({ code, recipientEmail: input.emailKey, minutes: SIGN_IN_CODE_MINUTES, locale: input.locale });
  try {
    const response = await fetcher("https://api.resend.com/emails", { method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.RESEND_FROM, to: [input.emailKey], subject: email.subject, html: email.html, text: email.text }) });
    if (response.ok) return { status: "sent", resendAfterSeconds: SIGN_IN_RESEND_SECONDS };
  } catch {
    // Falls through: the owner may ask again after the minute.
  }
  return { status: "delivery_failed" };
}

/** Counts one try against the address's code; a right code is used up and opens a session. */
export async function checkSignInCode(
  db: D1Database,
  input: { emailKey: string; code: string; now?: Date },
): Promise<CodeCheckResult> {
  const now = (input.now ?? new Date()).toISOString();
  const row = await db.prepare(`UPDATE owner_sign_in_codes SET attempts=attempts+1
    WHERE email_key=? AND expires_at>? AND attempts<? RETURNING code_digest,expires_at,attempts`)
    .bind(input.emailKey, now, SIGN_IN_CODE_TRIES).first<{ code_digest: string; expires_at: string; attempts: number }>();
  if (!row) return { status: "expired" };
  const given = /^\d{6}$/.test(input.code) ? await codeDigest(input.emailKey, input.code, row.expires_at) : "";
  if (!given || !sameText(given, row.code_digest)) {
    const triesLeft = Math.max(0, SIGN_IN_CODE_TRIES - row.attempts);
    return triesLeft ? { status: "wrong", triesLeft } : { status: "expired" };
  }
  const claims = await claimsForEmail(db, input.emailKey);
  const sessionToken = randomToken();
  const expiresAt = new Date(Date.parse(now) + OWNER_SESSION_DAYS * 86_400_000).toISOString();
  await db.batch([
    db.prepare("DELETE FROM owner_sign_in_codes WHERE email_key=? AND code_digest=?").bind(input.emailKey, row.code_digest),
    // a signed-out session stays until its date, so its phone is still told why when it next asks
    db.prepare("DELETE FROM owner_sessions WHERE email_key=? AND expires_at<=?").bind(input.emailKey, now),
    db.prepare(`INSERT INTO owner_sessions (token_digest,issuer,subject,verified_email,email_key,created_at,expires_at)
      VALUES (?,?,?,?,?,?,?)`).bind(await sha256Hex(sessionToken), claims.issuer, claims.subject, claims.email, claims.emailKey, now, expiresAt),
  ]);
  return { status: "signed_in", claims, sessionToken, expiresAt };
}

/** The claims of a live session cookie, or null. A session with under OWNER_SESSION_RENEW_DAYS left is renewed to 30 days.
 * `onSignedOut`: the session was ended by a sign-out, not by age, so the app can clear that phone fully. */
export async function ownerSessionClaims(db: D1Database, token: string | undefined, now = new Date(), onSignedOut?: () => void): Promise<VerifiedOwnerClaims | null> {
  const digest = await sessionCookieDigest(token);
  return digest ? ownerSessionClaimsOf(db, digest, now, onSignedOut) : null;
}

/** What D1 keeps of a session cookie. */
export const sessionDigest = (token: string) => sha256Hex(token);

/** sessionDigest of a cookie that is shaped like a session, else null: such a cookie is never looked up. */
export const sessionCookieDigest = async (token: string | undefined): Promise<string | null> =>
  token && /^[A-Za-z0-9_-]{43}$/.test(token) ? sha256Hex(token) : null;

export type OwnerSessionRow = { issuer: string; subject: string; verified_email: string; email_key: string; expires_at: string; revoked_at: string | null;
  identity_id: string | null; identity_email: string; identity_email_key: string };

/** The read of one session by its digest, as a statement, so a cashier phone can ask it in one D1 call with its lock
 *  (routes/owner-counter.ts counterGate). Its row means nothing until ownerSessionClaimsFrom has judged it. */
export function ownerSessionRead(db: D1Database, digest: string) {
  // with the active identity it stands for (one per issuer and subject), so the sign-in check needs no second question
  return db.prepare(`SELECT s.issuer,s.subject,s.verified_email,s.email_key,s.expires_at,s.revoked_at,
      i.id AS identity_id,i.verified_email AS identity_email,i.email_key AS identity_email_key
    FROM owner_sessions s LEFT JOIN owner_identities i ON i.issuer=s.issuer AND i.subject=s.subject AND i.active=1 WHERE s.token_digest=?`)
    .bind(digest);
}

/** The same for a session known by its digest (order-book-staff-calls.ts). */
export async function ownerSessionClaimsOf(db: D1Database, digest: string, now = new Date(), onSignedOut?: () => void): Promise<VerifiedOwnerClaims | null> {
  return ownerSessionClaimsFrom(db, digest, await ownerSessionRead(db, digest).first<OwnerSessionRow>(), now, onSignedOut);
}

/** The claims of the row ownerSessionRead gave for this digest (none: null), renewing a session that is due. */
export async function ownerSessionClaimsFrom(db: D1Database, digest: string, row: OwnerSessionRow | null, now = new Date(), onSignedOut?: () => void): Promise<VerifiedOwnerClaims | null> {
  if (!row) return null;
  if (row.revoked_at) { onSignedOut?.(); return null; }
  if (row.expires_at <= now.toISOString()) return null;
  const renewBefore = new Date(now.getTime() + OWNER_SESSION_RENEW_DAYS * 86_400_000).toISOString();
  if (row.expires_at < renewBefore) {
    // Guarded on the old expiry, so parallel requests renew once and a sign-out in between stays.
    await db.prepare("UPDATE owner_sessions SET expires_at=? WHERE token_digest=? AND revoked_at IS NULL AND expires_at=?")
      .bind(new Date(now.getTime() + OWNER_SESSION_DAYS * 86_400_000).toISOString(), digest, row.expires_at).run();
  }
  return { issuer: row.issuer, subject: row.subject, email: row.verified_email, emailKey: row.email_key,
    identity: row.identity_id === null ? null : { id: row.identity_id, issuer: row.issuer, subject: row.subject, verified_email: row.identity_email, email_key: row.identity_email_key } };
}

/** Ends the session of this cookie, if any. */
export async function revokeOwnerSession(db: D1Database, token: string | undefined, now = new Date()): Promise<void> {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  await db.prepare("UPDATE owner_sessions SET revoked_at=? WHERE token_digest=? AND revoked_at IS NULL")
    .bind(now.toISOString(), await sha256Hex(token)).run();
}

/** "Lost a phone?": ends every other session of the address this cookie signed in with, cashier phones included (they run
 *  on such a session). False when the cookie is not a live session, and then nothing is ended. */
export async function revokeOtherOwnerSessions(db: D1Database, token: string | undefined, now = new Date()): Promise<boolean> {
  const claims = await ownerSessionClaims(db, token, now);
  if (!claims || !token) return false;
  await db.prepare("UPDATE owner_sessions SET revoked_at=? WHERE email_key=? AND token_digest<>? AND revoked_at IS NULL")
    .bind(now.toISOString(), claims.emailKey, await sha256Hex(token)).run();
  return true;
}

/** An address may get a code when it has an active owner identity or an open invitation. */
async function mayReceiveCode(db: D1Database, emailKey: string, now: string): Promise<boolean> {
  const row = await db.prepare(`SELECT 1 AS ok WHERE EXISTS (SELECT 1 FROM owner_identities WHERE email_key=? AND active=1)
    OR EXISTS (SELECT 1 FROM owner_invitations WHERE invited_email_key=? AND revoked_at IS NULL AND redeemed_at IS NULL AND expires_at>?)`)
    .bind(emailKey, emailKey, now).first<{ ok: number }>();
  return row?.ok === 1;
}

/** The address's existing active identity (the one with most memberships), else a new email-code identity. */
async function claimsForEmail(db: D1Database, emailKey: string): Promise<VerifiedOwnerClaims> {
  const identity = await db.prepare(`SELECT i.issuer,i.subject,i.verified_email FROM owner_identities i
    WHERE i.email_key=? AND i.active=1
    ORDER BY (SELECT count(*) FROM owner_memberships m WHERE m.identity_id=i.id AND m.active=1) DESC, i.created_at ASC LIMIT 1`)
    .bind(emailKey).first<{ issuer: string; subject: string; verified_email: string }>();
  if (identity) return { issuer: identity.issuer, subject: identity.subject, email: identity.verified_email, emailKey };
  return { issuer: OWNER_EMAIL_CODE_ISSUER, subject: emailKey, email: emailKey, emailKey };
}

export function randomCode(): string {
  // Rejection sampling keeps every 6-digit code equally likely.
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const value = new Uint32Array(1);
  do crypto.getRandomValues(value); while (value[0]! >= limit);
  return String(value[0]! % 1_000_000).padStart(6, "0");
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function codeDigest(emailKey: string, code: string, expiresAt: string): Promise<string> {
  return sha256Hex(`owner-sign-in\0${emailKey}\0${code}\0${expiresAt}`);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sameText(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}
