// The photo picker at the plan's photo limit: a photo too many is refused as it is added, with the reason, and the file
// chooser does not open. There is no DOM in these tests: the picker runs over a small stand-in for React's state.
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ slots: [] as unknown[], index: 0, room: null as unknown, locale: "en" as "en" | "ar" }));
const uploadPhoto = vi.hoisted(() => vi.fn());
vi.mock("@/apps/owner/screens/live-editor/editors/photo-upload", () => ({ uploadPhoto }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const at = react.index++;
    if (!(at in react.slots)) react.slots[at] = initial;
    return [react.slots[at], (next: unknown) => { react.slots[at] = typeof next === "function" ? (next as (previous: unknown) => unknown)(react.slots[at]) : next; }];
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: () => undefined,
  useContext: () => react.room,
}));

import { ApiRequestError } from "@/apps/shared/api-client";
import { noRoomText, PhotoPicker, uploadFailureText } from "@/apps/owner/screens/live-editor/editors/photo-picker";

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
  walk(PhotoPicker({ ctx: { businessId: "b1", pageId: "p1", locale: react.locale }, label: "Photo", alt: "", slot: "catalog", look: "wide", windowCrop: false,
    image: { src: "", alt: "", mediaAssetId: "old", mediaContentType: "image/avif" }, onChange: () => undefined }));
  return found;
}
const status = () => draw().filter((element) => element.props.role === "status").map((element) => element.props.children);
const press = (element: Element) => (element.props.onClick as () => void)();
/** Opens the picker's panel and presses its file box. */
function upload() {
  press(draw().find((element) => element.props["aria-expanded"] === false)!);
  const preventDefault = vi.fn();
  (draw().find((element) => element.type === "input")!.props.onClick as (event: unknown) => void)({ preventDefault });
  return { preventDefault, said: status() };
}

beforeEach(() => { react.slots = []; react.room = null; react.locale = "en"; });
afterEach(() => { vi.unstubAllGlobals(); });

describe("the photo picker at the photo limit", () => {
  it("does not open the file chooser for a photo that would not fit, and says why", () => {
    const over = vi.fn(() => true);
    react.room = { limit: 120, over };
    const { preventDefault, said } = upload();
    expect(over).toHaveBeenCalledWith("old", null);
    expect(preventDefault).toHaveBeenCalled();
    expect(said).toEqual([noRoomText(120, "en")]);
  });

  it("says why in the app's language after it is switched", () => {
    react.room = { limit: 120, over: () => true };
    upload();
    react.locale = "ar";
    expect(status()).toEqual([noRoomText(120, "ar")]);
  });

  it("does the same with the Worker's refusal of an uploaded photo", async () => {
    vi.stubGlobal("createImageBitmap", async () => ({ close: () => undefined, width: 100, height: 100 }));
    const refusal = new ApiRequestError({ code: "image_count_limit_exceeded", message: "Too many photos." }, 409);
    uploadPhoto.mockRejectedValue(refusal);
    press(draw().find((element) => element.props["aria-expanded"] === false)!);
    const input = draw().find((element) => element.type === "input")!;
    (input.props.onChange as (event: unknown) => void)({ currentTarget: { files: [{ type: "image/png" }], value: "" } });
    await vi.waitFor(() => expect(draw().some((element) => element.props.onConfirm)).toBe(true));
    (draw().find((element) => element.props.onConfirm)!.props.onConfirm as (crop: unknown) => void)({ x: 0, y: 0, w: 1, h: 1 });
    await vi.waitFor(() => expect(status()).toEqual([uploadFailureText(refusal, "en")]));
    react.locale = "ar";
    expect(status()).toEqual([uploadFailureText(refusal, "ar")]);
  });

  it.each([["there is room", { limit: 120, over: () => false }], ["the screen knows no limit", null]])("opens it when %s", (_name, room) => {
    react.room = room;
    const { preventDefault, said } = upload();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(said).toEqual([]);
  });
});
