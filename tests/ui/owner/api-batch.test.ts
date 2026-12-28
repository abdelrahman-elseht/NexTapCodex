import { afterEach, describe, expect, it, vi } from "vitest";
import { batchingFetch, joinable, requestTally, resetBatching } from "@/apps/owner/api-batch";
import { OWNER_BATCH_MAX_BYTES } from "@/workers/phase1-foundation/src/routes/owner-batch";
// The owner transport's batching: quick GET/PUT owner requests made in the same moment leave as one POST /owner/batch and each caller
// still gets its own answer; previews, uploads, discovery, POSTs and page-leave saves go alone; a Worker without the route gets them one by one.

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const page = "/owner/businesses/b/pages/p";

afterEach(() => resetBatching());

describe("owner request batching", () => {
  it("joins only quick owner reads and saves", () => {
    expect(joinable(`${page}/draft`)).toBe(true);
    expect(joinable(`${page}/sections/profile-view`, { method: "PUT", body: "{}" })).toBe(true);
    expect(joinable(`${page}/onboarding/menu`, { method: "POST", body: "{}" })).toBe(false); // the menu read goes alone
    expect(joinable(`${page}/onboarding/photos`, { method: "POST", body: "{}" })).toBe(false);
    expect(joinable(`${page}/publish`, { method: "POST", body: "{}" })).toBe(false);
    expect(joinable(`${page}/onboarding/brand`, { method: "POST", body: "{}" })).toBe(true); // AI suggestions that save nothing
    expect(joinable(`${page}/onboarding/menu/prep-times`, { method: "POST", body: "{}" })).toBe(true);
    expect(joinable(`${page}/preview?view=customer`)).toBe(false);
    expect(joinable(`${page}/preview/media/a.avif`)).toBe(false);
    expect(joinable(`${page}/media`, { method: "PUT", body: "{}" })).toBe(false);
    expect(joinable("/owner/discovery")).toBe(false);
    expect(joinable(`${page}/onboarding/progress`, { method: "PUT", body: "{}", keepalive: true })).toBe(true); // page-leave saves join, sent as one keepalive batch
    expect(joinable("/admin/businesses")).toBe(false);
  });

  it("sends requests made together as one batch, each answered with its own status, fences and body", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const { parts } = JSON.parse(String(init?.body)) as { parts: Array<{ method: string; path: string; headers: Record<string, string>; body?: unknown }> };
      expect(parts.map((part) => [part.method, part.path])).toEqual([["GET", `${page}/draft`], ["PUT", `${page}/onboarding/progress`]]);
      expect(parts[0]!.headers["x-owner-grant-revision"]).toBe("3");
      expect(parts[1]!.body).toEqual({ merge: true, step: "quick" });
      return json({ parts: [{ status: 200, headers: { "x-owner-grant-revision": "4" }, body: { draftRevision: 2 } }, { status: 409, headers: {}, body: { error: "revision_conflict" } }] });
    });
    const send = batchingFetch(fetcher as unknown as typeof fetch);
    const [draft, progress] = await Promise.all([
      send(new URL(`http://owner.local${page}/draft`), { headers: { "x-owner-grant-revision": "3", "x-local-test-owner": "dropped-from-part" } }),
      send(new URL(`http://owner.local${page}/onboarding/progress`), { method: "PUT", body: JSON.stringify({ merge: true, step: "quick" }) }),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0]![0])).toBe("/owner/batch");
    expect(draft.status).toBe(200);
    expect(draft.headers.get("x-owner-grant-revision")).toBe("4");
    expect(await draft.json()).toEqual({ draftRevision: 2 });
    expect(progress.status).toBe(409);
    expect(await progress.json()).toEqual({ error: "revision_conflict" });
    expect(requestTally).toEqual({ requests: 1, batched: 2 });
  });

  it("puts the AI suggestions made together in their own batch, so quick reads and saves never wait for a model", async () => {
    const bodies: Array<Array<{ method: string; path: string }>> = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const { parts } = JSON.parse(String(init?.body)) as { parts: Array<{ method: string; path: string }> };
      bodies.push(parts.map(({ method, path }) => ({ method, path })));
      return json({ parts: parts.map(() => ({ status: 200, headers: {}, body: {} })) });
    });
    const send = batchingFetch(fetcher as unknown as typeof fetch);
    await Promise.all([
      send(`${page}/onboarding/profile`, { method: "POST", body: "{}" }), send(`${page}/onboarding/brand`, { method: "POST", body: "{}" }),
      send(`${page}/onboarding/progress`, { method: "PUT", body: "{}" }), send(`${page}/draft`),
    ]);
    expect(bodies).toEqual([
      [{ method: "PUT", path: `${page}/onboarding/progress` }, { method: "GET", path: `${page}/draft` }],
      [{ method: "POST", path: `${page}/onboarding/profile` }, { method: "POST", path: `${page}/onboarding/brand` }],
    ]);
  });

  it("sends a lone request as it was asked, and never holds a POST that saves", async () => {
    const fetcher = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async () => json({ ok: true }));
    const send = batchingFetch(fetcher as unknown as typeof fetch);
    const lone = new URL(`http://owner.local${page}/draft`);
    await send(lone, { headers: { a: "1" } });
    await send(`${page}/onboarding/menu`, { method: "POST", body: "{}" }); // the menu read: never batched
    expect(fetcher.mock.calls[0]![0]).toBe(lone);
    expect(String(fetcher.mock.calls[1]![0])).toBe(`${page}/onboarding/menu`);
  });

  it("falls back to one request each when the Worker has no batch route", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => (String(input) === "/owner/batch" ? json({ error: "not_found" }, 404) : json({ path: String(input) })));
    const send = batchingFetch(fetcher as unknown as typeof fetch);
    const answers = await Promise.all([send(`${page}/draft`), send(`${page}/catalog`)]);
    expect(await Promise.all(answers.map((answer) => answer.json()))).toEqual([{ path: `${page}/draft` }, { path: `${page}/catalog` }]);
    expect(joinable(`${page}/draft`)).toBe(false); // remembered for the rest of the visit
  });

  it("sends page-leave saves as one keepalive batch when it fits, and each alone when it does not", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => (String(input) === "/owner/batch"
      ? json({ parts: (JSON.parse(String(init?.body)) as { parts: unknown[] }).parts.map(() => ({ status: 200, headers: {}, body: { revision: 3 } })) })
      : json({ revision: 3 })));
    const send = batchingFetch(fetcher as unknown as typeof fetch);
    await Promise.all([send(`${page}/onboarding/progress`, { method: "PUT", body: "{}", keepalive: true }), send(`${page}/sections/profile-view`, { method: "PUT", body: "{}", keepalive: true })]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect((fetcher.mock.calls[0]![1] as RequestInit).keepalive).toBe(true);
    fetcher.mockClear();
    const big = JSON.stringify({ text: "x".repeat(70_000) });
    await Promise.all([send(`${page}/onboarding/progress`, { method: "PUT", body: "{}", keepalive: true }), send(`${page}/sections/profile-view`, { method: "PUT", body: big, keepalive: true })]);
    expect(fetcher.mock.calls.map((call) => String(call[0]))).toEqual([`${page}/onboarding/progress`, `${page}/sections/profile-view`]);
  });

  it("sends the screenshot reads one by one when together they are over the Worker's batch limit", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) !== "/owner/batch") return json({ path: String(input) });
      const text = String(init?.body);
      if (text.length > OWNER_BATCH_MAX_BYTES) return json({ error: "batch_too_large" }, 413);
      return json({ parts: (JSON.parse(text) as { parts: Array<{ path: string }> }).parts.map((part) => ({ status: 200, headers: {}, body: { path: part.path } })) });
    });
    const send = batchingFetch(fetcher as unknown as typeof fetch);
    // both reads carry the same pictures, as the setup's profile and brand reads do
    const read = async (share: number) => {
      const body = JSON.stringify({ images: ["x".repeat(Math.round(OWNER_BATCH_MAX_BYTES * share))] });
      const answers = await Promise.all([send(`${page}/onboarding/profile`, { method: "POST", body }), send(`${page}/onboarding/brand`, { method: "POST", body })]);
      return Promise.all(answers.map(async (answer) => [answer.status, await answer.json()]));
    };
    const answered = [[200, { path: `${page}/onboarding/profile` }], [200, { path: `${page}/onboarding/brand` }]];
    expect(await read(0.49)).toEqual(answered);
    expect(fetcher.mock.calls.map((call) => String(call[0]))).toEqual(["/owner/batch"]);
    fetcher.mockClear();
    expect(await read(0.51)).toEqual(answered);
    expect(fetcher.mock.calls.map((call) => String(call[0]))).toEqual([`${page}/onboarding/profile`, `${page}/onboarding/brand`]);
  });

  it("gives every part the batch's own refusal (sign-in gone) so each caller handles it as before", async () => {
    const fetcher = vi.fn(async () => json({ error: "unauthorized" }, 401));
    const send = batchingFetch(fetcher as unknown as typeof fetch);
    const answers = await Promise.all([send(`${page}/draft`), send(`${page}/catalog`)]);
    expect(answers.map((answer) => answer.status)).toEqual([401, 401]);
  });
});
