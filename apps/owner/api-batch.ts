// Owns joining the owner app's quick requests that leave in the same moment into one `POST /owner/batch` (the Worker's
// routes/owner-batch.ts), so the setup wizard's opening reads and a step change's saves cost one Worker request each.
// It sits under the owner transport (api.ts) as its fetch: every caller still gets its own Response (status, fences, body),
// so fences, errors and retries behave as before. Requests join while new ones keep arriving within a few microtasks. GET and PUT JSON requests to owner paths join; previews, uploads,
// discovery and every POST but the onboarding AI suggestions that save nothing (the menu read, photo matching, publishing) go alone. The AI suggestions take long, so they join only each other, never the quick reads and saves. Page-leave saves (keepalive) join too: the batch then leaves as
// keepalive when it fits the browser's 64 KB, and otherwise each goes alone as asked. A batch over the Worker's own size limit
// also goes one by one: the profile and brand reads each carry the screenshots, so a few of them pass it. A Worker without the
// batch route (404) gets the requests one by one. Excludes what is sent (the callers) and the fences (api.ts).

type Waiting = { input: RequestInfo | URL; init: RequestInit; url: URL; method: "GET" | "PUT" | "POST"; headers: Headers; body: unknown; resolve: (response: Response) => void; reject: (error: unknown) => void };

/** A keepalive request may carry at most 64 KB (autosave.ts KEEPALIVE_LIMIT_BYTES). */
const KEEPALIVE_BYTES = 60_000;
/** Most parts the Worker takes in one batch (OWNER_BATCH_MAX_PARTS). */
const MAX_PARTS = 16;
/** Largest batch body the Worker takes (OWNER_BATCH_MAX_BYTES). */
const MAX_BYTES = 2_000_000;
/** Requests the batch never carries: discovery (its fences must arrive before the rest leave), previews and photo uploads. */
const ALONE_PATH = /^\/owner\/(discovery|batch)\b|\/preview(\/|\?|$)|\/media(\/|\?|$)/;
/** The onboarding AI suggestions, which save nothing (the Worker's READ_ONLY_POST): the only POSTs that join, and the Worker runs them side by side. */
const READ_ONLY_POST = /^\/owner\/businesses\/[^/]+\/pages\/[^/]+\/onboarding\/(profile|brand|menu\/suggest|menu\/prep-times)$/;
/** Headers a part sends itself (its fences and idempotency key); sign-in travels on the batch request. */
const PART_HEADER = /^(x-owner-[a-z-]+-revision|x-expected-grant-revision|idempotency-key)$/;

let waiting: Waiting[] = [];
let scheduled = false;
let batchMissing = false;
/** Requests sent and parts carried since the page loaded; the test session reads them (window.__nextapRequests in dev builds). */
export const requestTally = { requests: 0, batched: 0 };

function urlOf(input: RequestInfo | URL): URL {
  return new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, globalThis.location?.origin ?? "http://owner.local");
}

/** Whether this request may join a batch. */
export function joinable(input: RequestInfo | URL, init: RequestInit = {}): boolean {
  if (batchMissing || typeof input !== "string" && !(input instanceof URL)) return false;
  const method = (init.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "PUT" && method !== "POST") return false;
  if (init.body !== undefined && init.body !== null && typeof init.body !== "string") return false;
  const { pathname } = urlOf(input);
  if (method === "POST") return READ_ONLY_POST.test(pathname);
  return pathname.startsWith("/owner/") && !ALONE_PATH.test(pathname);
}

function answerResponse(answer: { status: number; headers: Record<string, string>; body: unknown }): Response {
  const empty = answer.status === 204 || answer.status === 205 || answer.status === 304;
  return new Response(empty ? null : JSON.stringify(answer.body), { status: answer.status, headers: { ...answer.headers, "content-type": "application/json" } });
}

async function send(group: Waiting[], fetcher: typeof fetch): Promise<void> {
  if (group.length === 1) {
    // alone, it goes exactly as it was asked
    const [one] = group;
    requestTally.requests += 1;
    Promise.resolve().then(() => fetcher(one!.input, one!.init)).then(one!.resolve, one!.reject);
    return;
  }
  requestTally.requests += 1;
  requestTally.batched += group.length;
  const parts = group.map((item) => {
    const headers: Record<string, string> = {};
    item.headers.forEach((value, name) => { if (PART_HEADER.test(name)) headers[name] = value; });
    return { method: item.method, path: item.url.pathname + item.url.search, headers, ...(item.method !== "GET" ? { body: item.body } : {}) };
  });
  const body = JSON.stringify({ parts });
  const keepalive = group.some((item) => item.init.keepalive === true);
  const size = new TextEncoder().encode(body).length;
  if (size > MAX_BYTES || (keepalive && size >= KEEPALIVE_BYTES)) {
    // over the Worker's limit, or a page-leave batch over the browser's keepalive limit: each goes alone, as asked (the large ones then leave without keepalive, as before)
    for (const item of group) { requestTally.requests += 1; Promise.resolve().then(() => fetcher(item.input, item.init)).then(item.resolve, item.reject); }
    return;
  }
  try {
    const response = await fetcher("/owner/batch", { method: "POST", headers: { "content-type": "application/json" }, body, credentials: "same-origin", ...(keepalive ? { keepalive: true } : {}) });
    if (response.status === 404) {
      // a Worker from before the batch route: from now on every request goes alone
      batchMissing = true;
      for (const item of group) { requestTally.requests += 1; Promise.resolve().then(() => fetcher(item.input, item.init)).then(item.resolve, item.reject); }
      return;
    }
    if (!response.ok) {
      // the batch itself was refused (sign-in, another site, too large): every part gets that answer, as if sent alone
      const text = await response.text();
      for (const item of group) item.resolve(new Response(text || null, { status: response.status, headers: response.headers }));
      return;
    }
    const { parts: answers } = await response.json() as { parts: Array<{ status: number; headers: Record<string, string>; body: unknown }> };
    group.forEach((item, index) => { const answer = answers[index]; if (answer) item.resolve(answerResponse(answer)); else item.reject(new TypeError("missing batch answer")); });
  } catch (error) {
    for (const item of group) item.reject(error);
  }
}

/** A fetch that joins the joinable requests made in the same moment (the same task) into one batch. */
export function batchingFetch(fetcher: typeof fetch = (...args) => fetch(...args)): typeof fetch {
  return (input, init = {}) => {
    if (!joinable(input, init)) { requestTally.requests += 1; return fetcher(input, init); }
    return new Promise<Response>((resolve, reject) => {
      const method = (init.method ?? "GET").toUpperCase() as "GET" | "PUT" | "POST";
      let body: unknown;
      try { body = typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch { requestTally.requests += 1; fetcher(input, init).then(resolve, reject); return; }
      waiting.push({ input, init, url: urlOf(input), method, headers: new Headers(init.headers), body, resolve, reject });
      if (scheduled) return;
      scheduled = true;
      // Wait until no request has joined for one microtask (requests waiting on the same answer resume a few microtasks apart),
      // a few rounds at most. Microtasks, not a timer: nothing waits on the clock, and fake timers in tests do not stop it.
      let seen = waiting.length;
      let rounds = 0;
      const settle = () => {
        if (waiting.length !== seen && rounds < 20) { seen = waiting.length; rounds += 1; queueMicrotask(settle); return; }
        scheduled = false;
        const all = waiting;
        waiting = [];
        // the slow AI suggestions in their own batch, so a quick read or save never waits for a model
        for (const group of [all.filter((item) => item.method !== "POST"), all.filter((item) => item.method === "POST")]) {
          for (let start = 0; start < group.length; start += MAX_PARTS) void send(group.slice(start, start + MAX_PARTS), fetcher);
        }
      };
      queueMicrotask(() => queueMicrotask(settle));
    });
  };
}

/** Test hook: forget a missing batch route and anything waiting. */
export function resetBatching(): void { waiting = []; scheduled = false; batchMissing = false; requestTally.requests = 0; requestTally.batched = 0; }
