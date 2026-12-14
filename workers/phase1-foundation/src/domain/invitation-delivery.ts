import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { Env } from "../env";
import { DomainError } from "./errors";
import { renderInvitationEmail, type InvitationEmailInput } from "./invitation-email";

export type InvitationDeliveryStatus = "pending" | "processing" | "sent" | "failed" | "unknown";

export interface InvitationDeliveryInput {
  invitationId: string;
  businessId: string;
  recipientEmail: string;
  token: string;
  expiresAt: string;
  operationId?: string;
  now?: Date;
}

export interface PreparedInvitationDelivery {
  eventId: string;
  idempotencyKey: string;
  statement: D1PreparedStatement;
}

export interface InvitationDeliveryResult {
  eventId: string;
  status: InvitationDeliveryStatus;
  providerMessageId?: string;
  errorClass?: string;
}

export interface InvitationDeliveryStatusRecord {
  eventId: string;
  status: InvitationDeliveryStatus;
  attempts: number;
  providerMessageId: string | null;
  errorClass: string | null;
}

/** Creates an encrypted outbox insert. Include the returned statement in the invitation mutation batch. */
export async function prepareInvitationDelivery(env: Pick<Env, "INVITATION_TOKEN_ENCRYPTION_KEY" | "OWNER_INVITATION_URL_TEMPLATE">, db: D1Database, input: InvitationDeliveryInput): Promise<PreparedInvitationDelivery> {
  const now = (input.now ?? new Date()).toISOString();
  const url = renderInvitationUrl(env.OWNER_INVITATION_URL_TEMPLATE, input.token);
  requireSecret(env.INVITATION_TOKEN_ENCRYPTION_KEY, "INVITATION_TOKEN_ENCRYPTION_KEY");
  const eventId = crypto.randomUUID();
  const idempotencyKey = `invitation-${input.invitationId}-${eventId}`.slice(0, 256);
  const envelope = await encryptEnvelope(env.INVITATION_TOKEN_ENCRYPTION_KEY, {
    eventId, invitationId: input.invitationId, businessId: input.businessId, expiresAt: input.expiresAt,
    token: input.token, url, recipientEmail: input.recipientEmail,
  });
  return {
    eventId,
    idempotencyKey,
    statement: db.prepare(`INSERT INTO invitation_delivery_outbox
      (event_id, invitation_id, business_id, encrypted_envelope, idempotency_key, operation_id, status, attempts, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)`)
      .bind(eventId, input.invitationId, input.businessId, JSON.stringify(envelope), idempotencyKey, input.operationId ?? null, now, now),
  };
}

/** Queues a delivery as a standalone operation when the caller has already committed the invitation. */
export async function queueInvitationDelivery(env: Pick<Env, "INVITATION_TOKEN_ENCRYPTION_KEY" | "OWNER_INVITATION_URL_TEMPLATE">, db: D1Database, input: InvitationDeliveryInput): Promise<PreparedInvitationDelivery> {
  const prepared = await prepareInvitationDelivery(env, db, input);
  await prepared.statement.run();
  return prepared;
}

/** Returns delivery metadata only, suitable for replay receipts and owner status responses. */
export async function getInvitationDeliveryStatus(db: D1Database, invitationId: string): Promise<InvitationDeliveryStatusRecord | null> {
  const row = await db.prepare(`SELECT event_id, status, attempts, provider_message_id, error_class
    FROM invitation_delivery_outbox WHERE invitation_id=? ORDER BY created_at DESC LIMIT 1`).bind(invitationId)
    .first<{ event_id: string; status: InvitationDeliveryStatus; attempts: number; provider_message_id: string | null; error_class: string | null }>();
  return row ? { eventId: row.event_id, status: row.status, attempts: row.attempts, providerMessageId: row.provider_message_id, errorClass: row.error_class } : null;
}

/** Sends one pending event. Ambiguous provider outcomes become unknown after the 24-hour provider dedupe window. */
export async function deliverInvitation(env: Pick<Env, "RESEND_API_KEY" | "RESEND_FROM" | "INVITATION_TOKEN_ENCRYPTION_KEY">, db: D1Database, eventId: string, fetcher: typeof fetch = fetch, now = new Date()): Promise<InvitationDeliveryResult> {
  const row = await db.prepare(`SELECT event_id, encrypted_envelope, idempotency_key, status, attempts, created_at FROM invitation_delivery_outbox WHERE event_id = ?`).bind(eventId).first<{ event_id: string; encrypted_envelope: string; idempotency_key: string; status: InvitationDeliveryStatus; attempts: number; created_at: string }>();
  if (!row) throw new Error("delivery_not_found");
  if (row.status === "sent") return { eventId, status: "sent" };
  const age = now.getTime() - Date.parse(row.created_at);
  if (row.status === "unknown" || age >= 24 * 60 * 60 * 1000 && row.attempts > 0) {
    await db.prepare("UPDATE invitation_delivery_outbox SET status='unknown', error_class='provider_window_expired', updated_at=? WHERE event_id=? AND status != 'sent'").bind(now.toISOString(), eventId).run();
    return { eventId, status: "unknown", errorClass: "provider_window_expired" };
  }
  const key = requireSecret(env.INVITATION_TOKEN_ENCRYPTION_KEY, "INVITATION_TOKEN_ENCRYPTION_KEY");
  const from = requireSecret(env.RESEND_FROM, "RESEND_FROM");
  const apiKey = requireSecret(env.RESEND_API_KEY, "RESEND_API_KEY");
  const stored = JSON.parse(row.encrypted_envelope) as EncryptedEnvelope;
  const envelope = await decryptEnvelope(key, stored);
  const email = renderInvitationEmail({ url: envelope.url, recipientEmail: envelope.recipientEmail, expiresAt: stored.expiresAt,
    ...await invitationEmailContext(db, stored.invitationId, stored.businessId) });
  let response: Response;
  try {
    response = await fetcher("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": row.idempotency_key }, body: JSON.stringify({ from, to: [envelope.recipientEmail], subject: email.subject, html: email.html, text: email.text }) });
  } catch {
    await db.prepare("UPDATE invitation_delivery_outbox SET status='failed', attempts=attempts+1, error_class='provider_ambiguous', last_attempt_at=?, updated_at=? WHERE event_id=?").bind(now.toISOString(), now.toISOString(), eventId).run();
    return { eventId, status: "failed", errorClass: "provider_ambiguous" };
  }
  if (!response.ok) {
    const errorClass = response.status >= 500 || response.status === 429 ? "provider_transient" : "provider_rejected";
    await db.prepare("UPDATE invitation_delivery_outbox SET status='failed', attempts=attempts+1, error_class=?, last_attempt_at=?, updated_at=? WHERE event_id=?").bind(errorClass, now.toISOString(), now.toISOString(), eventId).run();
    return { eventId, status: "failed", errorClass };
  }
  const body = await response.json() as { id?: string };
  await db.prepare("UPDATE invitation_delivery_outbox SET status='sent', attempts=attempts+1, provider_message_id=?, sent_at=?, last_attempt_at=?, updated_at=? WHERE event_id=? AND status != 'sent'").bind(body.id ?? "unknown", now.toISOString(), now.toISOString(), now.toISOString(), eventId).run();
  return { eventId, status: "sent", ...(body.id ? { providerMessageId: body.id } : {}) };
}

/** The café's name, who invited, the role and the page language, for the email's words. A failed read only makes the
 * email more generic: it never stops the invitation from being sent. */
async function invitationEmailContext(db: D1Database, invitationId: string, businessId: string): Promise<Partial<InvitationEmailInput>> {
  try {
    const row = await db.prepare(`SELECT b.name AS businessName, i.membership_kind AS membershipKind, oi.verified_email AS inviterEmail,
        (SELECT p.language FROM business_pages p WHERE p.business_id = b.id AND p.deleted_at IS NULL ORDER BY p.page_kind = 'main' DESC, p.created_at LIMIT 1) AS language
      FROM businesses b
      LEFT JOIN owner_invitations i ON i.token_digest = ? AND i.business_id = b.id
      LEFT JOIN owner_identities oi ON oi.id = i.created_by
      WHERE b.id = ?`).bind(invitationId, businessId)
      .first<{ businessName?: unknown; membershipKind?: unknown; inviterEmail?: unknown; language?: unknown }>();
    if (!row) return {};
    return {
      businessName: typeof row.businessName === "string" ? row.businessName : null,
      membershipKind: row.membershipKind === "staff" ? "staff" : row.membershipKind === "owner" ? "owner" : null,
      inviterEmail: typeof row.inviterEmail === "string" ? row.inviterEmail : null,
      locale: row.language === "ar" ? "ar" : "en",
    };
  } catch {
    return {};
  }
}

interface EncryptedEnvelope { v: 1; alg: "A256GCM"; iv: string; ciphertext: string; aad: string; invitationId: string; businessId: string; expiresAt: string; }
function requireSecret(value: string | undefined, name: string): string { if (!value) throw new Error(`${name}_missing`); return value; }
function renderInvitationUrl(template: string | undefined, token: string): string {
  const value = requireSecret(template, "OWNER_INVITATION_URL_TEMPLATE");
  const placeholder = "{{token}}";
  if (/\p{Cc}/u.test(value) || (value.match(/\{\{token\}\}/g)?.length ?? 0) !== 1 || value.replace(placeholder, "").includes("{") || value.replace(placeholder, "").includes("}")) {
    throw new Error("OWNER_INVITATION_URL_TEMPLATE_invalid");
  }
  const [beforeHash] = value.split("#", 2);
  if (beforeHash !== value) throw new Error("OWNER_INVITATION_URL_TEMPLATE_invalid");

  const marker = "invitation-token-placeholder";
  const markerIndex = value.indexOf(placeholder);
  const prefix = value.slice(0, markerIndex);
  const suffix = value.slice(markerIndex + placeholder.length);
  let candidate: URL;
  try {
    candidate = new URL(`${prefix}${marker}${suffix}`);
  } catch {
    throw new DomainError("OWNER_INVITATION_URL_TEMPLATE_invalid", 400);
  }
  if (candidate.protocol !== "https:" || candidate.username || candidate.password || candidate.hash || candidate.origin === "null") {
    throw new Error("OWNER_INVITATION_URL_TEMPLATE_invalid");
  }
  const inPath = candidate.pathname.includes(marker);
  const queryPairs = candidate.search.slice(1).split("&");
  const inQueryValue = candidate.search.length > 1 && queryPairs.some((part) => {
    const equals = part.indexOf("=");
    return equals >= 0 && part.slice(equals + 1).includes(marker);
  });
  if (!inPath && !inQueryValue) throw new Error("OWNER_INVITATION_URL_TEMPLATE_invalid");
  return `${prefix}${encodeURIComponent(token)}${suffix}`;
}
async function deriveKey(secret: string): Promise<CryptoKey> { const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret)); return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]); }
async function encryptEnvelope(secret: string | undefined, input: { eventId: string; invitationId: string; businessId: string; expiresAt: string; token: string; url: string; recipientEmail: string }): Promise<EncryptedEnvelope> { const key = await deriveKey(requireSecret(secret, "INVITATION_TOKEN_ENCRYPTION_KEY")); const iv = crypto.getRandomValues(new Uint8Array(12)); const aad = `${input.eventId}:${input.invitationId}:${input.businessId}:${input.expiresAt}`; const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(JSON.stringify({ token: input.token, url: input.url, recipientEmail: input.recipientEmail }))); return { v: 1, alg: "A256GCM", iv: base64(iv), ciphertext: base64(new Uint8Array(ciphertext)), aad, invitationId: input.invitationId, businessId: input.businessId, expiresAt: input.expiresAt }; }
async function decryptEnvelope(secret: string, envelope: EncryptedEnvelope): Promise<{ token: string; url: string; recipientEmail: string }> { const key = await deriveKey(secret); const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unbase64(envelope.iv) as unknown as BufferSource, additionalData: new TextEncoder().encode(envelope.aad) as unknown as BufferSource }, key, unbase64(envelope.ciphertext) as unknown as BufferSource); return JSON.parse(new TextDecoder().decode(bytes)) as { token: string; url: string; recipientEmail: string }; }
function base64(bytes: Uint8Array): string { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); }
function unbase64(value: string): Uint8Array { const s = atob(value); return Uint8Array.from(s, (c) => c.charCodeAt(0)); }
