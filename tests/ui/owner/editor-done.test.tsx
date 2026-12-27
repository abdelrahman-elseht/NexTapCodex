// Covers Done in the page editor's windows: an invalid box keeps the window open, Done waits for the save with one press
// at a time, a failed save stays with the typed text and the reason, and a late answer leaves a newer window alone.
// Excludes saving itself (live-editor-save-queue.test.ts) and layout, motion and focus order, which need a browser. There
// is no DOM in these tests: the screen and its footer run over a small stand-in for React's state.
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({
  slots: new Map<string, unknown>(), path: "", index: 0,
  slot<T>(initial: () => T): [string, T] {
    const key = `${react.path}#${react.index++}`;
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
  useEffect: () => undefined,
  // No router around the screen here; leaving it is tested in leave-guard.test.ts.
  useContext: () => null,
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}));

const draft = vi.hoisted(() => ({
  model: null as unknown, commit: vi.fn(), keepMine: vi.fn(), takeLatest: vi.fn(), conflict: false,
  lastFailure: () => "No internet. Your change is not saved.",
}));
vi.mock("@/apps/owner/screens/live-editor/use-profile-draft", () => ({
  useProfileDraft: () => ({ ...draft, draft: null, loading: false, loadError: null, status: "idle", notice: "", liveUrl: null, publishing: false, publishState: "idle", publishIssue: null }),
}));
vi.mock("@/apps/owner/screens/live-editor/order-times-notice", () => ({ useOrderTimesNotice: () => ({ checking: false, sheet: null, guard: vi.fn() }) }));
vi.mock("@/apps/owner/publish-feedback", async (original) => ({ ...await original<typeof import("@/apps/owner/publish-feedback")>(), useSlowPublish: () => false }));

import LiveEditor from "@/apps/owner/screens/live-editor/live-editor-screen";
import { EditorFooter, stopAtInvalid } from "@/apps/owner/screens/live-editor/editors/editor-footer";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";

type Element = ReactElement<Record<string, unknown>>;
const OWN = new Set(["LiveEditor", "EditorFooter"]);

function draw(root: ReactNode, expand = OWN): Element[] {
  const found: Element[] = [];
  const walk = (node: unknown, path: string) => {
    if (Array.isArray(node)) { node.forEach((child, at) => walk(child, `${path}.${(child as Element | null)?.key ?? at}`)); return; }
    if (!node || typeof node !== "object" || !("props" in node)) return;
    const element = node as Element;
    if (typeof element.type === "function" && expand.has(element.type.name)) {
      react.path = `${path}/${element.type.name}:${element.key ?? ""}`; react.index = 0;
      walk((element.type as (props: unknown) => ReactNode)(element.props), react.path);
      return;
    }
    found.push(element);
    Object.entries(element.props).forEach(([name, value]) => walk(value, `${path}.${name}`));
  };
  walk(root, "");
  return found;
}
const named = (all: Element[], name: string) => all.find((element) => typeof element.type === "function" && element.type.name === name);
const words = (node: unknown): string => typeof node === "string" ? node
  : Array.isArray(node) ? node.map(words).join("")
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children) : "";

/** The screen as drawn now; its footer is left unopened so its props can be read. */
const screen = () => draw(<LiveEditor businessId="b" pageId="p" locale="en" onToggleLocale={() => undefined} />, new Set(["LiveEditor"]));
const dialog = () => named(screen(), "MorphDialog");
const footer = () => named(screen(), "EditorFooter")!.props as { onDone: () => Promise<boolean>; onCancel: () => void; failure?: { message: string; choices?: Array<{ label: string; onPress: () => unknown }> } | null };
const editing = () => named(screen(), "SectionEditor")?.props as { model: ProfileModel; onChange: (next: ProfileModel) => void } | undefined;
const tap = (section: string, item: number | null = null) => (screen().find((element) => element.props.onMessage && element.props.hidden === false)!.props.onMessage as (message: unknown) => void)(
  { type: "nextap-editor:select", section, item, action: "edit", context: null, rect: { x: 0, y: 0, width: 0, height: 0 } });
/** A save that answers when the test says. */
function slowSave() {
  let answer!: (saved: boolean) => void;
  draft.commit.mockImplementationOnce(() => new Promise<boolean>((done) => { answer = done; }));
  return (saved: boolean) => answer(saved);
}
const settle = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => {
  react.slots.clear();
  draft.commit.mockReset();
  draft.conflict = false;
  draft.model = normalizeProfileModel({ update: { label: "Today", message: "Old" } }, "ltr");
});

describe("A press on the Wi-Fi part of the page", () => {
  const pressWifi = (access?: ReadonlySet<string>) => {
    const drawn = () => draw(<LiveEditor businessId="b" pageId="p" locale="en" onToggleLocale={() => undefined} {...(access ? { access } : {})} />, new Set(["LiveEditor"]));
    (drawn().find((element) => element.props.onMessage && element.props.hidden === false)!.props.onMessage as (message: unknown) => void)(
      { type: "nextap-editor:select", section: "wifi", item: null, action: "edit", context: null, rect: { x: 0, y: 0, width: 0, height: 0 } });
    return drawn();
  };

  it("opens Wi-Fi setup for the owner", () => {
    expect(named(pressWifi(), "WifiScreen")).toBeDefined();
  });

  it("does nothing for a team member, whom the screen refuses", () => {
    const after = pressWifi(new Set(["page:read", "page:edit", "page:publish", "leads:read"]));
    expect(named(after, "WifiScreen")).toBeUndefined();
    expect(named(after, "MorphDialog")?.props.open).toBeFalsy();
  });
});

describe("Done in a page editor window", () => {
  /** Types in the open window, and draws again as React would. */
  const retype = (body: string) => { const now = editing()!; now.onChange({ ...now.model, update: { ...now.model.update!, message: body } }); screen(); };

  it("keeps the window until the save answers, then closes it", async () => {
    tap("opening-hours"); retype("New");
    const answer = slowSave();
    const done = footer().onDone();
    expect(dialog()!.props.open).toBe(true);
    answer(true);
    await expect(done).resolves.toBe(true);
    expect(dialog()!.props.open).toBe(false);
  });

  it("stays with the typed text and the reason when the save fails, and closes on the next try", async () => {
    tap("opening-hours"); retype("New");
    draft.commit.mockResolvedValueOnce(false);
    await footer().onDone();
    expect(dialog()!.props.open).toBe(true);
    expect(editing()!.model.update!.message).toBe("New");
    expect(footer().failure?.message).toBe("No internet. Your change is not saved.");
    expect(footer().failure?.choices).toBeUndefined();
    draft.commit.mockResolvedValueOnce(true);
    await footer().onDone();
    expect(dialog()!.props.open).toBe(false);
  });

  it("asks which version to keep when the page was saved elsewhere", async () => {
    tap("opening-hours"); retype("Mine");
    draft.commit.mockImplementationOnce(async () => { draft.conflict = true; return false; });
    await footer().onDone();
    expect(footer().failure?.choices?.map((choice) => choice.label)).toEqual(["Keep my change", "Use the other version"]);
    retype("Mine, fixed");
    draft.keepMine.mockResolvedValueOnce(true);
    await footer().failure!.choices![0]!.onPress();
    expect(draft.keepMine).toHaveBeenLastCalledWith(expect.objectContaining({ update: expect.objectContaining({ message: "Mine, fixed" }) }));
    expect(dialog()!.props.open).toBe(false);
  });

  it("opens the numbers and links screen for a tap on a link, with no window", () => {
    tap("social-links", 0);
    expect(dialog()).toBeUndefined();
    expect(named(screen(), "ContactScreen")).toBeDefined();
  });

  it("opens Today's news as its own screen, with no window", () => {
    tap("update");
    expect(dialog()).toBeUndefined();
    expect(named(screen(), "NewsScreen")).toBeDefined();
  });

  it("leaves a window opened meanwhile alone when a closed one's save answers", async () => {
    tap("opening-hours"); retype("Changed");
    const answer = slowSave();
    const done = footer().onDone();
    footer().onCancel();
    expect(dialog()!.props.open).toBe(false);
    tap("opening-hours"); retype("Typed in the second window");
    answer(true);
    await done;
    expect(dialog()!.props.open).toBe(true);
    expect(editing()!.model.update!.message).toBe("Typed in the second window");
  });

  it("keeps what was typed while the save ran", async () => {
    tap("opening-hours"); retype("Changed");
    const answer = slowSave();
    const done = footer().onDone();
    retype("Typed during the save");
    answer(true);
    await done;
    expect(dialog()!.props.open).toBe(true);
  });
});

describe("the window's footer", () => {
  const onDone = vi.fn();
  const onCancel = vi.fn();
  const buttons = () => draw(<EditorFooter locale="en" error={null} canDelete onCancel={onCancel} onDone={onDone} onDelete={() => undefined} />).filter((element) => typeof element.props.onClick === "function");
  const button = (label: string) => buttons().find((element) => words(element) === label)!;
  /** A click on the button, in a window that does or does not hold a box marked invalid. */
  const press = (element: Element, invalid: { focus: () => void; hasAttribute: (name: string) => boolean } | null = null) =>
    (element.props.onClick as (event: unknown) => void)({ currentTarget: { closest: () => ({ querySelector: () => invalid }) } });

  beforeEach(() => { onDone.mockReset(); });

  it("shows that it is saving and takes one press, with Cancel still free", async () => {
    let answer!: (saved: boolean) => void;
    onDone.mockReturnValue(new Promise<boolean>((done) => { answer = done; }));
    press(button("Done"));
    const saving = button("Saving…");
    expect(saving.props.disabled).toBe(true);
    expect(button("Delete").props.disabled).toBe(true);
    expect(button("Cancel").props.disabled).toBeUndefined();
    press(saving);
    expect(onDone).toHaveBeenCalledTimes(1);
    answer(false);
    await settle();
    expect(button("Done").props.disabled).toBe(false);
  });

  it("does not save while a box holds no number, and goes to that box", () => {
    const focus = vi.fn();
    press(button("Done"), { focus, hasAttribute: () => false });
    expect(onDone).not.toHaveBeenCalled();
    expect(focus).toHaveBeenCalled();
  });

  it("finds nothing to stop at in a window with no marked box", () => {
    expect(stopAtInvalid({ querySelector: () => null } as unknown as HTMLElement)).toBe(false);
  });
});
