// Covers what Planned changes says after Publish schedule: whether guests get it by itself at its time, only after the
// page is published, or (weekly hours) now, in both languages, and the outcome a lesson reads. Excludes what the Worker
// puts on the page (tests/integration/phase1-schedule-publish-scope.test.ts). No DOM: the screen runs over a small
// stand-in for React's state, with the owner API faked.
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ slots: [] as unknown[], index: 0, effects: [] as Array<() => void>, ran: false }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const at = react.index++;
    if (react.slots.length <= at) react.slots[at] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [react.slots[at], (next: unknown) => { react.slots[at] = typeof next === "function" ? (next as (previous: unknown) => unknown)(react.slots[at]) : next; }];
  },
  useEffect: (run: () => void) => { if (!react.ran) react.effects.push(run); },
}));

const api = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPost: vi.fn(), ownerPut: vi.fn() }));
vi.mock("@/apps/owner/api", async (original) => ({ ...await original<typeof import("@/apps/owner/api")>(), ...api }));

import Schedules from "@/apps/owner/screens/schedules";

type Element = ReactElement<Record<string, unknown>>;
const UNREADABLE = "unreadable";
const PAGE = 4, NEVER = null;
let locale: "en" | "ar";

const words = (node: unknown): string => typeof node === "string" ? node
  : Array.isArray(node) ? node.map(words).join("")
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children) : "";
const inside = (node: unknown): Element[] => Array.isArray(node) ? node.flatMap(inside)
  : node && typeof node === "object" && "props" in node ? [node as Element, ...inside((node as Element).props.children)] : [];

function draw(): Element[] {
  react.index = 0;
  const tree = inside(Schedules({ businessId: "b1", pageId: "p1", locale }));
  react.ran = true;
  return tree;
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const press = (find: (element: Element) => boolean) => (draw().find(find)!.props.onClick as () => void)();

/** Publishes the one saved schedule of the list; `answer` is what the publish route sends back. */
/** `UNREADABLE`: the page's own record could not be read. */
async function publish(kind: string, answer: Record<string, unknown>, publishedRevision: number | null | typeof UNREADABLE) {
  const record = { id: "s1", kind, revision: 1, generation: 0, state: "draft", timezone: "Africa/Cairo", allDay: false,
    startsAtUtc: null, endsAtUtc: null, draft: kind === "weekly_hours" ? [] : {} };
  api.ownerGet.mockImplementation((_business: string, _page: string, path: string) => Promise.resolve(path === "/schedules" ? { schedules: [record] }
    : path !== "/draft" ? { products: [] } : publishedRevision === UNREADABLE ? Promise.reject(new Error("offline")) : { publishedRevision }));
  api.ownerPost.mockResolvedValue(answer);
  draw();
  react.effects.forEach((run) => run());
  await settle();
  press((element) => element.props.variant === "outline" && ["Edit", "تحرير"].includes(words(element)));
  press((element) => element.props["data-help"] === "schedules.publish");
  await settle();
  const tree = draw();
  return {
    notice: words(tree.find((element) => element.props.role === "status")),
    state: tree.find((element) => element.props["data-help"] === "schedules.publish")!.props["data-help-state"],
  };
}

beforeEach(() => {
  react.slots = []; react.effects = []; react.ran = false; locale = "en";
  api.ownerGet.mockReset(); api.ownerPost.mockReset(); api.ownerPut.mockReset();
});

describe("what Publish schedule says", () => {
  it.each([
    ["a later one on a published page", "announcement", { state: "scheduled" }, PAGE, "sent",
      "Saved. It will show by itself when its time comes.", "تم الحفظ. سيظهر للعملاء من تلقاء نفسه في موعده."],
    ["one that starts now on a published page", "availability_override", { state: "active" }, PAGE, "saved",
      "Saved. Guests see it when you publish your page.", "تم الحفظ. يظهر للعملاء عند نشر صفحتك."],
    ["one that starts now on a page never published", "offer", { state: "active" }, NEVER, "offline",
      "Saved. Guests see it once your page is published.", "تم الحفظ. يظهر للعملاء بعد نشر صفحتك."],
    ["a later one on a page never published", "announcement", { state: "scheduled" }, NEVER, "offline",
      "Saved. Once your page is published, guests see it when its time comes.", "تم الحفظ. بعد نشر صفحتك، يظهر للعملاء في موعده."],
    ["weekly hours on a published page", "weekly_hours", { publication: { publicationId: "p" } }, PAGE, "published",
      "Schedule published. Your page was published too, so the new weekly hours show now.", "تم نشر الجدول. نُشرت صفحتك أيضًا، فتظهر ساعات العمل الجديدة الآن."],
    ["weekly hours on a page never published", "weekly_hours", { publication: null }, NEVER, "offline",
      "Saved. Guests see these weekly hours once your page is published.", "تم الحفظ. تظهر ساعات العمل هذه للعملاء بعد نشر صفحتك."],
    ["a later one when the page cannot be read", "announcement", { state: "scheduled" }, UNREADABLE, "offline",
      "Saved. Once your page is published, guests see it when its time comes.", "تم الحفظ. بعد نشر صفحتك، يظهر للعملاء في موعده."],
  ] as const)("tells the truth about %s", async (_name, kind, answer, page, state, english, arabic) => {
    expect(await publish(kind, answer, page)).toEqual({ state, notice: english });
    react.slots = []; react.effects = []; react.ran = false; locale = "ar";
    expect(await publish(kind, answer, page)).toEqual({ state, notice: arabic });
  });

});
