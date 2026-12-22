// Covers when the one-tap photo check (apps/owner/screens/onboarding/photo-check.tsx) brings its card on screen: also when photos added from a
// section row further down join the ones waiting, so the card on screen does not change (browser check 2026-12-22: it stayed above the screen).
// There is no DOM in these tests: React's effects are run here after each drawing, by their dependencies, over a card that is a plain box.
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { PhotoCheck, type CheckPhoto } from "@/apps/owner/screens/onboarding/photo-check";

const screen = vi.hoisted(() => ({
  scrollY: 0, scrolls: [] as number[], effects: [] as Array<{ run: () => unknown; deps: unknown[] }>,
  card: { isConnected: true, scrollIntoView: () => undefined, getBoundingClientRect: () => ({ top: 205 - screen.scrollY, bottom: 705 - screen.scrollY }) },
}));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useEffect: (run: () => unknown, deps: unknown[]) => { screen.effects.push({ run, deps }); },
    useRef: (initial: unknown) => ({ current: initial === null ? screen.card : initial }) };
});

const photo = (id: number): CheckPhoto => ({ id, file: new File(["x"], `IMG_${id}.jpg`), candidates: [{ id: "c", title: "Cheese Cake" }] });
let drawn: unknown[][] = [];
/** Draws the check and runs the effects whose dependencies changed, as React does for a card that stays on screen. */
function draw(checked: number, ids: number[]) {
  screen.effects = []; screen.scrolls = [];
  renderToStaticMarkup(<PhotoCheck t={copyFor("en")} photos={ids.map(photo)} checked={checked} busy={false} nameOf={() => ""} itemsFor={() => []} flavoursOf={() => []} onConfirm={() => undefined} onSkip={() => undefined} />);
  screen.effects.forEach((effect, index) => { if (!drawn[index] || effect.deps.some((value, at) => !Object.is(value, drawn[index]![at]))) effect.run(); });
  drawn = screen.effects.map((effect) => effect.deps);
  return screen.scrolls;
}

describe("one-tap photo check on the screen", () => {
  const g = globalThis as Record<string, unknown>;
  const saved = { window: g.window, document: g.document, ResizeObserver: g.ResizeObserver, createObjectURL: URL.createObjectURL };
  beforeAll(() => {
    g.window = { innerHeight: 844, scrollBy: ({ top }: { top: number }) => { screen.scrolls.push(top); screen.scrollY += top; } };
    g.document = { querySelector: () => ({ getBoundingClientRect: () => ({ top: 711 }) }) };
    g.ResizeObserver = undefined;
    URL.createObjectURL = undefined as unknown as typeof URL.createObjectURL;
  });
  afterAll(() => { URL.createObjectURL = saved.createObjectURL; Object.assign(g, { window: saved.window, document: saved.document, ResizeObserver: saved.ResizeObserver }); });

  it("brings the card back on screen when more photos join the ones waiting, and leaves the owner's scrolling alone otherwise", () => {
    drawn = []; screen.scrollY = 0;
    expect(draw(3, [4])).toEqual([197]);             // a new card is placed from its top
    screen.scrollY = 749;                             // the owner scrolls down to a section row
    expect(draw(3, [4])).toEqual([]);                 // the same list drawn again
    expect(draw(3, [4, 9])).toEqual([-552]);          // a photo added there waits behind this card
    screen.scrollY = 749;
    expect(draw(3, [4, 9])).toEqual([]);
  });
});
