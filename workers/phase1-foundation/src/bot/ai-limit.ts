// Owns how many AI model calls one café's bot may make in a day (telegram_ai_usage) and the wrapper that takes a call from that budget
// before it is made. With none left the call throws ModelUnavailableError, as when the model is down, so every step goes on with buttons
// and patterns. Excludes the models (openrouter.ts), what is said then (chat.ts answerUnread) and the onboarding's AI calls, which are not counted here.
import type { D1Database } from "@cloudflare/workers-types";
import { dayIn } from "../domain/order-book";
import { ModelUnavailableError, type DecisionModel, type TextModel } from "./models";
import { usableZone } from "./notices";

/** Calls a day for one café. About 30 typed messages a day use 60 decision calls. */
export const DAILY_AI_CALLS = { decision: 300, text: 40 } as const;
type Kind = keyof typeof DAILY_AI_CALLS;

/** For one message: whether a decision call was refused for the limit, and whether the person was told. */
export interface AiLimit { reached: boolean; told: boolean }
export interface AiBudget { db: D1Database; businessId: string; timeZone: string | null; now: () => Date }

/** Adds one call and returns the day's counts with it. One statement, so calls at the same time each get their own number. The day only
 *  moves forward: a message that started before midnight does not bring the old day back. */
async function countCall({ db, businessId, timeZone, now }: AiBudget, kind: Kind): Promise<Record<Kind, number>> {
  const counts = await db.prepare(`INSERT INTO telegram_ai_usage (business_id,local_day,decision_calls,text_calls) VALUES (?,?,?,?)
    ON CONFLICT(business_id) DO UPDATE SET
      decision_calls=excluded.decision_calls + CASE WHEN local_day<excluded.local_day THEN 0 ELSE decision_calls END,
      text_calls=excluded.text_calls + CASE WHEN local_day<excluded.local_day THEN 0 ELSE text_calls END,
      local_day=MAX(local_day,excluded.local_day)
    RETURNING decision_calls AS decision, text_calls AS text`)
    .bind(businessId, dayIn(now().getTime(), usableZone(timeZone)), kind === "decision" ? 1 : 0, kind === "text" ? 1 : 0).first<Record<Kind, number>>();
  if (!counts) throw new Error("ai_count_missing");
  return counts;
}

/** Takes one call from the café's day before it is made; throws ModelUnavailableError with none left. */
export async function takeCall(budget: AiBudget, kind: Kind): Promise<void> {
  let counts: Record<Kind, number>;
  try { counts = await countCall(budget, kind); } catch (error) {
    // The bot must not stop because its counter did.
    console.error(JSON.stringify({ event: "telegram.ai_count_failed", businessId: budget.businessId, errorName: error instanceof Error ? error.name : "unknown" }));
    return;
  }
  const other: Kind = kind === "decision" ? "text" : "decision";
  // Only one call gets this number, so the line is written once a day, for whichever limit is reached first.
  if (counts[kind] === DAILY_AI_CALLS[kind] && counts[other] < DAILY_AI_CALLS[other]) console.warn(JSON.stringify({ event: "telegram.ai_limit_reached", businessId: budget.businessId }));
  if (counts[kind] > DAILY_AI_CALLS[kind]) throw new ModelUnavailableError(kind);
}

/** The models for one message of one café, each call taken from the café's day first. */
export function limitedModels(models: { decision: DecisionModel; text: TextModel }, budget: AiBudget): { decision: DecisionModel; text: TextModel; limit: AiLimit } {
  const limit: AiLimit = { reached: false, told: false };
  const take = async (kind: Kind): Promise<void> => {
    try { await takeCall(budget, kind); } catch (error) { if (kind === "decision") limit.reached = true; throw error; }
  };
  const { decision, text } = models;
  return { limit,
    decision: { classify: async (input) => { await take("decision"); return decision.classify(input); } },
    text: {
      extractNewItem: async (words) => { await take("text"); return text.extractNewItem(words); },
      splitCommands: async (words) => { await take("text"); return text.splitCommands(words); },
      translateName: async (name, to) => { await take("text"); return text.translateName(name, to); },
      writeAnnouncement: async (words, to, better) => { await take("text"); return text.writeAnnouncement(words, to, better); },
    } };
}
