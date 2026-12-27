// Guards the live editor's answer to a save that clashes with one made on another phone or tab (job 7: the other version
// replaced the owner's typing at once). Source checks only: the owner UI suites run without a DOM.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { QuestionScreen, type SaveState } from "@/apps/owner/screens/live-editor/question-screen/question-screen";

const hook = readFileSync("apps/owner/screens/live-editor/use-profile-draft.ts", "utf8");
const screen = readFileSync("apps/owner/screens/live-editor/live-editor-screen.tsx", "utf8");
const wifi = readFileSync("apps/owner/screens/live-editor/wifi/use-wifi.ts", "utf8");

const question = (locale: "en" | "ar", save: SaveState) => renderToStaticMarkup(createElement(QuestionScreen, {
  locale, testId: "question", title: "Wi-Fi", save, onDone: () => Promise.resolve(true), children: null,
}));

describe("live editor save clash", () => {
  it("keeps the owner's edit on screen until they choose, and only the photo-limit refusal reloads at once", () => {
    const branch = hook.slice(hook.indexOf("if (error instanceof OwnerConflictError)"), hook.indexOf("setStatus(\"error\");\n      setNotice(asError(error).message);"));
    const keep = branch.indexOf("setConflict({ mine: content, latest })");
    expect(keep).toBeGreaterThan(-1);
    expect(branch.indexOf("if (!overLimit)")).toBeLessThan(keep);
    expect(branch.slice(branch.indexOf("if (!overLimit)"), branch.indexOf("return false;", keep))).not.toContain("applyDraft(");
  });

  it("offers Keep my change (saved over the other version's revision) and Use the other version", () => {
    // Only this phone's own changes go on top of the other save (the merge itself: tests/unit/merge-draft.test.ts).
    expect(hook).toMatch(/const mine = content \?\? conflict\.mine;/);
    expect(hook).toMatch(/mergeDraft\(baseRef\.current, mine, theirs\)/);
    expect(hook).toMatch(/revisionRef\.current = conflict\.latest\.draftRevision;\s*return commit\(next\);/);
    expect(hook).toMatch(/applyDraft\(conflict\.latest\);\s*setConflict\(null\);/);
    expect(screen).toContain("draft.keepMine()");
    expect(screen).toContain("Keep my change");
    expect(screen).toContain("Use the other version");
  });
});

describe("Wi-Fi save clash", () => {
  const clash: SaveState = { status: "error", message: "Changed on another phone", onKeepMine: () => {}, onTakeLatest: () => {} };

  it("asks which version stays, in both languages, in place of Try again", () => {
    expect(question("en", clash)).toContain("Keep my change");
    expect(question("en", clash)).toContain("Use the other version");
    expect(question("en", clash)).not.toContain("Try again");
    expect(question("ar", clash)).toContain("احتفظ بتعديلي");
    expect(question("ar", clash)).toContain("استخدم النسخة الأخرى");
  });

  it("keeps an ordinary failed save on Try again only", () => {
    const failed = question("en", { status: "error", retry: () => {} });
    expect(failed).toContain("Try again");
    expect(failed).not.toContain("Keep my change");
  });

  it("holds what is typed until the choice, then lays this phone's changes on the other save", () => {
    const write = wifi.slice(wifi.indexOf("const write = useCallback"), wifi.indexOf("const saveNetwork"));
    expect(write.indexOf("if (clash.current)")).toBeLessThan(write.indexOf("await job()"));
    expect(wifi).toMatch(/mergeDraft\(base\.network, mine\.network, theirs\.network\)/);
    expect(wifi).toMatch(/mergeDraft\(base\.form!, mine\.form, theirs\.form\)/);
  });
});
