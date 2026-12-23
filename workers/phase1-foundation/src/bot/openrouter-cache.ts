// Owns the answer cache of the onboarding AI calls (cost plan 2026-12-21): a call whose exact request (model, prompt, settings and photo bytes) was answered
// in the last 7 days gets that answer back from KV (LOOKUP_CACHE) with no model call. Run 3 sent the same 10 menu pages 4 times (each new photo, revisit or reload
// read every photo again) and the same prep-time and add-on questions many times; a repeat now costs nothing and answers at once. A retry that asks for a
// different answer (an unreadable or rejected first answer) passes `fresh`, skips the read and stores its own answer over the old one. Only an answer the caller
// could read is stored. Not cached: the bot's chat (each message differs anyway) and the brand copy (`copy.write`, worded anew by design), or with AI_CACHE="off"
// (evals, which measure the model's own variation). The key is a SHA-256 of the whole request, so it holds no text of the request and an answer
// is only ever returned for the very same input. Excludes the HTTP call and its retry (openrouter-call.ts).
import type { KVNamespace } from "@cloudflare/workers-types";

export const ANSWER_CACHE_TTL_S = 7 * 24 * 60 * 60;
const NOT_CACHED = /^(bot\.|copy\.write$)/;

export type AnswerCacheEnv = { LOOKUP_CACHE?: KVNamespace; AI_CACHE?: string };

/** The KV namespace when this purpose's answers are cached here; null otherwise. */
export function answerCache(env: AnswerCacheEnv, purpose: string | undefined): KVNamespace | null {
  if (!purpose || NOT_CACHED.test(purpose) || env.AI_CACHE === "off" || !env.LOOKUP_CACHE) return null;
  return env.LOOKUP_CACHE;
}

/** `ai:v1:<purpose>:<sha256 of the model and the request>`. */
export async function answerKey(purpose: string, model: string, request: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([model, request])));
  return `ai:v1:${purpose}:${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/** The stored answer, or null (none, or KV failed: the call then goes to the model as before). */
export async function readAnswer<T>(kv: KVNamespace, key: string): Promise<T | null> {
  try { return await kv.get<T>(key, "json"); } catch { return null; }
}

/** Stores an answer the caller could read; a KV failure only loses the saving. */
export async function keepAnswer(kv: KVNamespace, key: string, answer: unknown): Promise<void> {
  try { await kv.put(key, JSON.stringify(answer), { expirationTtl: ANSWER_CACHE_TTL_S }); } catch { /* the answer is still used */ }
}

/** The same environment with the answer cache off: the staff AI check measures the models themselves, each call and its cost. */
export const uncached = <T extends AnswerCacheEnv>(env: T): T => ({ ...env, AI_CACHE: "off" });
