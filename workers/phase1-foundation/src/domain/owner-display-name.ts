// Owns the owner's display name (the welcome step of the onboarding wizard): the rules for what may be typed and reading and writing
// owner_identities.display_name. A short label the owner types about themselves, so it is checked by validators only (no model).
// Excludes the routes (routes/owner-onboarding-wizard.ts) and the wizard's progress (onboarding-progress.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

export const DISPLAY_NAME_MAX = 60;
/** Letters and combining marks of any script, single spaces and the punctuation names use (. ' ’ - and the Arabic comma); no digits, markup or symbols. */
const PLAIN_NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’\-،]*$/u;

/** The trimmed name with inner whitespace collapsed to one space; 400 `invalid_display_name` when empty, over 60 characters or not plain letters. */
export function validateDisplayName(raw: string): string {
  const name = raw.normalize("NFC").replace(/\s+/gu, " ").trim();
  if (!name || [...name].length > DISPLAY_NAME_MAX || !PLAIN_NAME.test(name)) throw new DomainError("invalid_display_name", 400);
  return name;
}

export async function getOwnerDisplayName(db: D1Database, identityId: string): Promise<string | null> {
  const row = await db.prepare("SELECT display_name AS displayName FROM owner_identities WHERE id=? AND active=1").bind(identityId).first<{ displayName: string | null }>();
  return row?.displayName ?? null;
}

export async function setOwnerDisplayName(db: D1Database, identityId: string, raw: string): Promise<string> {
  const name = validateDisplayName(raw);
  const result = await db.prepare("UPDATE owner_identities SET display_name=?,updated_at=? WHERE id=? AND active=1").bind(name, new Date().toISOString(), identityId).run();
  if (result.meta.changes !== 1) throw new DomainError("owner_not_found", 404);
  return name;
}
