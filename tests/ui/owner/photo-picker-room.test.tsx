// The photo picker at the plan's photo limit: a photo too many is refused as it is added, with the reason, and the file
// chooser does not open. There is no DOM in these tests: the picker runs over a small stand-in for React's state.
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ slots: [] as unknown[], index: 0, room: null as unknown }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const at = react.index++;
    if (!(at in react.slots)) react.slots[at] = initial;
    return [react.slots[at], (next: unknown) => { react.slots[at] = next; }];
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: () => undefined,
  useContext: () => react.room,
}));

import { noRoomText, PhotoPicker } from "@/apps/owner/screens/live-editor/editors/photo-picker";

type Element = ReactElement<Record<string, unknown>>;
function draw(): Element[] {
  react.index = 0;
  const found: Element[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== "object" || !("props" in node)) return;
    found.push(node as Element);
    Object.values((node as Element).props).forEach(walk);
  };
  walk(PhotoPicker({ ctx: { businessId: "b1", pageId: "p1", locale: "en" }, label: "Photo", alt: "", slot: "catalog", look: "wide",
    image: { src: "", alt: "", mediaAssetId: "old", mediaContentType: "image/avif" }, onChange: () => undefined }));
  return found;
}
const press = (element: Element) => (element.props.onClick as () => void)();
/** Opens the picker's panel and presses its file box. */
function upload() {
  press(draw().find((element) => element.props["aria-expanded"] === false)!);
  const preventDefault = vi.fn();
  (draw().find((element) => element.type === "input")!.props.onClick as (event: unknown) => void)({ preventDefault });
  return { preventDefault, said: draw().filter((element) => element.props.role === "status").map((element) => element.props.children) };
}

beforeEach(() => { react.slots = []; react.room = null; });

describe("the photo picker at the photo limit", () => {
  it("does not open the file chooser for a photo that would not fit, and says why", () => {
    const over = vi.fn(() => true);
    react.room = { limit: 65, over };
    const { preventDefault, said } = upload();
    expect(over).toHaveBeenCalledWith("old", null);
    expect(preventDefault).toHaveBeenCalled();
    expect(said).toEqual([noRoomText(65, "en")]);
  });

  it.each([["there is room", { limit: 65, over: () => false }], ["the screen knows no limit", null]])("opens it when %s", (_name, room) => {
    react.room = room;
    const { preventDefault, said } = upload();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(said).toEqual([]);
  });
});
