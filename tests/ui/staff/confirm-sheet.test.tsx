// Covers the question a one-press staff action asks: pressing its button twice sends the action once, and asking
// again sends it again. No DOM: the sheet runs over a stand-in for React's ref and effect.
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ ref: null as { current: unknown } | null }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useRef: (initial: unknown) => react.ref ??= { current: initial },
  useEffect: (effect: () => void) => effect(),
}));

import { ConfirmSheet } from "@/apps/staff/features/screens/confirm-sheet";

type Element = ReactElement<Record<string, unknown>>;
const inside = (node: unknown): Element[] => Array.isArray(node) ? node.flatMap(inside)
  : node && typeof node === "object" && "props" in node ? [node as Element, ...inside((node as Element).props.children)] : [];
function press(open: boolean, onConfirm: () => void) {
  const drawn = inside(ConfirmSheet({ open, title: "Point this card?", children: null, confirm: "Assign the card", locale: "en", onConfirm, onClose: () => undefined }));
  return drawn.find((element) => element.props.children === "Assign the card")!.props.onClick as () => void;
}

beforeEach(() => { react.ref = null; });

describe("the question before a one-press staff action", () => {
  it("sends the action once however often its button is pressed, and again when asked again", () => {
    const onConfirm = vi.fn();
    const button = press(true, onConfirm);
    button(); button();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    press(false, onConfirm);
    press(true, onConfirm)();
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });
});
