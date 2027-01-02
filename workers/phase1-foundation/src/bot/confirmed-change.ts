// Owns what every change to the live page does once the owner said yes: its permissions checked again, the write, its
// refusal as one clear line, the audit row Undo reads, the live republish, and the result with its Undo button. The undo of
// such a change runs the same way. Excludes the question before it (chat.ts `ask`) and the write itself (the caller's
// domain function), and menu edits, which publish in batches (actions.ts).
import { DomainError } from "../domain/errors";
import { reply, type ActionContext } from "./chat";
import { botMay } from "./links";
import { botText } from "./texts";

/** The audit operation of every undo of a live change; its entity is the undone audit row. */
export const LIVE_CHANGE_UNDO = "telegram.live_change.undo";

/** What a change to the page itself needs; a change whose owner app route asks for something else names it. */
export const PAGE_CHANGE = ["page:edit", "page:publish"] as const;

interface Write<T> {
  capabilities?: readonly string[];
  write: () => Promise<T>;
  /** The line for a refusal, by DomainError code; any other 409 is "changed meanwhile". */
  refusals: Readonly<Record<string, string>>;
  done: string;
  /** Order stops: guests read them from the page's version file, so nothing is published. */
  stopsOnly?: true;
}
/** A planned schedule the write published, which the republish puts on the page. */
interface Shows { showSchedule?: string | undefined }
/** `auditId`: the write recorded its own audit row, and this is its id. */
export interface LiveChange extends Write<Shows & { entityId: string; recorded: Record<string, unknown>; auditId?: string }> { operation: string; entityType: string }

/** The write's result, or null after telling the owner why nothing was done. */
async function permitted<T>(ctx: ActionContext, change: Write<T>): Promise<T | null> {
  for (const capability of change.capabilities ?? PAGE_CHANGE) if (!await botMay(ctx.db, ctx.person, capability)) { await reply(ctx, botText.notAllowed); return null; }
  try { return await change.write(); } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    await reply(ctx, change.refusals[error.code] ?? (error.status === 409 ? botText.changedMeanwhile : botText.failed));
    return null;
  }
}

/** The audit row of a change the bot made; returns its id, which the Undo button carries. */
export async function recordChange(ctx: ActionContext, operation: string, entityType: string, entityId: string, metadata: Record<string, unknown>): Promise<string> {
  const id = crypto.randomUUID();
  await ctx.db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,?,?,?,?,'succeeded',?,?)`)
    .bind(id, ctx.person.actor.identityId, operation, ctx.person.businessId, entityType, entityId, JSON.stringify({ source: "bot", ...metadata }), ctx.now.toISOString()).run();
  return id;
}

/** A person who may make the change but not publish leaves the page to the next publish, as the owner app does. */
async function goLive(ctx: ActionContext, { capabilities = PAGE_CHANGE, done, stopsOnly }: Pick<Write<unknown>, "capabilities" | "done" | "stopsOnly">, { showSchedule }: Shows): Promise<string> {
  if (stopsOnly) { await ctx.publisher.syncStops(ctx.person); return done; }
  if (!capabilities.includes("page:publish") && !await botMay(ctx.db, ctx.person, "page:publish")) return `${done} ${botText.savedNotLive}`;
  const outcome = await ctx.publisher.republishLive(ctx.person, showSchedule);
  return outcome.status === "failed" ? `${done} ${botText.savedNotLive}` : done;
}

export async function runLiveChange(ctx: ActionContext, change: LiveChange): Promise<void> {
  const written = await permitted(ctx, change);
  if (!written) return;
  const auditId = written.auditId ?? await recordChange(ctx, change.operation, change.entityType, written.entityId, written.recorded);
  await ctx.telegram.sendMessage(ctx.person.chatId, await goLive(ctx, change, written), [[{ text: botText.buttons.undo, callbackData: `u:${auditId}` }]]);
}

export async function undoLiveChange(ctx: ActionContext, auditId: string, change: Write<Shows | void>): Promise<void> {
  const undone = await permitted(ctx, { ...change, write: async () => await change.write() ?? {} });
  if (!undone) return;
  await recordChange(ctx, LIVE_CHANGE_UNDO, "telegram_live_change", auditId, {});
  await reply(ctx, await goLive(ctx, change, undone));
}
