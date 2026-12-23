// Guards the live editor's save queue on a slow connection: Publish and a second edit wait for the save that is running,
// so the page never goes out without it and the owner's own two edits never clash with each other.
// The owner UI suites run without a DOM: one server render hands out the hook's functions, which keep working afterwards.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { useProfileDraft } from "@/apps/owner/screens/live-editor/use-profile-draft";

type Sent = { method: string; path: string; body: { expectedRevision?: number; expectedDraftRevision?: number } | null };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const model = (businessName: string) => ({ businessName }) as ProfileModel;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("live editor save queue on a slow connection", () => {
  let sent: Sent[];
  /** Answers the oldest save still waiting. */
  let waiting: Array<() => void>;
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
    sent = [];
    waiting = [];
    revision = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace(/^.*\/pages\/p1/, "").replace(/^https?:\/\/[^/]+/, "");
      const request = { method: init?.method ?? "GET", path, body: init?.body ? JSON.parse(String(init.body)) : null };
      sent.push(request);
      // No batch route: the publish check's two reads then go one by one.
      if (path === "/owner/batch") return json({}, 404);
      if (request.method === "PUT") return new Promise<Response>((resolve) => waiting.push(() => resolve(json({ revision: (revision += 1) }))));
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
});
