import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { setupCopy } from "@/apps/owner/screens/setup/copy";
import { advance, headerCount, nextPart, openAt, partsFor, rebased, screensFor, skip, START, type SetupPlan } from "@/apps/owner/screens/setup/flow";
import { SetupCardBody } from "@/apps/owner/screens/setup/home-card";
import { screens } from "@/apps/owner/screens/setup/screens";
import { planOf, setupSnapshot } from "@/apps/owner/screens/setup/use-setup";
import { setupCardIsDue, setupOpensItself } from "@/apps/owner/screens/onboarding/home-cards";
import { positionFromOld } from "@/apps/owner/screens/setup/from-old";
import { progressPatch, snapshotOf } from "@/apps/owner/screens/onboarding/progress-save";
import { normalizeProgress } from "@/apps/owner/screens/onboarding/types";
import { SETUP_SCREENS } from "@/workers/phase1-foundation/src/domain/setup-screens";

const top: SetupPlan = planOf({});
const tier1 = planOf({ catalog: false, cart: false, offers: false, loyalty: false, cashierRing: false, staffExtras: false, waiterScan: false });
const tier2 = planOf({ loyalty: false, cashierRing: false, staffExtras: false });

describe("new setup: walking the screens", () => {
  it("shows a plan only its own parts and screens", () => {
    expect(partsFor(top)).toEqual(["page", "menu", "orders"]);
    expect(partsFor(tier1)).toEqual(["page"]);
    expect(screensFor(tier2)).not.toContain("stamps");
    expect(screensFor(tier2)).toContain("offers");
    expect(screensFor(top)).toEqual([...SETUP_SCREENS]);
    for (const id of SETUP_SCREENS) expect(screens[id], id).toBeDefined();
  });

  it("counts the header as the drawings do", () => {
    expect(headerCount("hours", top)).toMatchObject({ part: "page", index: 3, total: 9 });
    expect(headerCount("page-ready", top)).toMatchObject({ partNumber: 1, parts: 3, index: 9, total: 9 });
    expect(headerCount("flavours", top)).toMatchObject({ part: "menu", index: 2, total: 6 });
    expect(headerCount("people", top)).toMatchObject({ part: "orders", index: 7, total: 7 });
    expect(headerCount("people", tier2)).toMatchObject({ index: 6, total: 6 });
  });

  it("keeps what was skipped, and passes a part when its checkpoint is left", () => {
    const skipped = skip({ at: "hours", passed: [], later: [] }, top);
    expect(skipped).toEqual({ at: "reach", passed: [], later: ["hours"] });
    expect(advance({ ...skipped, at: "hours" }, top)).toEqual({ at: "reach", passed: [], later: [] });
    expect(advance({ at: "page-ready", passed: [], later: [] }, top)).toEqual({ at: "sections", passed: ["page"], later: [] });
    expect(advance({ at: "page-ready", passed: [], later: [] }, tier1)).toEqual({ at: "page-ready", passed: ["page"], later: [] });
  });

  it("goes to the newer screen when another page saved first, and keeps what either passed", () => {
    expect(rebased({ at: "sections", passed: ["page"], later: ["cafe"] }, { at: "hours", passed: [], later: ["look"] })).toEqual({ at: "hours", passed: ["page"], later: ["look"] });
  });

  it("opens where the owner stopped, also after the plan changed", () => {
    expect(openAt(undefined, top)).toEqual(START);
    expect(openAt({ at: "prices", passed: ["page"], later: [] }, top).at).toBe("prices");
    expect(openAt({ at: "stamps", passed: ["page", "menu"], later: [] }, tier2).at).toBe("people");
    expect(openAt({ at: "page-ready", passed: ["page"], later: [] }, top).at).toBe("sections");
    expect(openAt({ at: "bill", passed: ["page"], later: [] }, tier1).at).toBe("page-ready");
  });
});

describe("new setup: saving and Home", () => {
  const saved = normalizeProgress({ step: "welcome", resume: { template: "classic" } });
  const position = { at: "hours" as const, passed: [], later: ["look" as const] };

  it("saves only the position and what changed, keeping the rest of the view", () => {
    const next = setupSnapshot(saved, position, saved.fields, false);
    expect(progressPatch(snapshotOf(saved), next)).toEqual({ merge: true, resume: { template: "classic", setup: position } });
    expect(progressPatch(next, setupSnapshot(saved, position, saved.fields, true))).toEqual({ merge: true, step: "done" });
  });

  it("opens by itself only for a page neither begun in it nor live, and then offers its card", () => {
    const fresh = normalizeProgress({ step: "welcome" });
    expect([setupOpensItself(fresh), setupCardIsDue(fresh)]).toEqual([true, false]);
    const part = normalizeProgress({ step: "welcome", resume: { setup: position } });
    expect([setupOpensItself(part), setupCardIsDue(part)]).toEqual([false, true]);
    const done = normalizeProgress({ step: "done", completedAt: "2026-12-26T10:00:00Z", resume: { setup: position } });
    expect([setupOpensItself(done), setupCardIsDue(done)]).toEqual([false, false]);
    expect(setupOpensItself(null)).toBe(false);
  });

  it("carries on someone part way through the earlier setup, live or not, and leaves other live pages alone", () => {
    const unpublished = normalizeProgress({ step: "media" });
    expect([setupOpensItself(unpublished), setupCardIsDue(unpublished)]).toEqual([true, false]);
    expect(setupCardIsDue(normalizeProgress({ step: "media", published: true }))).toBe(true);
    expect(setupCardIsDue(normalizeProgress({ step: "welcome", published: true }))).toBe(false);
    expect(setupOpensItself(normalizeProgress({ step: "welcome", published: true }))).toBe(false);
  });

  it("reads the earlier setup's step as a screen here, and never ticks what was not asked or was skipped", () => {
    expect(positionFromOld(normalizeProgress({ step: "welcome" }))).toBeUndefined();
    const page = positionFromOld(normalizeProgress({ step: "page", resume: { screen: "hours", unfinished: ["name"] } }))!;
    expect(page).toEqual({ at: "look", passed: [], later: ["cafe"] });
    const media = positionFromOld(normalizeProgress({ step: "media", skipped: ["services"] }))!;
    expect(media.at).toBe("photos");
    expect(media.passed).toEqual(["page"]);
    // never asked before (voice, flavours, choices come later there) or skipped there
    expect(media.later).toEqual(["voice", "services", "questions", "place", "words", "flavours", "choices"]);
    expect(positionFromOld(normalizeProgress({ step: "publish" }))!.passed).toEqual(["page", "menu"]);
    expect(positionFromOld(normalizeProgress({ step: "done", completedAt: "2026-12-20T00:00:00Z" }))).toEqual({ at: "orders-ready", passed: ["page", "menu", "orders"], later: [] });
    // a plan with only the page part still opens on a screen it has
    expect(openAt(positionFromOld(normalizeProgress({ step: "publish" })), tier1).at).toBe("page-ready");
  });

  it("says what comes next, in both languages", () => {
    const card = (locale: "en" | "ar", passed: Array<"page" | "menu" | "orders">) => renderToStaticMarkup(
      <MemoryRouter><SetupCardBody locale={locale} plan={top} position={{ at: "sections", passed, later: [] }} href="/x" /></MemoryRouter>);
    expect(card("en", ["page"])).toContain("Next: your menu.");
    expect(card("en", ["page"]).match(/data-bar="on"/g)).toHaveLength(1);
    expect(card("ar", ["page"])).toContain(setupCopy("ar").card.next.menu);
    expect(card("en", ["page", "menu", "orders"])).toContain("publish your page");
    expect(nextPart({ at: "orders-ready", passed: ["page", "menu", "orders"], later: [] }, top)).toBeNull();
  });
});
