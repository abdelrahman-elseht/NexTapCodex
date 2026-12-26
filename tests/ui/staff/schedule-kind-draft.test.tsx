// Covers the staff schedule form: choosing "open or closed for dates" sends what its box shows (Closed) without the box
// being touched, and never the words typed for another kind. No DOM: the panel runs over a stand-in for React's state.
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ slots: [] as unknown[], index: 0 }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const at = react.index++;
    if (react.slots.length <= at) react.slots[at] = initial;
    return [react.slots[at], (next: unknown) => { react.slots[at] = next; }];
  },
  useEffect: () => undefined,
  useContext: () => null,
}));
// The address decides whether the list or the form is drawn.
const address = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("react-router-dom", () => ({
  useSearchParams: () => [address.params, (next: Record<string, string>) => { address.params = new URLSearchParams(next); }],
  useNavigate: () => () => undefined,
}));
vi.mock("@/apps/staff/features/staff-state", async (original) => ({
  ...await original<typeof import("@/apps/staff/features/staff-state")>(),
  useRequest: () => ({ state: { status: "success", data: [] }, reload: () => undefined }),
}));
const api = vi.hoisted(() => ({ saveSchedule: vi.fn() }));
vi.mock("@/apps/staff/features/staff-api", async (original) => {
  const real = await original<typeof import("@/apps/staff/features/staff-api")>();
  return { ...real, staffApi: { ...real.staffApi, ...api } };
});

import { PageSchedules } from "@/apps/staff/features/screens/operations/schedules";

type Element = ReactElement<Record<string, unknown>>;
const inside = (node: unknown): Element[] => Array.isArray(node) ? node.flatMap(inside)
  : node && typeof node === "object" && "props" in node ? [node as Element, ...inside((node as Element).props.children)] : [];
function draw(): Element[] {
  react.index = 0;
  return inside(PageSchedules({ businessId: "b1", locale: "en" }));
}
const event = { preventDefault: () => undefined };
const forms = () => draw().filter((element) => element.type === "form");
const change = (element: (found: Element) => boolean, value: string, name = "onChange") => (draw().find(element)!.props[name] as (next: string) => void)(value);
const chooseKind = (kind: string) => change((element) => typeof element.props.onValueChange === "function", kind, "onValueChange");

/** Picks a page and opens the new change's own screen. */
function openNewChange() {
  change((element) => element.props.label === "Page" && typeof element.props.onChange === "function", "p1");
  const add = draw().find((element) => typeof element.props.onClick === "function" && JSON.stringify(element.props.children).includes("New planned change"))!;
  (add.props.onClick as () => void)();
}

beforeEach(() => { react.slots = []; address.params = new URLSearchParams(); api.saveSchedule.mockReset().mockResolvedValue({}); });

describe("staff schedule form, open or closed for dates", () => {
  it("saves Closed, as the box shows, though an announcement was typed before the kind was changed", async () => {
    openNewChange();
    change((element) => typeof element.props.products === "object" && element.props.kind === "announcement", JSON.stringify({ message: { en: "Sale", ar: "" } }));
    chooseKind("availability_override");
    change((element) => element.props.id === "schedule-start", "2027-01-05T00:00");
    change((element) => element.props.id === "schedule-end", "2027-01-06T00:00");
    await (forms()[0]!.props.onSubmit as (submitted: unknown) => Promise<void>)(event);
    expect(api.saveSchedule.mock.calls.map((call) => (call[3] as { draft: unknown }).draft)).toEqual([{ state: "closed" }]);
  });

  it("brings back what was typed for a kind after another kind was tried", () => {
    const typed = JSON.stringify({ message: { en: "Sale", ar: "" } });
    openNewChange();
    change((element) => typeof element.props.products === "object" && element.props.kind === "announcement", typed);
    chooseKind("weekly_hours");
    chooseKind("announcement");
    expect(draw().find((element) => typeof element.props.products === "object" && element.props.kind === "announcement")!.props.value).toBe(typed);
  });
});

describe("staff schedule form, the page's own clock", () => {
  it("reads a new change's times on the picked page's time zone, not the browser's or always Cairo's", async () => {
    change((element) => element.props.label === "Page" && typeof element.props.onChange === "function", "p1");
    (draw().find((element) => element.props.label === "Page")!.props.onChange as (id: string, zone: string) => void)("p2", "Asia/Riyadh");
    (draw().find((element) => typeof element.props.onClick === "function" && JSON.stringify(element.props.children).includes("New planned change"))!.props.onClick as () => void)();
    chooseKind("availability_override");
    change((element) => element.props.id === "schedule-start", "2027-01-05T09:00");
    change((element) => element.props.id === "schedule-end", "2027-01-05T17:00");
    await (forms()[0]!.props.onSubmit as (submitted: unknown) => Promise<void>)(event);
    expect(api.saveSchedule.mock.calls[0]![3]).toMatchObject({ timezone: "Asia/Riyadh", startsAtUtc: "2027-01-05T06:00:00.000Z", endsAtUtc: "2027-01-05T14:00:00.000Z" });
  });
});
