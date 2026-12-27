// Covers "Today's news" (screens/live-editor/news/news-screen.tsx) when a save gets no answer: the screen says so, keeps the
// typed words and offers "Try again", which writes on the record as it is by then; and what it says comes back after a news
// with an end. Excludes who may give an end (news-screen.test.tsx) and layout, which needs a browser. There is no DOM in
// these tests: the screen runs over a small stand-in for React's state.
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({
  slots: new Map<number, unknown>(), index: 0,
  slot<T>(initial: () => T): [number, T] {
    const key = react.index++;
    if (!react.slots.has(key)) react.slots.set(key, initial());
    return [key, react.slots.get(key) as T];
  },
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const [key, value] = react.slot(() => typeof initial === "function" ? (initial as () => unknown)() : initial);
    return [value, (next: unknown) => { react.slots.set(key, typeof next === "function" ? (next as (previous: unknown) => unknown)(react.slots.get(key)) : next); }];
  },
  useRef: (initial: unknown) => react.slot(() => ({ current: initial }))[1],
  useMemo: (make: () => unknown) => make(),
  useEffect: () => undefined,
}));
const page = vi.hoisted(() => ({ model: null as unknown, status: "idle", access: null as ReadonlySet<string> | null, save: vi.fn(async (next: unknown) => { page.model = next; return true; }) }));
vi.mock("@/apps/owner/screens/live-editor/question-screen/use-profile-save", () => ({
  useProfileSave: () => ({ save: page.save, settle: async () => true, state: { status: page.status } }),
}));
vi.mock("@/apps/owner/screens/live-editor/use-save-on-page-leave", () => ({ useSaveOnPageLeave: () => undefined }));
vi.mock("@/apps/owner/screens/live-editor/leave-ask", () => ({ useCloseWarning: () => undefined }));
const api = vi.hoisted(() => ({ showNews: vi.fn(), readPlanned: vi.fn(), endNews: vi.fn() }));
vi.mock("@/apps/owner/screens/live-editor/news/news-api", () => api);

import { NewsScreen, type NewsPublish } from "@/apps/owner/screens/live-editor/news/news-screen";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";

type Element = ReactElement<Record<string, unknown>>;
const nothing = () => undefined;
let live: NewsPublish["live"];

/** The elements the screen returns now, as React would draw it again. */
function screen(): Element[] {
  react.index = 0;
  const found: Element[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object" || !("props" in node)) return;
    const element = node as Element;
    found.push(element);
    Object.values(element.props).forEach(walk);
  };
  walk(NewsScreen({ ctx: { businessId: "b", pageId: "p", locale: "en", presetId: null }, model: page.model as ProfileModel, access: page.access, onBack: nothing, onOpenHours: nothing,
    saving: { onCommit: async () => true, status: "idle", onSaved: nothing },
    publish: { run: nothing, state: "idle", publishing: false, slow: false, unpublished: false, neverPublished: false, issue: null, live, onOpen: nothing } }) as ReactNode);
  return found;
}
const words = (node: unknown): string => typeof node === "string" ? node
  : Array.isArray(node) ? node.map(words).join("")
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children) : "";
const failure = () => screen().find((element) => element.props.testId === "page-news")!.props.save as { status: string; message?: string; retry?: () => void };
const box = () => screen().find((element) => element.props.id === "news-message")!.props as { value: string; onChange: (event: unknown) => void };
const type = (text: string) => box().onChange({ target: { value: text } });
const press = (label: string) => (screen().find((element) => element.props.label === label)!.props.onPress as () => void)();
const show = () => (screen().find((element) => element.props["data-help"] === "editor.done")!.props.onClick as () => void)();
const settle = () => new Promise((done) => setTimeout(done, 0));
const lost = new Error("Couldn't reach NexTap. Check your internet connection and try again.");
const record = (revision: number, generation: number) => ({ id: "", kind: "announcement", revision, generation, state: generation > 1 ? "active" : "draft" });
type Sent = { id: string; saved: { revision: number } | null; saveKey: string };
const sent = (at: number) => api.showNews.mock.calls[at]![1] as Sent;

beforeEach(() => {
  react.slots.clear();
  page.status = "idle";
  page.access = null;
  live = undefined;
  page.model = normalizeProfileModel({ language: "en", businessName: "Kiosk", update: { message: "Fresh bread" } }, "ltr");
  page.save.mockClear();
  api.showNews.mockReset();
  api.readPlanned.mockReset();
  api.endNews.mockReset().mockResolvedValue(undefined);
});

describe("Today's news with no answer from NexTap", () => {
  it("says so with Try again, keeps the words, and writes on the saved record with a new key", async () => {
    // The save landed and the publish did not.
    api.showNews.mockImplementationOnce(async (_ctx, news: Sent, onSaved: (saved: unknown) => void) => {
      onSaved({ ...record(1, 1), id: news.id });
      throw lost;
    }).mockResolvedValueOnce({ pagePublished: true });
    api.readPlanned.mockImplementation(async () => [{ ...record(1, 1), id: sent(0).id }]);
    type("Soup today"); press("Until we close today"); show();
    await settle();
    expect(failure()).toMatchObject({ status: "error", message: lost.message });
    expect(box().value).toBe("Soup today");
    failure().retry!();
    await settle();
    expect(sent(1)).toMatchObject({ id: sent(0).id, saved: { revision: 1 } });
    expect(sent(1).saveKey).not.toBe(sent(0).saveKey);
    expect(failure().status).toBe("idle");
  });

  it("sends nothing while the record still cannot be read", async () => {
    api.showNews.mockRejectedValueOnce(lost);
    api.readPlanned.mockRejectedValue(lost);
    type("Soup today"); press("Until we close today"); show();
    await settle();
    failure().retry!();
    await settle();
    expect(api.showNews).toHaveBeenCalledTimes(1);
    expect(failure()).toMatchObject({ status: "error", message: lost.message });
  });

  it("says when the older news could not be ended, and ends it on Try again", async () => {
    api.showNews.mockResolvedValue({ pagePublished: true });
    api.readPlanned.mockResolvedValue([]);
    api.endNews.mockRejectedValueOnce(lost);
    type("Soup today"); press("Until we close today"); show();
    await settle();
    expect(failure()).toMatchObject({ status: "error", message: lost.message });
    failure().retry!();
    await settle();
    expect(api.endNews).toHaveBeenCalledTimes(2);
    expect(failure().status).toBe("idle");
  });
});

describe("Today's news once saved", () => {
  const lines = () => screen().map((element) => words(element)).join(" ");

  it("tells the owner to publish, and someone who may not publish who has to", () => {
    page.status = "saved";
    expect(lines()).toContain("Saved. Customers see it after you publish.");
    page.access = new Set(["page:edit"]);
    expect(lines()).toContain("Saved. Someone who can publish has to publish it.");
    expect(lines()).not.toContain("after you publish");
  });
});

describe("what comes back after a news with an end", () => {
  const note = () => words(screen().find((element) => element.props["data-testid"] === "news-note"));
  /** Said beside the button while the old news would come back. */
  const warning = () => words(screen().find((element) => element.props["data-testid"] === "news-old-stays"));

  it("is the published news, with a warning while a change to it waits for Publish", () => {
    live = { label: "", age: "", message: "Old bread" };
    press("Until we close today");
    expect(note()).toContain("“Old bread”");
    expect(warning()).toContain("Publish my page first");
  });

  it("is said without a warning when the page and the live page agree", () => {
    live = { label: "", age: "", message: "Fresh bread" };
    press("Until we close today");
    expect(note()).toContain("“Fresh bread”");
    expect(warning()).toBe("");
  });

  it("does not bring back news that was removed before the end was chosen", () => {
    live = { label: "", age: "", message: "Fresh bread" };
    (screen().find((element) => words(element) === "Remove the news" && element.props.onClick)!.props.onClick as () => void)();
    type("Soup today"); press("Until we close today");
    expect((page.model as ProfileModel).update!.message).toBe("");
    expect(warning()).toContain("Publish my page first");
  });
});
