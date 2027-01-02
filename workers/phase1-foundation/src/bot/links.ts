// Owns who may run a business's Telegram bot: one-use link codes, the one linked person per business (the owner or one
// collaborator), closing the link (both start or stop what the bot sends by itself, notices.ts), and the per-command permission check that reuses the owner app's authorization.
// Excludes Telegram transport (telegram-api.ts) and conversation (webhook.ts and the bot layers).
import type { D1Database } from "@cloudflare/workers-types";
import type { OwnerActor } from "../env";
import { authorizeOwnerPage, ownerCapabilityModule, pageFenceSql } from "../security/authorization";
import { digestInvitationToken } from "../security/invitation-tokens";
import { DomainError } from "../domain/errors";
import { startDue, stopNotices } from "./notices";

export const LINK_CODE_TTL_MS = 10 * 60_000;
/** /start payloads are limited to 64 characters of A-Z a-z 0-9 _ -; 16 random bytes in base64url are 22. */
export const LINK_CODE_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export interface BotPerson {
  businessId: string;
  pageId: string;
  membershipId: string;
  membershipKind: "owner" | "staff";
  chatId: string;
  /** The page's time zone: the café's local day. */
  timeZone: string | null;
  actor: OwnerActor;
}

export type BotPersonLookup = { status: "none" } | { status: "closed"; businessId: string } | { status: "active"; person: BotPerson };

function randomLinkCode(): string {
  let binary = "";
  for (const byte of crypto.getRandomValues(new Uint8Array(16))) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function audit(db: D1Database, input: { actorId: string; operation: string; businessId: string; entityId: string; metadata: Record<string, unknown>; at: string }) {
  return db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,?,?,'telegram_bot',?,'succeeded',?,?)`)
    .bind(crypto.randomUUID(), input.actorId, input.operation, input.businessId, input.entityId, JSON.stringify(input.metadata), input.at);
}

/** Makes the one valid code for a business (older unused codes stop working). The person is the owner or an active
 *  collaborator who can read the page; the caller has already checked that the requester is the business's owner. */
export async function createLinkCode(db: D1Database, input: { businessId: string; membershipId: string; pageId: string; createdBy: string; now: Date }): Promise<{ code: string; expiresAt: string }> {
  const target = await db.prepare(`SELECT m.membership_kind AS kind,
      (SELECT active FROM owner_page_grants g WHERE g.membership_id=m.id AND g.page_id=p.id AND g.capability='page:read') AS can_read
    FROM owner_memberships m JOIN owner_identities i ON i.id=m.identity_id AND i.active=1
    JOIN business_pages p ON p.id=? AND p.business_id=m.business_id AND p.deleted_at IS NULL AND p.archived_at IS NULL
    WHERE m.id=? AND m.business_id=? AND m.active=1`)
    .bind(input.pageId, input.membershipId, input.businessId).first<{ kind: "owner" | "staff"; can_read: number | null }>();
  if (!target) throw new DomainError("telegram_link_target_not_found", 404);
  if (target.kind === "staff" && target.can_read !== 1) throw new DomainError("telegram_link_target_no_page_access", 409);
  const code = randomLinkCode();
  const createdAt = input.now.toISOString();
  const expiresAt = new Date(input.now.getTime() + LINK_CODE_TTL_MS).toISOString();
  await db.batch([
    db.prepare("DELETE FROM telegram_link_codes WHERE business_id=?").bind(input.businessId),
    db.prepare(`INSERT INTO telegram_link_codes (code_hash,business_id,membership_id,page_id,created_by,created_at,expires_at)
      VALUES (?,?,?,?,?,?,?)`).bind(await digestInvitationToken(code), input.businessId, input.membershipId, input.pageId,
      input.createdBy, createdAt, expiresAt),
  ]);
  return { code, expiresAt };
}

/** `cafe`: the business's name. `lostChatId`: the chat of another Telegram account that had the link until now. */
export type ConsumeLinkResult = { ok: true; businessId: string; pageId: string; membershipKind: "owner" | "staff"; replaced: boolean; cafe: string; lostChatId: string | null }
  | { ok: false; reason: "invalid_code" | "linked_elsewhere" };

/** Links the Telegram account that sent /start <code>. A code works once and only until it expires; the link replaces
 *  any earlier person for that business, and nothing of the earlier chat is left to them. What createLinkCode checked is checked
 *  again now. An account already linked to another business is refused (it unlinks first) and the code stays usable. */
export async function consumeLinkCode(db: D1Database, input: { code: string; telegramUserId: string; chatId: string; now: Date }): Promise<ConsumeLinkResult> {
  if (!LINK_CODE_PATTERN.test(input.code)) return { ok: false, reason: "invalid_code" };
  const codeHash = await digestInvitationToken(input.code);
  const at = input.now.toISOString();
  const row = await db.prepare(`SELECT c.business_id, c.membership_id, c.page_id, m.identity_id, m.membership_kind, b.name AS cafe
    FROM telegram_link_codes c JOIN businesses b ON b.id=c.business_id
    JOIN owner_memberships m ON m.id=c.membership_id AND m.business_id=c.business_id AND m.active=1
    JOIN owner_identities i ON i.id=m.identity_id AND i.active=1
    JOIN business_pages p ON p.id=c.page_id AND p.business_id=c.business_id AND p.deleted_at IS NULL AND p.archived_at IS NULL
    WHERE c.code_hash=? AND c.used_at IS NULL AND c.expires_at>?
      AND (m.membership_kind='owner' OR EXISTS (SELECT 1 FROM owner_page_grants g
        WHERE g.membership_id=m.id AND g.page_id=p.id AND g.capability='page:read' AND g.active=1))
      AND EXISTS (SELECT 1 FROM owner_memberships o JOIN owner_identities oi ON oi.id=o.identity_id AND oi.active=1
        WHERE o.identity_id=c.created_by AND o.business_id=c.business_id AND o.membership_kind='owner' AND o.active=1)`)
    .bind(codeHash, at).first<{ business_id: string; membership_id: string; page_id: string; identity_id: string; membership_kind: "owner" | "staff"; cafe: string }>();
  if (!row) return { ok: false, reason: "invalid_code" };
  const linkedElsewhere = async () => await db.prepare("SELECT business_id FROM telegram_bot_links WHERE telegram_user_id=? AND business_id<>?")
    .bind(input.telegramUserId, row.business_id).first() !== null;
  if (await linkedElsewhere()) return { ok: false, reason: "linked_elsewhere" };
  // Claim the code first, so two /start messages with the same code cannot both link.
  const claim = await db.prepare("UPDATE telegram_link_codes SET used_at=? WHERE code_hash=? AND used_at IS NULL AND expires_at>?")
    .bind(at, codeHash, at).run();
  if (claim.meta.changes !== 1) return { ok: false, reason: "invalid_code" };
  const previous = await db.prepare("SELECT membership_id, telegram_user_id, telegram_chat_id FROM telegram_bot_links WHERE business_id=?")
    .bind(row.business_id).first<{ membership_id: string; telegram_user_id: string; telegram_chat_id: string }>();
  const link = [
    db.prepare("DELETE FROM telegram_bot_links WHERE business_id=?").bind(row.business_id),
    db.prepare("DELETE FROM telegram_bot_sessions WHERE business_id=?").bind(row.business_id),
    db.prepare(`INSERT INTO telegram_bot_links (business_id,membership_id,identity_id,page_id,telegram_user_id,telegram_chat_id,linked_by,linked_at)
      VALUES (?,?,?,?,?,?,?,?)`).bind(row.business_id, row.membership_id, row.identity_id, row.page_id, input.telegramUserId,
      input.chatId, row.identity_id, at),
    ...await startDue(db, { businessId: row.business_id, pageId: row.page_id, now: input.now }),
    audit(db, { actorId: row.identity_id, operation: "telegram.link", businessId: row.business_id, entityId: row.membership_id,
      metadata: { pageId: row.page_id, membershipKind: row.membership_kind, replacedMembershipId: previous?.membership_id ?? null }, at }),
  ];
  try { await db.batch(link); } catch (error) {
    // Another business's code won this Telegram account since the check above (it is unique): nothing was linked here.
    if (!await linkedElsewhere()) throw error;
    await db.prepare("UPDATE telegram_link_codes SET used_at=NULL WHERE code_hash=? AND used_at=?").bind(codeHash, at).run();
    return { ok: false, reason: "linked_elsewhere" };
  }
  return { ok: true, businessId: row.business_id, pageId: row.page_id, membershipKind: row.membership_kind, replaced: Boolean(previous), cafe: row.cafe,
    lostChatId: previous && previous.telegram_user_id !== input.telegramUserId ? previous.telegram_chat_id : null };
}

/** Closes the business's bot link (the owner app's Disconnect, the person's /revoke, or a membership that ended) and forgets
 *  its chat; returns the chat that had it, null when nothing was closed. Disconnect also ends the codes nobody used yet.
 *  `telegramUserId`: only that account's link, so a late /revoke never closes the link of the person who came next. */
export async function closeLink(db: D1Database, input: { businessId: string; actorId: string; reason: "owner_revoked" | "person_revoked" | "membership_inactive"; telegramUserId?: string; now: Date }): Promise<{ chatId: string } | null> {
  const at = input.now.toISOString();
  if (input.reason === "owner_revoked") await db.prepare("DELETE FROM telegram_link_codes WHERE business_id=? AND used_at IS NULL").bind(input.businessId).run();
  const link = await db.prepare("SELECT membership_id, telegram_user_id, telegram_chat_id FROM telegram_bot_links WHERE business_id=?1 AND (?2 IS NULL OR telegram_user_id=?2)")
    .bind(input.businessId, input.telegramUserId ?? null).first<{ membership_id: string; telegram_user_id: string; telegram_chat_id: string }>();
  if (!link) return null;
  const [closed] = await db.batch([
    db.prepare("DELETE FROM telegram_bot_links WHERE business_id=? AND telegram_user_id=?").bind(input.businessId, link.telegram_user_id),
    // This and stopNotices leave everything as it is when somebody else was linked in between.
    db.prepare("DELETE FROM telegram_bot_sessions WHERE business_id=?1 AND NOT EXISTS (SELECT 1 FROM telegram_bot_links WHERE business_id=?1)").bind(input.businessId),
    stopNotices(db, input.businessId, input.now),
    audit(db, { actorId: input.actorId, operation: "telegram.unlink", businessId: input.businessId, entityId: link.membership_id,
      metadata: { reason: input.reason }, at }),
  ]);
  return closed?.meta.changes === 1 ? { chatId: link.telegram_chat_id } : null;
}

/** The person behind a Telegram account. A link whose membership, identity or owner service is no longer active is
 *  reported as closed; the caller closes it. */
export async function findBotPerson(db: D1Database, telegramUserId: string): Promise<BotPersonLookup> {
  const row = await db.prepare(`SELECT l.business_id, l.page_id, l.membership_id, l.telegram_chat_id,
      m.membership_kind, m.active AS membership_active, i.id AS identity_id, i.issuer, i.subject, i.verified_email, i.active AS identity_active,
      s.enabled AS service_enabled, p.timezone
    FROM telegram_bot_links l
    LEFT JOIN business_pages p ON p.id=l.page_id
    LEFT JOIN owner_memberships m ON m.id=l.membership_id AND m.business_id=l.business_id AND m.identity_id=l.identity_id
    LEFT JOIN owner_identities i ON i.id=l.identity_id
    LEFT JOIN owner_service_settings s ON s.business_id=l.business_id
    WHERE l.telegram_user_id=?`).bind(telegramUserId).first<{
      business_id: string; page_id: string; membership_id: string; telegram_chat_id: string; membership_kind: "owner" | "staff" | null;
      membership_active: number | null; identity_id: string | null; issuer: string | null; subject: string | null; verified_email: string | null;
      identity_active: number | null; service_enabled: number | null; timezone: string | null }>();
  if (!row) return { status: "none" };
  if (row.membership_active !== 1 || row.identity_active !== 1 || row.service_enabled !== 1 || !row.membership_kind ||
    !row.identity_id || !row.issuer || !row.subject || !row.verified_email) return { status: "closed", businessId: row.business_id };
  return { status: "active", person: { businessId: row.business_id, pageId: row.page_id, membershipId: row.membership_id,
    membershipKind: row.membership_kind, chatId: row.telegram_chat_id, timeZone: row.timezone,
    actor: { identityId: row.identity_id, issuer: row.issuer, subject: row.subject, email: row.verified_email } } };
}

/** The owner app's authorization for one capability, with the fences read now: the bot holds no stale copy, so only
 *  access itself decides (membership, service, page, module assignment and, for a collaborator, the page grant). */
export async function botMay(db: D1Database, person: BotPerson, capability: string): Promise<boolean> {
  const moduleId = ownerCapabilityModule[capability];
  if (!moduleId) return false;
  const fences = await db.prepare(`SELECT m.grant_revision, s.grant_revision AS service_revision, a.revision AS assignment_revision,
      ma.revision AS module_revision,
      ${pageFenceSql("m.id", "a.page_id")} AS page_grant_revision
    FROM owner_memberships m JOIN owner_service_settings s ON s.business_id=m.business_id
    JOIN owner_page_assignment_state a ON a.page_id=?
    JOIN owner_page_module_assignments ma ON ma.page_id=a.page_id AND ma.module_id=?
    WHERE m.id=? AND m.business_id=?`)
    .bind(person.pageId, moduleId, person.membershipId, person.businessId)
    .first<{ grant_revision: number; service_revision: number; assignment_revision: number; module_revision: number; page_grant_revision: number | null }>();
  if (!fences) return false;
  const result = await authorizeOwnerPage(db, { actor: person.actor, businessId: person.businessId, pageId: person.pageId, capability,
    expectedGrantRevision: fences.grant_revision, expectedServiceRevision: fences.service_revision,
    expectedAssignmentRevision: fences.assignment_revision, expectedModuleRevision: fences.module_revision,
    ...(person.membershipKind === "staff" ? { expectedPageGrantRevision: fences.page_grant_revision ?? -1 } : {}) });
  return result.allowed;
}

/** What the owner app shows: whether the bot is linked, to whom and for which page. `chatId` is for the server alone. */
export async function botLinkStatus(db: D1Database, businessId: string): Promise<{ email: string; membershipId: string; membershipKind: string; pageId: string; linkedAt: string; chatId: string } | null> {
  return db.prepare(`SELECT i.verified_email AS email, l.membership_id AS membershipId, m.membership_kind AS membershipKind,
      l.page_id AS pageId, l.linked_at AS linkedAt, l.telegram_chat_id AS chatId
    FROM telegram_bot_links l JOIN owner_memberships m ON m.id=l.membership_id JOIN owner_identities i ON i.id=l.identity_id
    WHERE l.business_id=?`).bind(businessId).first();
}

/** The cron's housekeeping: update ids older than two days, codes that expired a day ago, conversations idle an hour. */
export async function pruneTelegramState(db: D1Database, now: Date): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM telegram_updates WHERE received_at<?").bind(new Date(now.getTime() - 2 * 86_400_000).toISOString()),
    db.prepare("DELETE FROM telegram_link_codes WHERE expires_at<?").bind(new Date(now.getTime() - 86_400_000).toISOString()),
    db.prepare("DELETE FROM telegram_bot_sessions WHERE updated_at<?").bind(new Date(now.getTime() - 60 * 60_000).toISOString()),
  ]);
}
