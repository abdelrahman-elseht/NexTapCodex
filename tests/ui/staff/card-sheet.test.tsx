import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";

const api = vi.hoisted(() => ({ mutateStaffCard: vi.fn(), replaceStaffCard: vi.fn() }));
let hookValues: unknown[] = [];
let hookIndex = 0;

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useRef: (initial: unknown) => ({ current: initial }), useState: (initial: unknown) => {
    const index = hookIndex++;
    if (!(index in hookValues)) hookValues[index] = initial;
    return [hookValues[index], (value: unknown) => { hookValues[index] = typeof value === "function" ? (value as (previous: unknown) => unknown)(hookValues[index]) : value; }];
  } };
});
vi.mock("@/apps/staff/features/staff-api", () => ({ staffApi: api }));

import { CardSheet, shortCode } from "@/apps/staff/features/screens/operations/card-sheet";
import { cardPages } from "@/apps/staff/features/screens/operations/cards";
import type { StaffCard } from "@/apps/staff/features/staff-api";

type TestElement = ReactElement<Record<string, unknown>>;
const card: StaffCard = { cardId: "old-id", serial: "OLD-1", state: "active", assignedPageId: "page-1", assignedPageTitle: "Main", revision: 7, batchId: "b1", batchCode: "B-1", createdAt: "now" };
const unused: StaffCard = { ...card, cardId: "unused-id", serial: "NEW-1", state: "inactive", assignedPageId: null, assignedPageTitle: null };
const pages = [{ pageId: "page-1", label: "Main" }, { pageId: "page-2", label: "Branch" }];
const done = vi.fn();

function elements(node: ReactNode): TestElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("type" in node)) return [];
  const element = node as TestElement;
  return [element, ...elements(element.props.children as ReactNode)];
}
const nameOf = (element: TestElement) => (element.type as { name?: string }).name;
function render(shown: StaffCard): TestElement[] {
  hookIndex = 0;
  return elements(CardSheet({ open: true, businessId: "biz-1", locale: "en", card: shown, pages, pagesFailed: false, onRetryPages: vi.fn(), replacements: [unused], onClose: vi.fn(), onDone: done, onStale: vi.fn(), refresh: vi.fn() }));
}
const text = (element: TestElement) => [element.props.children].flat().filter((child) => typeof child === "string").join("");
const button = (tree: TestElement[], label: string) => tree.find((item) => nameOf(item) === "Button" && text(item) === label);
const press = (tree: TestElement[], label: string) => (button(tree, label)!.props.onClick as () => void)();
const choose = (tree: TestElement[], value: string) => (tree.find((item) => typeof item.props.onValueChange === "function")!.props.onValueChange as (next: string) => void)(value);
const writeReason = (tree: TestElement[], value: string) => (tree.find((item) => item.props.id === "staff-card-reason")!.props.onChange as (next: string) => void)(value);

describe("staff card sheet", () => {
  beforeEach(() => {
    hookValues = []; vi.clearAllMocks();
    api.mutateStaffCard.mockResolvedValue({ data: {} });
    api.replaceStaffCard.mockResolvedValue({ data: {} });
  });

  it("asks before pointing a card at another page, and fills in its id and revision", async () => {
    expect(button(render(card), "Assign card")!.props.disabled).toBe(true); // same page, no reason
    choose(render(card), "page-2");
    writeReason(render(card), " Moved ");
    expect(button(render(card), "Assign card")!.props.disabled).toBe(false);
    press(render(card), "Assign card");
    expect(api.mutateStaffCard).not.toHaveBeenCalled();
    press(render(card), "Assign the card");
    await vi.waitFor(() => expect(done).toHaveBeenCalledWith("Card change recorded."));
    expect(api.mutateStaffCard).toHaveBeenCalledWith("biz-1", "old-id", "assignment", { pageId: "page-2", expectedRevision: 7, reason: "Moved" });
  });

  it("asks before deactivating, and needs a reason", async () => {
    press(render(card), "Deactivate card");
    expect(button(render(card), "Deactivate card")!.props.disabled).toBe(true);
    writeReason(render(card), "Lost");
    press(render(card), "Deactivate card");
    await vi.waitFor(() => expect(api.mutateStaffCard).toHaveBeenCalledWith("biz-1", "old-id", "state", { state: "disabled", expectedRevision: 7, reason: "Lost" }));
  });

  it("replaces only an assigned active card, with an unused one", async () => {
    expect(button(render(unused), "Replace card")).toBeUndefined();
    hookValues = [];
    press(render(card), "Replace card");
    expect(button(render(card), "Replace")!.props.disabled).toBe(true);
    choose(render(card), "unused-id");
    writeReason(render(card), "Damaged card");
    press(render(card), "Replace");
    await vi.waitFor(() => expect(api.replaceStaffCard).toHaveBeenCalledWith("biz-1", "old-id", { replacementCardId: "unused-id", expectedRevision: 7, reason: "Damaged card" }));
  });

  it("offers nothing to change on a deactivated card", () => {
    const tree = render({ ...card, state: "disabled" });
    expect(tree.filter((item) => nameOf(item) === "Button").map(text)).toEqual(["Not now"]);
  });

  it("shortens the service's long card and batch codes, and leaves others alone", () => {
    const batch = "BATCH-F51E330EFE814BC19B3ECF4C2F5A973F";
    expect(shortCode(`${batch}-0007`)).toBe("F51E330E-0007");
    expect(shortCode(batch)).toBe("F51E330E");
    expect(shortCode("OLD-1")).toBe("OLD-1");
  });

  it("names pages, adding the address only when two share a name", () => {
    const page = (pageId: string, title: string, slug: string, archivedAt: string | null = null) => ({ pageId, title, slug, archivedAt }) as Parameters<typeof cardPages>[0][number];
    const list = [page("1", "Nile", "nile"), page("2", "Nile", "nile-zamalek"), page("3", "Old", "old", "2026-01-01")];
    expect(cardPages(list, "en", false).map((item) => item.label)).toEqual(["Nile · /nile", "Nile · /nile-zamalek"]);
    expect(cardPages(list, "en", true).at(-1)!.label).toBe("Old (archived)");
  });
});
