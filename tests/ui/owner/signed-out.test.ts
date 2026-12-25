// Owns the rules of being signed out with a page open (apps/owner/session.ts, api.ts, history-first.ts): nothing is sent,
// the email first heard stays, a screen with nothing typed is not kept, and back and forward are undone.
import { afterEach, describe, expect, it, vi } from "vitest";

const unauthorized = () => new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { "content-type": "application/json" } });
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

async function fresh() {
  vi.resetModules();
  return { session: await import("../../../apps/owner/session"), api: await import("../../../apps/owner/api") };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("signed out with a page open", () => {
  it("sends nothing until the same person is back", async () => {
    const fetcher = vi.fn(async () => unauthorized());
    vi.stubGlobal("fetch", fetcher);
    const { session, api } = await fresh();
    await expect(api.ownerRequest("/owner/businesses/b/pages/p/catalog", { method: "PUT", body: "{}" })).rejects.toBeTruthy();
    expect(session.isSignedOut()).toBe(true);
    const sent = fetcher.mock.calls.length;
    await expect(api.ownerRequest("/owner/businesses/b/pages/p/catalog", { method: "PUT", body: "{}" })).rejects.toMatchObject({ status: 401 });
    expect(fetcher.mock.calls.length).toBe(sent);
  });

  it("keeps the first email, and keeps the page only when something there was typed or refused", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ email: "owner@example.test", businesses: [] })));
    const { session, api } = await fresh();
    await api.ownerRequest("/owner/discovery");
    session.noteOwnerEmail("other@example.test");
    expect(session.ownerEmail()).toBe("owner@example.test");

    session.noteOwnerAnswer(401, { error: "unauthorized" });
    expect(session.signedInAgain()).toBe(false);
    session.noteOwnerTyped();
    session.noteOwnerScreen();
    expect(session.signedInAgain()).toBe(false);
    session.noteOwnerTyped();
    expect(session.signedInAgain()).toBe(true);
    expect(session.isSignedOut()).toBe(false);
  });

  it("ignores a late refusal of a request sent before signing in again", async () => {
    const { session } = await fresh();
    const before = session.ownerSignIns();
    session.noteOwnerAnswer(401, { error: "unauthorized" }, before, "PUT");
    expect(session.signedInAgain()).toBe(true);
    session.noteOwnerAnswer(401, { error: "unauthorized" }, before);
    expect(session.isSignedOut()).toBe(false);
  });

  it("undoes back and forward before anyone else hears them", async () => {
    vi.resetModules();
    // No DOM in these tests: an event target stands in for the window history-first.ts listens on.
    const window = new EventTarget();
    vi.stubGlobal("window", window);
    const { holdHistory, hearHistoryFirst } = await import("../../../apps/owner/history-first");
    const heard = vi.fn(), go = vi.fn();
    const state = { idx: 3 };
    const stopHearing = hearHistoryFirst(heard);
    const release = holdHistory({ history: { get state() { return state; }, go } } as unknown as Window);
    state.idx = 2;
    window.dispatchEvent(new Event("popstate"));
    expect(go).toHaveBeenCalledWith(1);
    state.idx = 3;
    window.dispatchEvent(new Event("popstate"));
    expect(go).toHaveBeenCalledTimes(1);
    expect(heard).not.toHaveBeenCalled();
    release();
    window.dispatchEvent(new Event("popstate"));
    expect(heard).toHaveBeenCalledTimes(1);
    stopHearing();
  });
});
