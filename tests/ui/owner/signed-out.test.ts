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

describe("what stays on the phone", () => {
  const storage = (rows: Record<string, string>) => ({
    get length() { return Object.keys(rows).length; }, key: (index: number) => Object.keys(rows)[index] ?? null,
    getItem: (key: string) => rows[key] ?? null, setItem: (key: string, value: string) => { rows[key] = value; }, removeItem: (key: string) => { delete rows[key]; },
  });
  const onPhone = () => ({ "nextap.owner.counterHandled": "[1]", "nextap.sales.sent.page1": "[\"+20100\"]", "nextap.sales.message.page1": "Hi",
    "nextap.setup.biz.page1": "{}", "nextap.owner.unrung.opened": "[]", "nextap.help.v1.biz.page1": "{}", "nextap.help.v1.tours-offered": "[]",
    "nextap.owner.locale": "ar", "nextap.pager.deviceId.page1": "device", "nextap.owner.counterRing": "1" });
  const kept = ["nextap.help.v1.tours-offered", "nextap.owner.counterRing", "nextap.owner.locale", "nextap.owner.signedOut", "nextap.pager.deviceId.page1"];

  it.each([
    [{ error: "unauthorized", signedOut: true }, "all", []],
    [{ error: "unauthorized" }, "guests", ["nextap.setup.biz.page1"]],
  ])("clears guests after %o, and an unsaved setup draft only after a sign-out", async (body, how, extra) => {
    const rows: Record<string, string> = onPhone();
    vi.stubGlobal("localStorage", storage(rows));
    const { session } = await fresh();
    session.noteOwnerAnswer(401, body);
    expect(Object.keys(rows).sort()).toEqual([...kept, ...extra].sort());
    expect(rows["nextap.owner.signedOut"]).toBe(how);
  });

  it("keeps everything when signing out does not reach the Worker, and clears it when it does", async () => {
    const rows: Record<string, string> = onPhone();
    vi.stubGlobal("localStorage", storage(rows));
    vi.stubGlobal("window", { location: { assign: vi.fn() } });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    const { session } = await fresh();
    expect(await session.signOutOwner()).toBe(false);
    expect(window.location.assign).not.toHaveBeenCalled();
    expect(rows).toEqual(onPhone());
    vi.stubGlobal("fetch", vi.fn(async () => json({ signedOut: true })));
    expect(await session.signOutOwner()).toBe(true);
    expect(Object.keys(rows).sort()).toEqual(kept);
    expect(session.isSignedOut()).toBe(true);
  });
});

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

describe("what signing out says of the orders on this phone", () => {
  const order = (id: string | undefined, pageId = "p") => ({ id, pageId, receivedAt: Date.now() });
  async function compared(kept: unknown[], answer: () => Promise<unknown>) {
    vi.resetModules();
    vi.doMock("../../../apps/owner/order-history/store", () => ({ listAllKeptOrders: async () => kept }));
    vi.doMock("../../../apps/owner/order-history/server", () => ({ loadHistory: answer }));
    vi.doMock("../../../apps/owner/api", () => ({ ownerRequest: async () => ({ businesses: [{ businessId: "b", pages: [{ pageId: "p" }] }] }) }));
    return (await import("../../../apps/owner/sign-out/phone-only")).phoneOrders();
  }
  afterEach(() => { vi.doUnmock("../../../apps/owner/order-history/store"); vi.doUnmock("../../../apps/owner/order-history/server"); vi.doUnmock("../../../apps/owner/api"); });

  it.each([
    ["an order of a listed day is compared by its id", [order("here"), order("lost")], { orders: [{ id: "here" }], more: null }, 1, true],
    ["every order listed", [order("here")], { orders: [{ id: "here" }], more: null }, 0, true],
    ["a day that could not be read", [order("lost")], { orders: [], more: null, failed: ["2026-12-24"] }, 1, false],
    ["older days left out of the answer", [order("old")], { orders: [], more: "2026-12-01" }, 1, false],
    ["the days a plan without Pro leaves out", [order("old")], { orders: [], more: null, keptDays: 7, locked: { pro: true } }, 1, false],
    ["an order without an id, and a page the account no longer has", [order(undefined), order("x", "gone")], { orders: [], more: null }, 2, true],
  ])("%s", async (_name, kept, answer, missing, sure) => {
    const found = await compared(kept, async () => answer);
    expect([found.orders.length, found.missing, found.sure]).toEqual([kept.length, missing, sure]);
  });

  it("counts every order when the account cannot be asked", async () => {
    const found = await compared([order("a"), order("b")], async () => { throw new TypeError("offline"); });
    expect([found.missing, found.sure]).toEqual([2, false]);
  });
});
