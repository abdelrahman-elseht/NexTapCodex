// Covers who can open a page: a choice only asks, and nothing is sent until it is confirmed with a reason.
// No DOM: the control runs over a stand-in for React's state.
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ slots: [] as unknown[], index: 0 }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  // no rights read here: unknown rights block nothing
  useContext: () => null,
  useState: (initial: unknown) => {
    const at = react.index++;
    if (react.slots.length <= at) react.slots[at] = initial;
    return [react.slots[at], (next: unknown) => { react.slots[at] = next; }];
  },
}));
const api = vi.hoisted(() => ({ setPageAvailability: vi.fn() }));
vi.mock("@/apps/staff/features/staff-api", async (original) => {
  const real = await original<typeof import("@/apps/staff/features/staff-api")>();
  return { ...real, staffApi: { ...real.staffApi, ...api } };
});

import { AvailabilityControl } from "@/apps/staff/features/screens/page-availability";

type Element = ReactElement<Record<string, unknown>>;
const inside = (node: unknown): Element[] => Array.isArray(node) ? node.flatMap(inside)
  : node && typeof node === "object" && "props" in node ? [node as Element, ...inside((node as Element).props.children)] : [];
function draw(publicationVersion = 1): Element[] {
  react.index = 0;
  return inside(AvailabilityControl({ businessId: "b1", page: { id: "p1", title: "Nile Corner", availabilityState: "available", publicationVersion },
    locale: "en", status: "", onStatus: () => undefined, onSaved: () => undefined }));
}
const button = (label: string) => draw().find((element) => element.props.children === label)!;
const submit = () => (draw().find((element) => element.type === "form")!.props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault: () => undefined });

beforeEach(() => { react.slots = []; api.setPageAvailability.mockReset().mockResolvedValue(undefined); });

describe("staff closing a café's page", () => {
  it("only asks on the press, and sends the choice after a reason and a confirm", async () => {
    (button("Turn off").props.onClick as () => void)();
    await submit();
    expect(api.setPageAvailability).not.toHaveBeenCalled();
    (draw().find((element) => element.props.id === "page-availability-reason")!.props.onChange as (value: string) => void)("Unpaid");
    await submit();
    expect(api.setPageAvailability.mock.calls.map((call) => [call[1], (call[2] as { state: string }).state, (call[2] as { reason: string }).reason]))
      .toEqual([["p1", "takedown", "Unpaid"]]);
  });

  it("does not say customers can open a page that was never published", () => {
    expect(draw(0).map((element) => element.props.children)).toContain("Now: customers can't open it. It was never published.");
  });
});
