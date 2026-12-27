// Covers the setup wizard's low-cost auto-save: the debounce (one request for several edits), the stable-text compare (an unchanged value sends nothing), the partial progress body (only
// what changed), the flush on a step change, a hidden tab and pagehide (keepalive, under 64 KB), and a 409 that reloads the section instead of overwriting it.
// The owner UI suites run without a DOM, so the saver and the page-leave binding are tested directly and the hooks are checked as source.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ownerPut } from "@/apps/owner/api";
import { bindFlushOnLeave, createAutosaver, keepaliveFits, stableJson } from "@/apps/owner/autosave";
import type { ProgressSnapshot } from "@/apps/owner/screens/onboarding/api";
import { createProgressSaver, progressPatch, snapshotOf } from "@/apps/owner/screens/onboarding/progress-save";
import { emptyStatuses, normalizeProgress, type Progress } from "@/apps/owner/screens/onboarding/types";

const snapshot = (change: Partial<ProgressSnapshot> = {}): ProgressSnapshot => ({ step: "page", fields: emptyStatuses(), skipped: [], resume: {}, ...change });
const withFields = (fields: Partial<ProgressSnapshot["fields"]>) => snapshot({ fields: { ...emptyStatuses(), ...fields } });
type Call = { method: string; url: string; body: unknown; keepalive: boolean };

describe("auto-save", () => {
  const calls: Call[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  /** `answer` decides each request's reply; the default takes every save. */
  const stubFetch = (answer: (call: Call) => Response = () => json({})) => {
    calls.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call = { method: init?.method ?? "GET", url: String(input).replace(/^.*\/pages\/p1/, ""), body: init?.body ? JSON.parse(String(init.body)) : null, keepalive: init?.keepalive === true };
      calls.push(call);
      return answer(call);
    }));
  };
  const puts = () => calls.filter((call) => call.method === "PUT");
  const saver = (onReload: (latest: Progress) => void = () => undefined) => {
    const progressSaver = createProgressSaver({ businessId: "b1", pageId: "p1", onReload });
    progressSaver.baseline(snapshot());
    return progressSaver;
  };

  beforeEach(() => { vi.useFakeTimers(); stubFetch(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("coalesces several edits into one request sent 2 s after the last change, carrying only what changed", async () => {
    const progressSaver = saver();
    progressSaver.change(withFields({ nameEn: "unsure" }));
    await vi.advanceTimersByTimeAsync(1500);
    progressSaver.change(withFields({ nameEn: "ok" }));
    await vi.advanceTimersByTimeAsync(1500);
    progressSaver.change(withFields({ nameEn: "ok", area: "ok" }));
    await vi.advanceTimersByTimeAsync(1999);
    expect(puts()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(puts()).toHaveLength(1);
    expect(puts()[0]).toEqual({ method: "PUT", url: "/onboarding/progress", body: { merge: true, fields: { nameEn: "ok", area: "ok" } }, keepalive: false });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(puts()).toHaveLength(1);
  });

  it("sends nothing for an unchanged value: the same content in another key order, an edit undone before the wait ends, or a value already saved", async () => {
    const progressSaver = saver();
    progressSaver.change({ skipped: [], fields: emptyStatuses(), step: "page", resume: {} });
    progressSaver.change(withFields({ phone: "ok" }));
    await vi.advanceTimersByTimeAsync(1000);
    progressSaver.change(snapshot());
    await vi.advanceTimersByTimeAsync(5000);
    await progressSaver.flush();
    expect(calls).toHaveLength(0);
    progressSaver.change(withFields({ phone: "ok" }));
    await vi.advanceTimersByTimeAsync(2000);
    expect(puts()).toHaveLength(1);
    progressSaver.change(withFields({ phone: "ok" }));
    await progressSaver.flush();
    await vi.advanceTimersByTimeAsync(5000);
    expect(puts()).toHaveLength(1);
    expect(stableJson({ b: 1, a: { d: 1, c: [{ y: 1, x: 2 }] } })).toBe(stableJson({ a: { c: [{ x: 2, y: 1 }], d: 1 }, b: 1 }));
  });

  it("sends the step, the skipped list and field changes as separate parts of one body, and a list in another order is not a change", () => {
    const saved = snapshot({ skipped: ["menu", "media"] });
    expect(progressPatch(saved, snapshot({ skipped: ["media", "menu", "media"] }))).toBeNull();
    expect(progressPatch(saved, snapshot({ step: "quick", skipped: ["media"] }))).toEqual({ merge: true, step: "quick", skipped: ["media"] });
    expect(progressPatch(saved, snapshot({ skipped: ["menu", "media"], fields: { ...emptyStatuses(), hours: "unsure" } }))).toEqual({ merge: true, fields: { hours: "unsure" } });
    expect(snapshotOf(normalizeProgress({ step: "done" })).step).toBe("publish");
  });

  it("flushes at once on a step change, in one request with everything waiting, and the wait that was left sends nothing more", async () => {
    const progressSaver = saver();
    progressSaver.change(withFields({ nameAr: "ok" }));
    progressSaver.change({ ...withFields({ nameAr: "ok" }), step: "quick", skipped: ["services"] });
    await progressSaver.flush();
    expect(puts()).toHaveLength(1);
    expect(puts()[0]!.body).toEqual({ merge: true, step: "quick", fields: { nameAr: "ok" }, skipped: ["services"] });
    expect(puts()[0]!.keepalive).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(puts()).toHaveLength(1);
  });

  it("flushes on a hidden tab and on pagehide with keepalive, and once more when the screen leaves, but not when the tab turns visible", async () => {
    const listeners = new Map<string, () => void>();
    const target = (extra: object = {}) => ({ ...extra, addEventListener: (type: string, listener: () => void) => { listeners.set(type, listener); }, removeEventListener: (type: string) => { listeners.delete(type); } });
    const document = target({ visibilityState: "visible" }) as ReturnType<typeof target> & { visibilityState: string };
    const progressSaver = saver();
    const unbind = bindFlushOnLeave({ document, window: target() }, () => { void progressSaver.flush(true); });

    progressSaver.change(withFields({ nameEn: "ok" }));
    listeners.get("visibilitychange")!();
    expect(calls).toHaveLength(0);
    document.visibilityState = "hidden";
    listeners.get("visibilitychange")!();
    // the request starts within this same task (after a few microtasks, so page-leave saves made together leave as one keepalive batch): a closing page gets no later turn
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(puts()).toHaveLength(1);
    expect(puts()[0]).toMatchObject({ keepalive: true, body: { merge: true, fields: { nameEn: "ok" } } });

    await vi.advanceTimersByTimeAsync(0);
    progressSaver.change(withFields({ nameEn: "ok", phone: "unsure" }));
    listeners.get("pagehide")!();
    await vi.advanceTimersByTimeAsync(0);
    expect(puts()).toHaveLength(2);
    expect(puts()[1]).toMatchObject({ keepalive: true, body: { merge: true, fields: { phone: "unsure" } } });

    await vi.advanceTimersByTimeAsync(0);
    progressSaver.change(withFields({ nameEn: "ok", phone: "unsure", area: "ok" }));
    unbind();
    await vi.advanceTimersByTimeAsync(0);
    expect(puts()).toHaveLength(3);
    expect(listeners.size).toBe(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(puts()[2]).toMatchObject({ keepalive: true, body: { merge: true, fields: { area: "ok" } } });
  });

  it("sends keepalive only for a body under 64 KB", async () => {
    expect(keepaliveFits("x".repeat(1000))).toBe(true);
    expect(keepaliveFits("x".repeat(70_000))).toBe(false);
    expect(keepaliveFits("é".repeat(40_000))).toBe(false); // bytes, not characters
    await ownerPut("b1", "p1", "/sections/profile-view", { content: "x" }, { keepalive: true });
    await ownerPut("b1", "p1", "/sections/profile-view", { content: "x" });
    expect(calls.map((call) => call.keepalive)).toEqual([true, false]);
  });

  it("answers a 409 by reloading the saved progress and keeps the server's values: the unsaved change is dropped and never retried over it", async () => {
    const serverSide = { step: "quick", fields: { nameEn: "unsure" }, skipped: ["menu"], aiAvailable: false, completedAt: null, published: false, templateChosen: false };
    stubFetch((call) => (call.method === "PUT" ? json({ error: "revision_conflict" }, 409) : json(serverSide)));
    let reloaded: Progress | null = null;
    const progressSaver = createProgressSaver({ businessId: "b1", pageId: "p1", onReload: (latest) => { reloaded = latest; progressSaver.reset(snapshotOf(latest)); } });
    progressSaver.baseline(snapshot());
    progressSaver.change(withFields({ nameEn: "ok" }));
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls.map((call) => call.method)).toEqual(["PUT", "GET"]);
    expect(reloaded).toMatchObject({ step: "quick", skipped: ["menu"], fields: { nameEn: "unsure" } });
    await vi.advanceTimersByTimeAsync(20_000);
    await progressSaver.flush();
    expect(calls).toHaveLength(2);
    // the server's version is now the one compared with: setting it again is not a change, and a new edit is sent as a change from it
    progressSaver.change(snapshotOf(reloaded!));
    await progressSaver.flush();
    expect(calls).toHaveLength(2);
    progressSaver.change({ ...snapshotOf(reloaded!), step: "services" });
    await progressSaver.flush();
    expect(puts().at(-1)).toMatchObject({ body: { merge: true, step: "services" } }); // (this stub still answers 409, which reloads again)
  });

  it("says which stored progress a save started from, when asked to, and moves on with each answer", async () => {
    let stored = 0;
    stubFetch(() => json({ updatedAt: `t${(stored += 1)}` }));
    const seen = { updatedAt: null as string | null };
    const progressSaver = createProgressSaver({ businessId: "b1", pageId: "p1", onReload: () => undefined, seen });
    progressSaver.baseline(snapshot());
    progressSaver.change(withFields({ nameEn: "ok" }));
    await progressSaver.flush();
    progressSaver.change(withFields({ nameEn: "ok", phone: "ok" }));
    await progressSaver.flush();
    expect(puts().map((call) => (call.body as { seen?: string | null }).seen)).toEqual([null, "t1"]);
    expect(seen.updatedAt).toBe("t2");
  });

  it("keeps a failed save unsaved so the next change or flush sends it again, and sends one save at a time", async () => {
    let refuse = true;
    const order: string[] = [];
    const progressSaver = createAutosaver<number>({ delayMs: 2000, save: async (value) => { order.push(`start ${value}`); await new Promise((resolve) => setTimeout(resolve, 100)); order.push(`end ${value}`); if (refuse) return false; return true; } });
    progressSaver.baseline(0);
    progressSaver.change(1);
    await vi.advanceTimersByTimeAsync(2100);
    refuse = false;
    const first = progressSaver.flush();
    const second = progressSaver.flush();
    await vi.advanceTimersByTimeAsync(500);
    await Promise.all([first, second]);
    expect(order).toEqual(["start 1", "end 1", "start 1", "end 1"]);
    await progressSaver.flush();
    expect(order).toHaveLength(4);
  });
});

describe("wizard wiring", () => {
  const onboarding = readFileSync("apps/owner/screens/onboarding/use-onboarding.ts", "utf8");
  const draft = readFileSync("apps/owner/screens/live-editor/use-profile-draft.ts", "utf8");

  it("saves the draft, progress and name only on a step change, a hidden tab, pagehide and leaving (keepalive), never on a timer, with a local copy in between", () => {
    expect(onboarding).toContain("useProfileDraft({ businessId, pageId, locale, autosaveMs: SAVE_ON_STEP_CHANGE })");
    expect(onboarding).toContain("createProgressSaver({ businessId, pageId, delayMs: SAVE_ON_STEP_CHANGE,");
    expect(onboarding).toMatch(/createAutosaver<string>\(\{\s*delayMs: SAVE_ON_STEP_CHANGE,/);
    expect(onboarding).toMatch(/if \(shownStep\.current === step\) return;[\s\S]*progressSaver\.flush\(\);[\s\S]*flushDraft\.current\(\)/);
    expect(onboarding).toMatch(/bindFlushOnLeave\(\{ document, window \}, \(\) => \{ localWriter\.flush\(\); void progressSaver\.flush\(true\); void nameSaver\.flush\(true\); void flushDraft\.current\(\{ keepalive: true \}\); \}\)/);
    expect(onboarding).toContain("localWriter.change({ baseRevision: savedRevision(), baseProgress: serverProgress.current,");
    expect(onboarding).not.toContain("setTimeout(() => { void putProgress");
  });

  it("sends the draft section with keepalive only when it fits, and on a 409 reloads it from the server without writing over it", () => {
    // The live editor (no saver) always asks for it, so a box saved as the page is left still arrives.
    expect(draft).toContain("{ keepalive: (keepalive || !autosaverRef.current) && keepaliveFits(JSON.stringify(body)) }");
    const branch = draft.slice(draft.indexOf("if (!overLimit && autosaverRef.current)"), draft.indexOf("if (!overLimit) {"));
    expect(branch).toContain("applyDraft(latest)");
    expect(branch).toContain("return false;");
    expect(branch).not.toContain("setConflict");
    expect(branch).not.toContain("ownerPut");
    expect(draft).toContain("autosaverRef.current?.reset(loaded)");
  });

  it("leaves the live editor saving every edit at once (no auto-save option there)", () => {
    expect(readFileSync("apps/owner/screens/live-editor/live-editor-screen.tsx", "utf8")).not.toContain("autosaveMs");
  });
});
