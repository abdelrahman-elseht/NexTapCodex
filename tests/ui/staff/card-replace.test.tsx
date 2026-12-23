import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ staffCards: vi.fn(), mutateStaffCard: vi.fn(), replaceStaffCard: vi.fn() }));
const request = vi.hoisted(() => ({
  cards: { status: "success" as const, data: { cards: [] as Array<Record<string, unknown>>, nextAfter: null } },
  reload: vi.fn(),
}));
let hookValues: unknown[] = [];
let hookIndex = 0;

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: (initial: unknown) => {
    const index = hookIndex++;
    if (!(index in hookValues)) hookValues[index] = initial;
    return [hookValues[index], (value: unknown) => { hookValues[index] = typeof value === "function" ? (value as (previous: unknown) => unknown)(hookValues[index]) : value; }];
  } };
});
vi.mock("@/apps/staff/features/staff-api", () => ({ staffApi: api }));
vi.mock("@/apps/staff/features/staff-state", () => ({
  AsyncRegion: ({ children }: { children: (data: typeof request.cards.data) => unknown }) => children(request.cards.data),
  failed: (error: Error) => ({ message: error.message, code: "error" }),
  useRequest: () => ({ state: request.cards, reload: request.reload }),
}));

import { CardManagement } from "@/apps/staff/features/screens/operations/cards";
import type { ReactElement, ReactNode } from "react";
type TestElement = ReactElement<Record<string, unknown>>;

const assigned = { cardId: "old-id", serial: "OLD-1", state: "active", assignedPageId: "page-1", assignedPageTitle: "Page", revision: 7, batchId: "b1", batchCode: "B-1", createdAt: "now" };
const inactiveUnassigned = { cardId: "inactive", serial: "INACTIVE", state: "inactive", assignedPageId: null, revision: 1, batchId: "b1", batchCode: "B-1", createdAt: "now" };
const activeUnassigned = { cardId: "new-id", serial: "NEW-1", state: "active", assignedPageId: null, revision: 2, batchId: "b2", batchCode: "B-2", createdAt: "now" };
const activeAssigned = { ...assigned, cardId: "other-id", serial: "OTHER-1" };
const inactiveAssigned = { ...assigned, cardId: "off-id", serial: "OFF-1", state: "inactive" };

function elements(node: ReactNode): TestElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("type" in node)) return [];
  const element = node as TestElement;
  const children = element.props.children;
  if (typeof element.type === "function" && (element.type as { name?: string }).name === "Field") {
    return [element, ...elements((element.type as (props: Record<string, unknown>) => ReactNode)(element.props))];
  }
  if (typeof children === "function" && (element.type as { name?: string }).name === "AsyncRegion") {
    return [element, ...elements((children as (data: typeof request.cards.data) => ReactNode)(request.cards.data))];
  }
  return [element, ...elements(children as ReactNode)];
}
function render(): TestElement[] {
  hookIndex = 0;
  return elements(CardManagement({ businessId: "biz-1", locale: "en" }));
}
function text(element: TestElement): string {
  const children = element.props.children as ReactNode;
  return Array.isArray(children) ? children.map((child) => typeof child === "string" ? child : "").join("") : typeof children === "string" ? children : "";
}
function button(tree: TestElement[], label: string) { return tree.find((item) => (item.type as { name?: string }).name === "Button" && text(item) === label)!; }

describe("staff card replacement", () => {
  beforeEach(() => {
    hookValues = [];
    request.cards = { status: "success", data: { cards: [assigned, activeAssigned, inactiveAssigned, activeUnassigned, inactiveUnassigned], nextAfter: null } };
    api.staffCards.mockResolvedValue({ data: { cards: [] } });
    api.replaceStaffCard.mockResolvedValue({ data: {} });
    api.mutateStaffCard.mockResolvedValue({ data: {} });
  });

  it("renders Replace only for assigned active cards", () => {
    const tree = render();
    expect(tree.filter((item) => (item.type as { name?: string }).name === "Button" && text(item) === "Replace card")).toHaveLength(2);
  });

  it("keeps confirmation disabled until replacement and reason are selected, then sends the old revision", async () => {
    let tree = render();
    (button(tree, "Replace card").props.onClick as () => void)();
    tree = render();
    let action = tree.filter((item) => (item.type as { name?: string }).name === "AlertDialogAction").at(-1)!;
    expect(action.props.disabled).toBe(true);

    const replacementSelect = tree.find((item) => item.props.value === "" && typeof item.props.onValueChange === "function")!;
    const offered = elements(replacementSelect.props.children as ReactNode).filter((item) => (item.type as { name?: string }).name === "SelectItem");
    expect(offered.map((item) => item.props.value)).toEqual(["inactive"]);
    (replacementSelect.props.onValueChange as (value: string) => void)("inactive");
    const reasonInput = tree.find((item) => (item.type as { name?: string }).name === "Input" && item.props.id === "staff-replacement-reason")!;
    (reasonInput.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "Damaged card" } });
    tree = render();
    action = tree.filter((item) => (item.type as { name?: string }).name === "AlertDialogAction").at(-1)!;
    expect(action.props.disabled).toBe(false);
    (action.props.onClick as (event: { preventDefault: () => void }) => void)({ preventDefault: vi.fn() });
    await vi.waitFor(() => expect(api.replaceStaffCard).toHaveBeenCalledWith("biz-1", "old-id", { replacementCardId: "inactive", expectedRevision: 7, reason: "Damaged card" }));
  });
});
