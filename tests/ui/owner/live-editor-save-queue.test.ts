// Guards the live editor's save queue on a slow connection: Publish and a second edit wait for the save that is running,
// so the page never goes out without it and the owner's own two edits never clash with each other. Publish also stops
// while the last save failed.
// The owner UI suites run without a DOM: one server render hands out the hook's functions, which keep working afterwards,
// and `held` keeps what each of its states says now.
import { createElement } from "react";
import type * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { contentPrint } from "@/workers/phase1-foundation/src/domain/content-print";
import { useProfileDraft } from "@/apps/owner/screens/live-editor/use-profile-draft";

const held = vi.hoisted(() => [] as unknown[]);
vi.mock("react", async (original) => ({
  ...await original<typeof React>(),
  useState: (initial: unknown) => {
    const at = held.push(typeof initial === "function" ? (initial as () => unknown)() : initial) - 1;
    return [held[at], (next: unknown) => { held[at] = typeof next === "function" ? (next as (previous: unknown) => unknown)(held[at]) : next; }];
  },
}));

type Sent = { method: string; path: string; body: { expectedRevision?: number; expectedDraftRevision?: number; after?: string[] } | null };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const model = (businessName: string) => ({ businessName }) as ProfileModel;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("live editor save queue on a slow connection", () => {
  let sent: Sent[];
  /** Answers the oldest save still waiting: the server takes it, or `refusal` is its answer. */
  let waiting: Array<(refusal?: Response) => void>;
  let revision: number;

  const editor = () => {
    let hook!: ReturnType<typeof useProfileDraft>;
    renderToStaticMarkup(createElement(function Probe() {
      hook = useProfileDraft({ businessId: "b1", pageId: "p1", locale: "en" });
      return null;
    }));
    return hook;
  };
  const writes = () => sent.filter((request) => request.method !== "GET" && request.path !== "/owner/batch");

  beforeEach(() => {
    held.length = 0;
    sent = [];
    waiting = [];
    revision = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace(/^.*\/pages\/p1/, "").replace(/^https?:\/\/[^/]+/, "");
      const request = { method: init?.method ?? "GET", path, body: init?.body ? JSON.parse(String(init.body)) : null };
      sent.push(request);
      // No batch route: the publish check's two reads then go one by one.
      if (path === "/owner/batch") return json({}, 404);
      if (request.method === "PUT") return new Promise<Response>((resolve) => waiting.push((refusal) => resolve(refusal ?? json({ revision: (revision += 1) }))));
      if (path === "/draft") return json({ sections: [{ kind: "profile-view", content: { businessName: "Cafe", contact: { phone: "01012345678" } } }] });
      if (path === "/catalog") return json({ revision: 1, publishedRevision: 1, products: [] });
      return json({ publicUrl: null });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("publishes only after the running save answered, with the revision it gave", async () => {
    const hook = editor();
    void hook.commit(model("New name"));
    const published = hook.publish();
    await settle();
    expect(writes().map((request) => request.method)).toEqual(["PUT"]);
    waiting.shift()!();
    await expect(published).resolves.toBe(true);
    expect(writes().at(-1)).toMatchObject({ method: "POST", path: "/publish", body: { expectedDraftRevision: 1 } });
  });

  it("sends a second edit after the first one's answer, on the revision it gave, so they never clash", async () => {
    const hook = editor();
    const first = hook.commit(model("First"));
    await settle();
    const second = hook.commit(model("Second"));
    await settle();
    expect(writes()).toHaveLength(1);
    waiting.shift()!();
    await settle();
    expect(writes().map((request) => request.body?.expectedRevision)).toEqual([0, 1]);
    waiting.shift()!();
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
  });

  const broken = () => json({ error: { code: "internal_error" } }, 500);
  const published = () => writes().filter((request) => request.path === "/publish");

  it("does not publish while the last save failed, says why, and publishes with the change once it saves", async () => {
    const hook = editor();
    const saved = hook.commit(model("New name"));
    await settle();
    waiting.shift()!(broken());
    await expect(saved).resolves.toBe(false);
    const why = held.find((value) => typeof value === "string" && value.length > 20) as string;
    hook.dismissNotice();
    // Pressing Publish tries the save once more; it fails again.
    const first = hook.publish();
    await settle();
    waiting.shift()!(broken());
    await expect(first).resolves.toBe(false);
    expect(published()).toEqual([]);
    expect(held).toContain(why);
    expect(held).toContain("failed");
    const second = hook.publish();
    await settle();
    waiting.shift()!();
    await expect(second).resolves.toBe(true);
    expect(published()).toMatchObject([{ body: { expectedDraftRevision: 1 } }]);
  });

  it("stops when the save it was waiting for fails", async () => {
    const hook = editor();
    void hook.commit(model("New name"));
    const result = hook.publish();
    await settle();
    waiting.shift()!(broken());
    await expect(result).resolves.toBe(false);
    expect(writes().map((request) => request.method)).toEqual(["PUT"]);
  });

  const dropped = () => Promise.reject(new TypeError("Failed to fetch"));

  it("sends an edit at once as the page is hidden, naming the save still on its way", async () => {
    const hook = editor();
    const first = hook.commit(model("First"));
    await settle();
    vi.stubGlobal("document", { visibilityState: "hidden" });
    const second = hook.commit(model("Second"));
    await settle();
    expect(writes().map((request) => request.body)).toEqual([
      { expectedRevision: 0, content: model("First") },
      { expectedRevision: 0, content: model("Second"), after: [contentPrint(model("First"))] },
    ]);
    // The first one's refusal (the second overtook it) is not a clash: the second carries its change.
    waiting.shift()!(json({ error: { code: "revision_conflict" } }, 409));
    waiting.shift()!();
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(held).not.toContain("error");
  });

  it("still names a save whose answer never came: the Worker may have it", async () => {
    const hook = editor();
    // A closing page aborts the request's promise; the request itself arrives.
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ method: "PUT", path: "/sections/profile-view", body: JSON.parse(String(init!.body)) });
      return sent.length === 1 ? dropped() : json({ revision: 2 });
    }));
    await expect(hook.commit(model("First"))).resolves.toBe(false);
    await expect(hook.commit(model("Second"))).resolves.toBe(true);
    await expect(hook.commit(model("Third"))).resolves.toBe(true);
    expect(writes().map((request) => request.body)).toEqual([
      { expectedRevision: 0, content: model("First") },
      { expectedRevision: 0, content: model("Second"), after: [contentPrint(model("First"))] },
      { expectedRevision: 2, content: model("Third") },
    ]);
  });

  it("never publishes, or writes over the other phone, while the owner has not chosen after a clash", async () => {
    const hook = editor();
    const saved = hook.commit(model("Mine"));
    await settle();
    waiting.shift()!(json({ error: { code: "revision_conflict" } }, 409));
    await saved;
    await expect(hook.publish()).resolves.toBe(false);
    expect(writes().map((request) => request.method)).toEqual(["PUT"]);
  });
});
