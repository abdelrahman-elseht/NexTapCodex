// Owns the bot's top-level handling of one event: linking (/start <code>), unlinking (/revoke), refusing strangers, and
// handing a linked person's message to the command layers, and the one short apology when that handling crashed. Excludes HTTP (webhook.ts) and Telegram calls (telegram-api.ts).
import type { D1Database } from "@cloudflare/workers-types";
import type { BotEvent } from "./updates";
import type { TelegramClient } from "./telegram-api";
import { closeLink, consumeLinkCode, findBotPerson, type BotPerson } from "./links";
import { reportPromise, tellUnlinked } from "./linked-account";
import { botText } from "./texts";
import { planHasProFeature } from "../domain/entitlements";

export interface BotDeps {
  db: D1Database;
  telegram: TelegramClient;
  now: () => Date;
  /** The command layers for a linked person; phase 1 answers that commands are not ready yet. */
  handleCommand?: (person: BotPerson, event: BotEvent) => Promise<void>;
}

/** The code after /start ("" without one); null for any other message. */
export function startCode(event: BotEvent): string | null {
  const start = event.kind === "text" ? /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/.exec(event.text.trim()) : null;
  return start ? start[1] ?? "" : null;
}

/** A café's name inside a sentence: one line of at most 80 characters, with no marks that turn the text around it. */
const nameInLine = (name: string) => [...name.replace(/[\s\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, " ").trim()].slice(0, 80).join("");

export async function handleBotEvent(deps: BotDeps, event: BotEvent): Promise<void> {
  if (event.kind === "button") await deps.telegram.answerCallback(event.callbackId).catch(() => undefined);
  const code = startCode(event);
  if (code !== null) return linkAccount(deps, event, code);

  const found = await findBotPerson(deps.db, event.userId);
  // A stranger gets nothing back but the /start answer above, so the bot reveals nothing about itself.
  if (found.status === "none") return;
  if (found.status === "closed") {
    await closeLink(deps.db, { businessId: found.businessId, actorId: `telegram:${event.userId}`, reason: "membership_inactive", telegramUserId: event.userId, now: deps.now() });
    await deps.telegram.sendMessage(event.chatId, botText.accessEnded);
    return;
  }
  const person = found.person;
  if (event.kind === "text" && /^\/revoke(?:@\w+)?\s*$/.test(event.text.trim())) {
    await closeLink(deps.db, { businessId: person.businessId, actorId: person.actor.identityId, reason: "person_revoked", telegramUserId: event.userId, now: deps.now() });
    await deps.telegram.sendMessage(event.chatId, botText.revoked);
    return;
  }
  // The bot is Tier 3 with Pro. A linked café without it keeps its link (/revoke above and the app's Disconnect still work).
  const plan = await deps.db.prepare("SELECT plan_tier,plan_pro FROM businesses WHERE id=?").bind(person.businessId).first<{ plan_tier: string | null; plan_pro: number }>();
  if (!planHasProFeature(plan?.plan_tier, plan?.plan_pro ?? 0, "telegramBot")) return void await deps.telegram.sendMessage(event.chatId, botText.botNotInPlan);
  if (deps.handleCommand) return deps.handleCommand(person, event);
  await deps.telegram.sendMessage(event.chatId, botText.notReady);
}

async function linkAccount(deps: BotDeps, event: BotEvent, code: string): Promise<void> {
  if (!code) {
    await deps.telegram.sendMessage(event.chatId, botText.startWithoutCode);
    return;
  }
  const result = await consumeLinkCode(deps.db, { code, telegramUserId: event.userId, chatId: event.chatId, now: deps.now() });
  if (!result.ok) {
    await deps.telegram.sendMessage(event.chatId, result.reason === "linked_elsewhere" ? botText.linkedElsewhere : botText.invalidCode);
    return;
  }
  if (result.lostChatId) await tellUnlinked(deps.telegram, result.lostChatId);
  const linked = botText.linked(nameInLine(result.cafe)), report = await reportPromise(deps.db, event.userId);
  await deps.telegram.sendMessage(event.chatId, report ? `${linked}\n${report}` : linked);
}

/**
 * A handler crashed after the update was marked seen: tell the linked person once, in one fixed line, so they are not left
 * waiting. A stranger or a closed link gets nothing (the bot reveals nothing about itself), the error is never shown, and
 * anything failing here is only logged.
 */
export async function replyAfterFailure(deps: BotDeps, event: BotEvent): Promise<void> {
  try {
    const found = await findBotPerson(deps.db, event.userId);
    if (found.status !== "active" || !found.person.chatId) return;
    await deps.telegram.sendMessage(found.person.chatId, botText.somethingWrong);
  } catch (error) {
    console.error(JSON.stringify({ event: "telegram.failure_reply_failed", errorName: error instanceof Error ? error.name : "unknown" }));
  }
}
