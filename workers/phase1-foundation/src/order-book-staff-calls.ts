// Owns the staff's order taps that arrive over their live connection (order-book-unrung.ts) in place of a request each: Confirm,
// Ignore, Ready, the check as a card opens, a cancel and the order's stamps. A message on an open connection costs a twentieth of an
// object request and no Worker request, and needs no new trip to set up. Nothing here decides access or what a tap does: each call
// runs through the app itself (index.ts), as routes/owner-batch.ts does, so sign-in, cashier mode, revision fences, tier and answer
// are those of the same request sent alone, checked again on every tap. Only this page's own order routes, for the connection's role.
// The connection keeps the SHA-256 of its sign-in cookies, as D1 does, never the cookies; LIVE_SIGN_IN carries them to the two
// places that read those cookies (security/owner-sign-in.ts, routes/owner-counter.ts) and only this file sets it.
// The app's side is apps/owner/unrung/line.ts, which sends the request itself whenever this does not answer.
import type { Env } from "./env";
import type { StaffRole } from "./order-book-unrung";

/** What the connection was opened with; without a session there are no calls. */
export type StaffSignIn = { session: string; counter: string | null; origin: string };
export type AppFetch = (request: Request, env: Env, context: ExecutionContext) => Response | Promise<Response>;

const MAX_CALL = 16 * 1024;
const PATH = /^\/owner\/businesses\/[^/?#]{1,200}\/pages\/([^/?#]{1,200})\/(counter|pager|loyalty)\/orders\/[0-9a-f-]{36}(?:\/(?:cancel|stamp|undo-stamp|stamp-group))?$/;
const CALL_HEADER = /^(x-owner-[a-z-]+-revision|x-nextap-cashier)$/;
const ANSWER_HEADER = /^(x-owner-[a-z-]+-revision|x-request-id)$/;
const DIGEST = /^[0-9a-f]{64}$/;

type Call = { n: number; path: string; headers: Record<string, string>; body: string };

export const isCall = (message: unknown): message is string => typeof message === "string" && message.startsWith("call ");

function readCall(message: string, pageId: string, role: StaffRole): Call | null {
  if (message.length > MAX_CALL) return null;
  let raw: Partial<Call> | null;
  try { raw = JSON.parse(message.slice(5)) as Partial<Call> | null; } catch { return null; }
  if (!raw || !Number.isSafeInteger(raw.n) || typeof raw.path !== "string" || typeof raw.body !== "string") return null;
  const path = PATH.exec(raw.path);
  if (!path || (path[2] === "counter") !== (role === "cashier")) return null;
  try { if (decodeURIComponent(path[1]!) !== pageId) return null; } catch { return null; }
  const headers = Object.entries(raw.headers ?? {}).filter(([name, value]) => CALL_HEADER.test(name) && typeof value === "string" && value.length <= 200);
  return { n: raw.n!, path: raw.path, headers: Object.fromEntries(headers), body: raw.body };
}

/** Answers one call: "got" at once, so the app knows the connection is alive, then the route's own answer. False: not a call. */
export async function answerCall(socket: WebSocket, message: string, at: { pageId: string; role: StaffRole; signIn: StaffSignIn }, run: (request: Request) => Promise<Response>): Promise<boolean> {
  const call = readCall(message, at.pageId, at.role);
  if (!call) return false;
  const say = (value: unknown) => { try { socket.send(JSON.stringify(value)); } catch { /* it just closed: the app sends the request itself */ } };
  say({ type: "got", n: call.n });
  const response = await run(new Request(at.signIn.origin + call.path, { method: "POST", body: call.body,
    headers: { ...call.headers, "content-type": "application/json", origin: at.signIn.origin, "sec-fetch-site": "same-origin" } }));
  const headers: Record<string, string> = {};
  response.headers.forEach((value, name) => { if (ANSWER_HEADER.test(name)) headers[name] = value; });
  say({ type: "answer", n: call.n, status: response.status, headers, body: await response.text() });
  return true;
}

/** The environment a call runs in: the object's own, signed in as its connection, with this page's order book in reach without a request. */
export function callEnv(env: Env, signIn: StaffSignIn, pageId: string, book: unknown): Env {
  const others = env.ORDER_BOOK;
  const near = { idFromName: (name: string) => name, get: (name: string) => name === pageId ? book : others!.get(others!.idFromName(name)) };
  return { ...env, LIVE_SIGN_IN: { session: signIn.session, counter: signIn.counter }, ORDER_BOOK: near as unknown as NonNullable<Env["ORDER_BOOK"]> };
}

/** The sign-in a connection's request names (routes/order-live-staff.ts), or null. */
export function signInOf(headers: Headers): StaffSignIn | null {
  const session = headers.get("x-live-session") ?? "", counter = headers.get("x-live-counter") ?? "", origin = headers.get("x-live-origin") ?? "";
  return DIGEST.test(session) && /^https?:\/\/[^/]+$/.test(origin) ? { session, counter: DIGEST.test(counter) ? counter : null, origin } : null;
}
