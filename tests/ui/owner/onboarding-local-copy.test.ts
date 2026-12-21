import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosaver } from "@/apps/owner/autosave";
import { createLocalCopyWriter, LOCAL_COPY_DELAY_MS, readLocalCopy, usableLocalCopy } from "@/apps/owner/screens/onboarding/local-copy";
import { savesOnStepChange } from "@/apps/owner/screens/onboarding/use-onboarding";
// The wizard saves to the Worker only on a step change and on leaving; between those it keeps a local copy, brought back only when it was made
// from what the server still holds (owner decision 2026-12-21: far fewer Worker requests, nothing lost).

const memoryStore = () => { const items = new Map<string, string>(); return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); }, removeItem: (key: string) => { items.delete(key); } }; };
const progress = { step: "page", fields: {}, skipped: [], resume: {} };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("wizard local copy", () => {
  it("never saves on a timer when the delay is null: only a flush sends", async () => {
    const sent: number[] = [];
    const saver = createAutosaver<number>({ delayMs: null, save: async (value) => { sent.push(value); return true; } });
    saver.baseline(0);
    saver.change(1);
    saver.change(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toEqual([]);
    await saver.flush();
    expect(sent).toEqual([2]);
  });

  it("writes once the owner pauses, not on every change", async () => {
    const store = memoryStore();
    const setItem = vi.spyOn(store, "setItem");
    const writer = createLocalCopyWriter(store, "b", "p");
    for (const name of ["G", "Gr", "Gri", "Grif"]) writer.change({ baseRevision: 4, baseProgress: "{}", model: { businessName: name }, progress, name: "" });
    expect(setItem).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(LOCAL_COPY_DELAY_MS);
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(readLocalCopy<{ businessName: string }, typeof progress>(store, "b", "p")?.model.businessName).toBe("Grif");
    writer.change({ baseRevision: 4, baseProgress: "{}", model: { businessName: "Griffin" }, progress, name: "" });
    writer.flush(); // leaving the page writes at once
    expect(readLocalCopy<{ businessName: string }, typeof progress>(store, "b", "p")?.model.businessName).toBe("Griffin");
    writer.clear();
    expect(store.items.size).toBe(0);
  });

  it("brings a copy back only when the server still holds its base revision and progress and the copy holds more", () => {
    const server = { revision: 4, model: { businessName: "Old" }, progress, name: "Ali" };
    const base = { baseRevision: 4, baseProgress: JSON.stringify(progress), model: { businessName: "New" }, progress, name: "Ali", savedAt: "now" };
    // stable JSON sorts keys; this progress has them sorted already
    expect(usableLocalCopy({ ...base, baseProgress: JSON.stringify({ fields: {}, resume: {}, skipped: [], step: "page" }) }, server)?.model.businessName).toBe("New");
    expect(usableLocalCopy({ ...base, baseRevision: 3 }, server)).toBeNull(); // the server saved since (another phone, or this one)
    expect(usableLocalCopy({ ...base, baseProgress: "{\"step\":\"quick\"}" }, server)).toBeNull(); // the progress moved on the server
    expect(usableLocalCopy({ ...base, baseProgress: JSON.stringify({ fields: {}, resume: {}, skipped: [], step: "page" }), model: { businessName: "Old" } }, server)).toBeNull(); // nothing new
    expect(usableLocalCopy(null, server)).toBeNull();
  });

  it("reads nothing from a broken or missing store", () => {
    const store = memoryStore();
    store.items.set("nextap.setup.b.p", "{not json");
    expect(readLocalCopy(store, "b", "p")).toBeNull();
    expect(readLocalCopy(null, "b", "p")).toBeNull();
  });

  it("saves at once only when a step change leaves a part of the wizard, and on publish and done", () => {
    expect(savesOnStepChange("welcome", "page")).toBe(true);
    expect(savesOnStepChange("page", "quick")).toBe(false); // the local copy holds it; the home check's preview saves before it loads
    expect(savesOnStepChange("services", "home_check")).toBe(false);
    expect(savesOnStepChange("home_check", "menu")).toBe(true);
    expect(savesOnStepChange("media", "catalog_check")).toBe(false);
    expect(savesOnStepChange("offers", "cart")).toBe(true);
    expect(savesOnStepChange("cart", "final_check")).toBe(true);
    expect(savesOnStepChange("final_check", "publish")).toBe(true);
    expect(savesOnStepChange("publish", "done")).toBe(true);
  });
});
