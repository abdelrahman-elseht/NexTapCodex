// Owns the bot's short conversation state per business: the request being built, the buttons on screen (by index, so
// callback data stays short and an old button is refused), voice misses in a row and requests waiting their turn.
import type { D1Database } from "@cloudflare/workers-types";
import type { Intent } from "./questions";
import type { NewItemDraft } from "./models";

export const SESSION_IDLE_MS = 60 * 60_000;

/** A request being built from one message, filled step by step (by patterns, the model, buttons or a typed answer). */
export interface RequestDraft {
  intent: Intent;
  itemId?: string | undefined;
  /** "whole" or opt:<group>:<value> for a price change. */
  target?: string | undefined;
  priceMinor?: number | undefined;
  newItem?: NewItemDraft | undefined;
  /** The text the request came from (typed messages only), kept until the request ends, for the steps that read it. */
  text?: string | undefined;
  /** Set once the owner chose what happens with other unpublished app edits. */
  publishAll?: boolean | undefined;
  /** The owner confirmed a price change of more than half. */
  bigChangeConfirmed?: boolean | undefined;
}

export type Awaiting = "item_name" | "price_number" | "new_item_name" | "confirm" | "choice";

export interface SessionState {
  draft?: RequestDraft | undefined;
  awaiting?: Awaiting | undefined;
  /** What each on-screen button means, by index; nonce ties the buttons to this state. */
  nonce?: string | undefined;
  choices?: string[] | undefined;
  voiceMisses?: number | undefined;
  queue?: string[] | undefined;
}

export async function loadSession(db: D1Database, businessId: string, now: Date): Promise<SessionState> {
  const row = await db.prepare("SELECT state_json, updated_at FROM telegram_bot_sessions WHERE business_id=?").bind(businessId)
    .first<{ state_json: string; updated_at: string }>();
  if (!row || now.getTime() - Date.parse(row.updated_at) > SESSION_IDLE_MS) return {};
  try { return JSON.parse(row.state_json) as SessionState; } catch { return {}; }
}

export async function saveSession(db: D1Database, businessId: string, state: SessionState, now: Date): Promise<void> {
  let json = JSON.stringify(state);
  if (new TextEncoder().encode(json).byteLength > 8192) json = JSON.stringify({ ...state, queue: [], draft: state.draft ? { ...state.draft, text: undefined } : undefined });
  await db.prepare(`INSERT INTO telegram_bot_sessions (business_id,state_json,updated_at) VALUES (?,?,?)
    ON CONFLICT(business_id) DO UPDATE SET state_json=excluded.state_json, updated_at=excluded.updated_at`)
    .bind(businessId, json, now.toISOString()).run();
}

export function newNonce(): string {
  return crypto.randomUUID().replaceAll("-", "").slice(0, 6);
}

/** p:<nonce>:<index> for a button; null when it does not belong to the current buttons. */
export function buttonChoice(state: SessionState, data: string): string | null {
  const match = /^p:([a-f0-9]{6}):(\d{1,2})$/.exec(data);
  if (!match || match[1] !== state.nonce) return null;
  return state.choices?.[Number(match[2])] ?? null;
}
