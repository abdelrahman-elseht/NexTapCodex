// Covers Save draft in Planned changes: what the untouched Open or Closed box shows is what is sent, and a refused save
// says why beside the buttons, in both languages. Excludes what the Worker accepts (schedule validation). No DOM: the
// screen runs over a small stand-in for React's state, with the owner API faked.
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ slots: [] as unknown[], index: 0 }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const at = react.index++;
    if (react.slots.length <= at) react.slots[at] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [react.slots[at], (next: unknown) => { react.slots[at] = typeof next === "function" ? (next as (previous: unknown) => unknown)(react.slots[at]) : next; }];
  },
  useEffect: () => undefined,
}));

const api = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPut: vi.fn() }));
vi.mock("@/apps/owner/api", async (original) => ({ ...await original<typeof import("@/apps/owner/api")>(), ...api }));

const plan = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock("@/apps/owner/plan-features", async (original) => ({ ...await original<typeof import("@/apps/owner/plan-features")>(), usePlanFeatures: () => plan.value }));

import Schedules from "@/apps/owner/screens/schedules";
import { FeatureLock } from "@/apps/owner/plan-features";
import { ownerErrorText } from "@/apps/owner/error-text";
import { LeaveGuard } from "@/apps/owner/leave-guard";
import { ApiRequestError } from "@/apps/shared/api-client";

type Element = ReactElement<Record<string, unknown>>;
let locale: "en" | "ar";

const words = (node: unknown): string => typeof node === "string" ? node
  : Array.isArray(node) ? node.map(words).join("")
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children) : "";
const inside = (node: unknown): Element[] => Array.isArray(node) ? node.flatMap(inside)
  : node && typeof node === "object" && "props" in node ? [node as Element, ...inside((node as Element).props.children), ...inside((node as Element).props.actions)] : [];
function draw(): Element[] {
  react.index = 0;
  return inside(Schedules({ businessId: "b1", pageId: "p1", locale }));
}
const find = (test: (element: Element) => boolean) => draw().find(test)!;

/** New schedule, "Open or closed for dates", two dates, Save draft: the box is never touched. */
async function saveClosedDates() {
  (find((element) => element.props["data-help"] === "schedules.new").props.onClick as () => void)();
  (find((element) => typeof element.props.onClick === "function" && ["Open or closed for dates", "مفتوح أو مغلق في تواريخ"].includes(words(element))).props.onClick as () => void)();
  for (const [at, value] of [[0, "2027-01-05T00:00"], [1, "2027-01-06T00:00"]] as const) {
    (draw().filter((element) => element.props.type === "datetime-local")[at]!.props.onChange as (event: unknown) => void)({ target: { value } });
  }
  (find((element) => element.props["data-help"] === "schedules.save").props.onClick as () => void)();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => { react.slots = []; locale = "en"; plan.value = undefined; api.ownerGet.mockReset().mockResolvedValue({ schedules: [] }); api.ownerPut.mockReset(); });

describe("Save draft in Planned changes", () => {
  it("sends Closed when the box shows Closed and was not touched", async () => {
    api.ownerPut.mockResolvedValue({ id: "s1", kind: "availability_override", revision: 1, generation: 0, state: "draft" });
    await saveClosedDates();
    expect((api.ownerPut.mock.calls[0]![3] as { draft: unknown }).draft).toEqual({ state: "closed" });
  });

  it.each([
    ["en", "invalid_availability_override", "Choose Open or Closed, then save."],
    ["ar", "invalid_availability_override", "اختر مفتوح أو مغلق ثم احفظ."],
    ["en", "invalid_local_schedule_time", "With All day on, set both times to 00:00."],
    ["en", "schedule_already_ended", "Its end time has already passed. Choose a later end."],
  ] as const)("says beside the buttons why the server refused it (%s, %s)", async (language, code, said) => {
    locale = language;
    api.ownerPut.mockRejectedValue(new ApiRequestError({ code, message: ownerErrorText(code, code, language) }, 400));
    await saveClosedDates();
    const form = find((element) => element.props["data-help"] === "schedules.form");
    expect(words(inside(form).find((element) => element.props.role === "status"))).toBe(said);
  });
});

describe("leaving Planned changes", () => {
  const unsaved = () => (find((element) => element.type === LeaveGuard).props.unsaved as () => boolean)();
  const type = (value: string) => (draw().filter((element) => element.props.type === "datetime-local")[0]!.props.onChange as (event: unknown) => void)({ target: { value } });

  it("asks only while the open form holds something not saved", async () => {
    api.ownerPut.mockResolvedValue({ id: "s1", kind: "offer", revision: 1, generation: 0, state: "draft" });
    expect(unsaved()).toBe(false);
    (find((element) => element.props["data-help"] === "schedules.new").props.onClick as () => void)();
    (find((element) => typeof element.props.onClick === "function" && words(element) === "Offer").props.onClick as () => void)();
    // a type chosen and nothing typed yet
    expect(unsaved()).toBe(false);
    type("2027-01-05T00:00");
    expect(unsaved()).toBe(true);
    type("");
    expect(unsaved()).toBe(false);
    await saveClosedDates();
    expect(api.ownerPut).toHaveBeenCalledTimes(1);
    expect(unsaved()).toBe(false);
    type("2027-02-01T00:00");
    expect(unsaved()).toBe(true);
    (find((element) => words(element) === "Close editor" && typeof element.props.onClick === "function").props.onClick as () => void)();
    expect(unsaved()).toBe(false);
  });
});

describe("offers and the plan", () => {
  const offerChoice = () => find((element) => typeof element.props.onClick === "function" && words(element) === "Offer");
  const open = () => (find((element) => element.props["data-help"] === "schedules.new").props.onClick as () => void)();

  it("locks a new offer on a plan without offers, and leaves hours and announcements open", () => {
    plan.value = { tier: 1, features: { offers: false }, featureTiers: { offers: 2 } };
    open();
    expect(offerChoice().props.disabled).toBe(true);
    expect(find((element) => element.type === FeatureLock).props).toMatchObject({ feature: "offers", tier: 2 });
    expect(find((element) => typeof element.props.onClick === "function" && words(element) === "Announcement").props.disabled).toBe(false);
  });

  it("opens offers where the plan has them", () => {
    plan.value = { tier: 2, features: { offers: true }, featureTiers: { offers: 2 } };
    open();
    expect(offerChoice().props.disabled).toBe(false);
    expect(draw().some((element) => element.type === FeatureLock)).toBe(false);
  });
});
