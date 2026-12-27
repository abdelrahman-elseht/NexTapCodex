// Moving and hiding parts from the real page: the order a press leads to, Undo, and what the preview reports.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ArrangeToast } from "@/apps/owner/screens/live-editor/arrange/arrange-bar";
import { arranged, contentKey, restored } from "@/apps/owner/screens/live-editor/arrange/arrange-model";
import type { LastMove } from "@/apps/owner/screens/live-editor/arrange/use-arrange";
import { parseBridgeMessage } from "@/apps/owner/screens/live-editor/bridge-messages";
import { orderedMovableIds } from "@/apps/owner/screens/live-editor/model-updates";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";

const page = { about: { body: "Hello" } } as unknown as ProfileModel;
const bands = (model: ProfileModel) => orderedMovableIds(model).slice(3, 7);

describe("moving a part past its neighbour on the page", () => {
  it("goes just before it upwards and just after it downwards", () => {
    expect(bands(page)).toEqual(["services", "top-picks", "reviews", "about"]);
    expect(bands(arranged(page, "about", "move-up", "reviews"))).toEqual(["services", "top-picks", "about", "reviews"]);
    expect(bands(arranged(page, "services", "move-down", "top-picks"))).toEqual(["top-picks", "services", "reviews", "about"]);
  });

  it("passes over parts the page does not draw", () => {
    // Reviews has nothing in it, so About's neighbour above is Top picks.
    expect(bands(arranged(page, "about", "move-up", "top-picks"))).toEqual(["services", "about", "top-picks", "reviews"]);
  });

  it("changes nothing without a neighbour or for a part that cannot move", () => {
    expect(arranged(page, "about", "move-up")).toBe(page);
    expect(arranged(page, "profile-hero", "hide")).toBe(page);
    expect(arranged(page, "about", "move-up", "about")).toBe(page);
  });

  it("hides and shows without touching what the parts hold", () => {
    const hidden = arranged(page, "about", "hide");
    expect(hidden.hiddenSections).toEqual(["about"]);
    expect(arranged(hidden, "about", "show").hiddenSections).toEqual([]);
    expect(contentKey(hidden)).toBe(contentKey(page));
    expect(contentKey(arranged(page, "about", "move-up", "reviews"))).toBe(contentKey(page));
    expect(contentKey({ ...page, about: { body: "Bye" } })).not.toBe(contentKey(page));
  });

  it("undoes back to lists that were not set at all", () => {
    const moved = arranged(arranged(page, "about", "move-up", "reviews"), "faq", "hide");
    expect(restored(moved, {})).toEqual(page);
    expect(restored(moved, { sectionOrder: ["faq"], hiddenSections: [] })).toMatchObject({ sectionOrder: ["faq"], hiddenSections: [] });
  });
});

describe("what the pressed page reports", () => {
  it("names the neighbour a move goes past, and the open tab", () => {
    expect(parseBridgeMessage({ type: "nextap-editor:section", section: "about", action: "move-up", past: "reviews" }))
      .toEqual({ type: "nextap-editor:section", section: "about", action: "move-up", past: "reviews" });
    expect(parseBridgeMessage({ type: "nextap-editor:panel", panel: "cart" })).toEqual({ type: "nextap-editor:panel", panel: "cart" });
    expect(parseBridgeMessage({ type: "nextap-editor:panel", panel: "admin" })).toBeNull();
  });
});

describe("the line over the pressed page", () => {
  const toast = (last: LastMove | null, status: "saved" | "error", locale: "en" | "ar" = "en") => renderToStaticMarkup(
    createElement(ArrangeToast, { locale, last, status, onUndo: () => undefined, onRetry: () => undefined }));

  it("says what the press did, with Undo once", () => {
    expect(toast(null, "saved")).toBe("");
    expect(toast({ section: "about", action: "move-up", undone: false }, "saved")).toContain("About moved up");
    expect(toast({ section: "about", action: "move-up", undone: false }, "saved")).toContain("Undo");
    expect(toast({ section: "about", action: "move-up", undone: true }, "saved")).not.toContain("<button");
  });

  it("keeps saying the page is not saved, also when a window's change failed", () => {
    expect(toast(null, "error")).toContain("Not saved yet");
    expect(toast(null, "error")).toContain("Try again");
    expect(toast(null, "error", "ar")).toContain("لم يُحفظ بعد");
  });
});
