// Covers what Planned changes says after Publish schedule: whether guests see it now, get it by itself at its time, or
// only once the page is published, in both languages, and the outcome a lesson reads. Excludes what the Worker puts on
// the page and answers (tests/integration/phase1-schedule-publish-scope.test.ts). No DOM: the screen runs over a small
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
import { ApiRequestError } from "@/apps/shared/api-client";

type Element = ReactElement<Record<string, unknown>>;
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

/** `kind` may name the offer's discount type after a colon. */
const saved = (name: string) => {
  const [kind, discount] = name.split(":");
  return { id: "s1", kind, revision: 1, generation: 0, state: "draft", timezone: "Africa/Cairo", allDay: false,
    startsAtUtc: null, endsAtUtc: null, draft: kind === "weekly_hours" ? [] : discount ? { discount: { type: discount, value: 10 }, productIds: ["p"] } : {} };
};
const listed = (record: Record<string, unknown>) => (_business: string, _page: string, path: string) =>
  Promise.resolve(path === "/schedules" ? { schedules: [record] } : { products: [] });
const tapPublish = async () => { press((element) => element.props["data-help"] === "schedules.publish"); await settle(); };

/** Opens the one saved schedule of the list and taps Publish schedule. */
async function openAndPublish(kind: string) {
  api.ownerGet.mockImplementation(listed(saved(kind)));
  draw();
  react.effects.forEach((run) => run());
  await settle();
  press((element) => element.props.variant === "outline" && ["Edit", "تحرير"].includes(words(element)));
  await tapPublish();
}

/** What the screen says now, and what the lesson reads off the Publish button. */
function shown() {
  const tree = draw();
  return {
    notice: words(tree.find((element) => element.props.role === "status")),
    state: tree.find((element) => element.props["data-help"] === "schedules.publish")!.props["data-help-state"],
  };
}

/** `answer` is what the publish route sends back. */
async function publish(kind: string, answer: Record<string, unknown>) {
  api.ownerPost.mockResolvedValue(answer);
  await openAndPublish(kind);
  return shown();
}

beforeEach(() => {
  react.slots = []; react.effects = []; react.ran = false; locale = "en";
  api.ownerGet.mockReset(); api.ownerPost.mockReset(); api.ownerPut.mockReset();
});

const NOW = ["Schedule published. Guests see it now.", "تم نشر الجدول. يراه العملاء الآن."] as const;
const AFTER_PUBLISH = ["Saved. Guests see it once your page is published.", "تم الحفظ. يظهر للعملاء بعد نشر صفحتك."] as const;

describe("what Publish schedule says", () => {
  it.each([
    ["a later one on a published page", "announcement", { state: "scheduled", pagePublished: true }, "sent",
      "Saved. It will show by itself when its time comes.", "تم الحفظ. سيظهر للعملاء من تلقاء نفسه في موعده."],
    ["one that starts now on a published page", "availability_override", { state: "active", pagePublished: true }, "published", ...NOW],
    ["one that starts now on a page never published", "offer", { state: "active", pagePublished: false }, "offline", ...AFTER_PUBLISH],
    ["a later one on a page never published", "announcement", { state: "scheduled", pagePublished: false }, "offline",
      "Saved. Once your page is published, guests see it when its time comes.", "تم الحفظ. بعد نشر صفحتك، يظهر للعملاء في موعده."],
    ["weekly hours on a published page", "weekly_hours", { publication: { publicationId: "p" } }, "published", ...NOW],
    ["weekly hours on a page never published", "weekly_hours", { publication: null }, "offline", ...AFTER_PUBLISH],
    ["a percent offer on a published page", "offer:percent", { state: "active", pagePublished: true }, "published",
      "Schedule published. Guests now see the discount on its items in the menu.", "تم نشر الجدول. يرى العملاء الخصم الآن على أصنافه في القائمة."],
    ["a later amount off on a published page", "offer:fixed", { state: "scheduled", pagePublished: true }, "sent",
      "Saved. When its time comes, the discount shows by itself on its items in the menu.", "تم الحفظ. يظهر الخصم من تلقاء نفسه في موعده على أصنافه في القائمة."],
  ] as const)("tells the truth about %s", async (_name, kind, answer, state, english, arabic) => {
    expect(await publish(kind, answer)).toEqual({ state, notice: english });
    react.slots = []; react.effects = []; react.ran = false; locale = "ar";
    expect(await publish(kind, answer)).toEqual({ state, notice: arabic });
  });
});

describe("a Publish schedule that fails", () => {
  it("reads the list again and keeps the error, so a second tap sends the saved schedule's new numbers", async () => {
    // Saved as published, but the page was not updated: the list now holds the next generation.
    api.ownerPost.mockImplementationOnce(() => {
      api.ownerGet.mockImplementation(listed({ ...saved("announcement"), generation: 1, state: "active" }));
      // A refusal the Worker named; an error without one means no answer came (publish-feedback.tsx).
      return Promise.reject(new ApiRequestError({ code: "publication_activation_conflict", message: "The page could not be updated." }, 409));
    }).mockResolvedValue({ state: "active", pagePublished: true });
    await openAndPublish("announcement");
    expect(shown()).toEqual({ notice: "The page could not be updated.", state: "failed" });
    await tapPublish();
    expect(api.ownerPost.mock.calls.map((call) => (call[3] as { expectedGeneration: number }).expectedGeneration)).toEqual([0, 1]);
    expect(shown()).toEqual({ notice: NOW[0], state: "published" });
  });

  it("does not say it failed when no answer comes, and reads the list again", async () => {
    api.ownerPost.mockImplementationOnce(() => {
      api.ownerGet.mockImplementation(listed({ ...saved("announcement"), generation: 1, state: "active" }));
      return Promise.reject(new Error("Couldn't reach NexTap."));
    }).mockResolvedValue({ state: "active", pagePublished: true });
    await openAndPublish("announcement");
    expect(shown()).toEqual({ notice: "Couldn't reach NexTap. Check your internet connection. It may have been published, so check your page, or publish again.", state: "failed" });
    await tapPublish();
    expect(api.ownerPost.mock.calls[1]![3]).toMatchObject({ expectedGeneration: 1 });
  });
});
