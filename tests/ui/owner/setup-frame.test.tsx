import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { setupCopy } from "@/apps/owner/screens/setup/copy";
import { advance, headerCount, nextPart, openAt, partsFor, rebased, screensFor, skip, START, type SetupPlan } from "@/apps/owner/screens/setup/flow";
import { SetupCardBody } from "@/apps/owner/screens/setup/home-card";
import { screens } from "@/apps/owner/screens/setup/screens";
import { planOf, setupSnapshot } from "@/apps/owner/screens/setup/use-setup";
import { resumeCardIsDue, setupCardIsDue, wizardIsDue } from "@/apps/owner/screens/onboarding/home-cards";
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

  it("shows nothing of this setup on Home while it is unfinished: today's behaves as before", () => {
    const part = normalizeProgress({ step: "welcome", resume: { setup: position } });
    expect([wizardIsDue(part), resumeCardIsDue(part), setupCardIsDue(part)]).toEqual([true, false, false]);
  });

  it("once live, offers this setup to someone part way through it, and never opens today's over it", () => {
    const part = normalizeProgress({ step: "welcome", resume: { setup: position } });
    expect([wizardIsDue(part, true), resumeCardIsDue(part, true), setupCardIsDue(part, true)]).toEqual([false, false, true]);
    expect(setupCardIsDue(normalizeProgress({ step: "done", completedAt: "2026-12-26T10:00:00Z", resume: { setup: position } }), true)).toBe(false);
    expect(setupCardIsDue(saved, true)).toBe(false);
    expect(wizardIsDue(saved, true)).toBe(true);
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
