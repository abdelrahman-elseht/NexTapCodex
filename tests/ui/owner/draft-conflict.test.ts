// Guards the live editor's answer to a save that clashes with one made on another phone or tab (job 7: the other version
// replaced the owner's typing at once). Source checks only: the owner UI suites run without a DOM.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const hook = readFileSync("apps/owner/screens/live-editor/use-profile-draft.ts", "utf8");
const screen = readFileSync("apps/owner/screens/live-editor/live-editor-screen.tsx", "utf8");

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
