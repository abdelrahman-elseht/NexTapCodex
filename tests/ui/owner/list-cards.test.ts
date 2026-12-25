// Covers how a list screen of the page editor saves its cards by itself: a new card only once it has what it needs, then
// move, remove and Undo. Excludes drawing the screen, which needs a browser. There is no DOM: the hook runs over a small
// stand-in for React's state, redrawn after each action.
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({
  slots: [] as unknown[], index: 0,
  slot(initial: () => unknown): [number, unknown] {
    const at = react.index++;
    if (at >= react.slots.length) react.slots[at] = initial();
    return [at, react.slots[at]];
  },
}));
vi.mock("react", async (original) => ({
  ...await original<typeof React>(),
  useState: (initial: unknown) => {
    const [at, value] = react.slot(() => typeof initial === "function" ? (initial as () => unknown)() : initial);
    return [value, (next: unknown) => { react.slots[at] = next; }];
  },
  useRef: (initial: unknown) => react.slot(() => ({ current: initial }))[1],
  useEffect: () => undefined,
}));

import { useList } from "@/apps/owner/screens/live-editor/lists/use-list";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";

let model: ProfileModel;
let answers = true;
const update = vi.fn(async (change: (now: ProfileModel) => ProfileModel) => { model = change(model); return answers; });

function draw() {
  react.index = 0;
  return useList({ section: "faq", model, update, onSaved: () => undefined, locale: "en" });
}
const questions = () => model.faqs.map((faq) => faq.question);

beforeEach(() => {
  react.slots.length = 0;
  update.mockClear();
  answers = true;
  model = normalizeProfileModel({ faqs: [{ question: "One?", answer: "1" }, { question: "Two?", answer: "2" }] }, "ltr");
});

describe("a list screen's cards", () => {
  it("adds a new card only once it has what it needs, and Undo takes it away", async () => {
    draw().show("new");
    draw().type({ question: "Three?", answer: "" });
    expect(await draw().flush()).toBe(false);
    expect(update).not.toHaveBeenCalled();
    draw().type({ question: "Three?", answer: "3" });
    expect(await draw().flush()).toBe(true);
    expect(questions()).toEqual(["One?", "Two?", "Three?"]);
    expect(draw().last?.text).toBe("Added.");
    await draw().undo();
    expect(questions()).toEqual(["One?", "Two?"]);
  });

  it("puts a removed card back where it was", async () => {
    draw().show(0);
    draw().remove();
    expect(questions()).toEqual(["Two?"]);
    await draw().undo();
    expect(questions()).toEqual(["One?", "Two?"]);
  });

  it("moves a card and moves it back, with the open card following", async () => {
    draw().show(0);
    draw().move(1);
    expect(questions()).toEqual(["Two?", "One?"]);
    expect(draw().card?.index).toBe(1);
    await draw().undo();
    expect(questions()).toEqual(["One?", "Two?"]);
    expect(draw().card?.index).toBe(0);
  });

  it("sends a change again when the server did not take it", async () => {
    draw().show(0);
    draw().type({ question: "First?", answer: "1" });
    answers = false;
    expect(await draw().flush()).toBe(false);
    answers = true;
    expect(await draw().flush()).toBe(true);
    expect(update).toHaveBeenCalledTimes(2);
    expect(questions()).toEqual(["First?", "Two?"]);
  });
});
