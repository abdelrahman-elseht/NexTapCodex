// Owns `POST /owner/batch`: several quick owner requests carried in one Worker request (the owner app's transport joins the
// reads and saves that leave in the same moment, apps/owner/api-batch.ts). Each part runs through the app itself, with the
// outer request's sign-in headers and its own fence headers, so every route keeps its own authorization, validation and
// answer; nothing here decides access. Reads in a row run together (GETs and the onboarding AI suggestions, which save nothing),
// writes one at a time in the order sent. Only owner paths; GET, PUT, and POST only to those AI suggestions; never a preview, an
// upload or the batch itself; at most OWNER_BATCH_MAX_PARTS parts.
// Excludes the routes the parts reach.
import { z } from "zod";

/** Most parts in one batch: the wizard's opening read is about nine. */
export const OWNER_BATCH_MAX_PARTS = 16;
/** Largest batch body: a full catalog save plus the page draft fit well under it. */
export const OWNER_BATCH_MAX_BYTES = 2_000_000;

/** Request headers a part may set itself (the fences and the idempotency key); everything else comes from the outer request. */
const PART_HEADER = /^(x-owner-[a-z-]+-revision|x-expected-grant-revision|idempotency-key)$/;
/** Answer headers handed back to the app: its fences and the request id. */
const ANSWER_HEADER = /^(x-owner-[a-z-]+-revision|x-request-id)$/;
/** Paths a part may not reach: the batch itself, previews (HTML for a frame), photo uploads, and anything outside the owner app. */
const REFUSED_PATH = /^\/owner\/batch\b|\/preview(\/|\?|$)|\/media(\/|\?|$)/;
/** The onboarding AI routes that read and suggest and save nothing (routes/owner-onboarding.ts): a POST may only go to these, and they run beside the reads. */
export const READ_ONLY_POST = /^\/owner\/businesses\/[^/]+\/pages\/[^/]+\/onboarding\/(profile|brand|menu\/suggest|menu\/prep-times)$/;

const partSchema = z.object({
  method: z.enum(["GET", "PUT", "POST"]),
  path: z.string().min(7).max(600).regex(/^\/owner\/[A-Za-z0-9_\-./%?=&]*$/).refine((path) => !path.includes("..") && !path.includes("//") && !REFUSED_PATH.test(path), "refused_path"),
  headers: z.record(z.string().max(60), z.string().max(200)).optional(),
  body: z.unknown().optional(),
}).strict().refine((part) => part.method !== "POST" || READ_ONLY_POST.test(part.path), "refused_post");

/** Whether a part may run beside its neighbours: a read, or an AI suggestion that saves nothing. */
const runsTogether = (part: { method: string }) => part.method === "GET" || part.method === "POST";
export const ownerBatchSchema = z.object({ parts: z.array(partSchema).min(1).max(OWNER_BATCH_MAX_PARTS) }).strict();
export type OwnerBatchPart = z.infer<typeof partSchema>;
export type OwnerBatchAnswer = { status: number; headers: Record<string, string>; body: unknown };

/** The request one part makes: the outer request's headers (sign-in, origin, fetch metadata) with the part's own fences, its method, path and JSON body. */
export function partRequest(outer: Request, part: OwnerBatchPart): Request {
  const headers = new Headers(outer.headers);
  headers.delete("content-length");
  for (const name of [...headers.keys()]) if (PART_HEADER.test(name)) headers.delete(name);
  for (const [name, value] of Object.entries(part.headers ?? {})) if (PART_HEADER.test(name.toLowerCase())) headers.set(name, value);
  if (part.method === "GET") headers.delete("content-type"); else headers.set("content-type", "application/json");
  return new Request(new URL(part.path, outer.url), { method: part.method, headers, ...(part.method !== "GET" ? { body: JSON.stringify(part.body ?? null) } : {}) });
}

async function answerOf(response: Response): Promise<OwnerBatchAnswer> {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => { if (ANSWER_HEADER.test(name)) headers[name] = value; });
  const text = response.status === 204 ? "" : await response.text();
  let body: unknown = null;
  if (text) { try { body = JSON.parse(text); } catch { body = null; } }
  return { status: response.status, headers, body };
}

/** Runs the parts through `send` (the app itself): reads and AI suggestions next to each other together, each write alone and in order. */
export async function runOwnerBatch(outer: Request, parts: OwnerBatchPart[], send: (request: Request) => Promise<Response>): Promise<OwnerBatchAnswer[]> {
  const answers: OwnerBatchAnswer[] = new Array(parts.length);
  let index = 0;
  while (index < parts.length) {
    if (runsTogether(parts[index]!)) {
      const start = index;
      while (index < parts.length && runsTogether(parts[index]!)) index += 1;
      const reads = await Promise.all(parts.slice(start, index).map(async (part) => answerOf(await send(partRequest(outer, part)))));
      reads.forEach((answer, offset) => { answers[start + offset] = answer; });
    } else {
      answers[index] = await answerOf(await send(partRequest(outer, parts[index]!)));
      index += 1;
    }
  }
  return answers;
}
