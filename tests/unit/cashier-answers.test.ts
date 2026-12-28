// The cashier's Confirm and Ignore against the Worker's replies (apps/owner/screens/counter/orders/answers.ts): an answer
// with no reply is asked about rather than called unsent, an Ignore of a confirmed order says nothing was ignored, and a
// screen with a signed-in cashier says so on every write.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showingCashier } from "../../apps/owner/screens/counter/counter-api";
import { answerOrder, answers, checkUnsure, RECHECK_MS } from "../../apps/owner/screens/counter/orders/answers";
import { HOLD_MS, type HoldAction } from "../../apps/owner/screens/counter/orders/held-answer";
import { noticeText, serious } from "../../apps/owner/screens/counter/orders/notice-text";
import { checkCalls } from "../../apps/owner/screens/counter/orders/requests";
import { sessionState } from "../../apps/owner/screens/counter/orders/session";
import type { PagerOrder } from "../../apps/owner/screens/pager-order";

type Seen = { action: string; headers: Record<string, string> };
let seen: Seen[] = [];
/** What the server says to each request, by its action; "lost" is a request that gets no reply. */
let server: (action: string) => { status?: number; body?: unknown } | "lost";
/** How long each request takes, in ms; 0 answers at once. */
let takes: (action: string) => number;

beforeEach(() => {
  seen = [];
  takes = () => 0;
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async (_path: string, init: { body: string; headers: Record<string, string> }) => {
    const { action } = JSON.parse(init.body) as { action: string };
    seen.push({ action, headers: init.headers });
    const answer = server(action), wait = takes(action);
    if (wait) await new Promise((done) => setTimeout(done, wait));
    if (answer === "lost") throw new TypeError("Failed to fetch");
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), { status: answer.status ?? (answer.body === undefined ? 204 : 200) });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); showingCashier(false); });

let count = 0;
async function press(action: HoldAction) {
  const id = `00000000-0000-4000-8000-${String(++count).padStart(12, "0")}`;
  const order: PagerOrder = { id, table: "4", name: "Sara", items: [{ n: "Latte", q: 1 }], note: "", truncated: 0, receivedAt: Date.now() };
  answerOrder(action, { base: BASE, order, group: 0, phone: "" });
  await vi.advanceTimersByTimeAsync(HOLD_MS + 10);
  return id;
}
const failed = (id: string) => answers.get().failed.find((item) => item.id === id);
const marks = (id: string) => sessionState().records.get(id)?.marks;
const notice = (id: string) => sessionState().notices.find((one) => one.key === id);
const BASE = "/owner/businesses/b/pages/p/counter";
const askAgain = async () => { checkUnsure(); await vi.advanceTimersByTimeAsync(10); };
const order = (state: string, more: object = {}) => ({ body: { order: { state, ...more } } });

describe("an answer that got no reply", () => {
  it("is settled by the server's word when only the reply was lost", async () => {
    server = (action) => action === "check" ? order("confirmed", { by: "Sara" }) : "lost";
    const id = await press("done");
    expect(seen.map((one) => one.action)).toEqual(["done", "check"]);
    expect(failed(id)).toBeUndefined();
    expect(marks(id)?.state).toBe("done");
    expect(noticeText(notice(id)!, false)).toBe("Table 4 · Already confirmed by Sara.");
  });

  it("is settled by itself once the server answers again, with no online event and only reads", async () => {
    server = () => "lost";
    const id = await press("done");
    server = () => order("confirmed", { by: "Sara" });
    await vi.advanceTimersByTimeAsync(RECHECK_MS[0]!);
    expect(seen.map((one) => one.action)).toEqual(["done", "check", "check"]);
    expect(failed(id)).toBeUndefined();
    expect(marks(id)?.state).toBe("done");
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(seen).toHaveLength(3);
  });

  it("is asked about at most three more times, spaced out, then stops and says to try again", async () => {
    server = () => "lost";
    const id = await press("done");
    expect(seen).toHaveLength(2);
    for (const [index, wait] of RECHECK_MS.entries()) {
      await vi.advanceTimersByTimeAsync(wait - 100);
      expect(seen).toHaveLength(2 + index);
      expect(failed(id)?.problem).toBe("unsure");
      await vi.advanceTimersByTimeAsync(100);
      expect(seen).toHaveLength(3 + index);
    }
    expect(failed(id)?.problem).toBe("lost");
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(seen.map((one) => one.action)).toEqual(["done", "check", "check", "check", "check"]);
    // the app looked at again still asks, once, and Try again is still there to send
    await askAgain();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(seen).toHaveLength(6);
    server = () => ({ body: { already: { by: "Sara", guestCancelled: false } } });
    answers.retry(id);
    await vi.advanceTimersByTimeAsync(10);
    expect(failed(id)).toBeUndefined();
    expect(marks(id)?.state).toBe("done");
  });

  it("keeps its turns while the app is hidden, sending nothing", async () => {
    server = () => "lost";
    const id = await press("done");
    vi.stubGlobal("document", { visibilityState: "hidden" });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(seen).toHaveLength(2);
    expect(failed(id)?.problem).toBe("unsure");
    vi.stubGlobal("document", { visibilityState: "visible" });
    server = () => order("confirmed", { by: "Sara" });
    await askAgain();
    expect(failed(id)).toBeUndefined();
  });

  it("says it was not saved once the server says the order still waits", async () => {
    server = () => "lost";
    const id = await press("done");
    server = () => order("waiting");
    await askAgain();
    expect(failed(id)?.problem).toBe("failed");
    expect(marks(id)).toBeUndefined();
    // once settled it is not asked about again
    await askAgain();
    expect(seen.map((one) => one.action)).toEqual(["done", "check", "check"]);
    server = () => ({});
    answers.retry(id);
    await vi.advanceTimersByTimeAsync(10);
    expect(marks(id)?.state).toBe("done");
  });

  it("records its own lost Ignore as ignored, with no word of another phone", async () => {
    server = (action) => action === "check" ? order("ignored") : "lost";
    const id = await press("ignore");
    expect(failed(id)).toBeUndefined();
    expect(marks(id)?.state).toBe("ignored");
    expect(notice(id)).toBeUndefined();
  });

  it("says a lost Confirm was ignored from another phone, and a lost Ignore was beaten by a Confirm", async () => {
    server = (action) => action === "check" ? order("ignored") : "lost";
    const lostConfirm = await press("done");
    expect(marks(lostConfirm)?.state).toBe("ignored");
    expect(notice(lostConfirm)?.kind).toBe("ignored_elsewhere");
    server = (action) => action === "check" ? order("confirmed", { by: "Mona" }) : "lost";
    const lostIgnore = await press("ignore");
    expect(marks(lostIgnore)?.state).toBe("done");
    expect(notice(lostIgnore)).toMatchObject({ kind: "already", by: "Mona", notIgnored: true });
  });
  it("shares its check with the card that opens as the answer fails: one request at a time, four with every reply lost", async () => {
    server = () => "lost";
    takes = () => 100;
    // what the open card does (order-card-state.ts): it asks about its order as the order comes back to New
    let card: Promise<unknown> | undefined;
    const stop = answers.subscribe(() => {
      const item = answers.get().failed[0];
      if (item && !card) card = checkCalls(BASE).check!(item.id);
    });
    const id = await press("done");
    await vi.advanceTimersByTimeAsync(400);
    stop();
    expect(card).toBeDefined();
    expect(seen.map((one) => one.action)).toEqual(["done", "check"]);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(seen.map((one) => one.action)).toEqual(["done", "check", "check", "check", "check"]);
    expect(failed(id)?.problem).toBe("lost");
    answers.drop(id);
  });

  it("does not take the reply of a check asked before the answer's send ended", async () => {
    let checks = 0;
    // the first check, asked while the Confirm is on its way, is slow and still says the order waits
    server = (action) => action !== "check" ? "lost" : ++checks === 1 ? order("waiting") : order("confirmed", { by: "Sara" });
    takes = (action) => action === "done" ? 100 : checks === 1 ? 1000 : 10;
    const id = await press("done");
    void checkCalls(BASE).check!(id);
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen.map((one) => one.action)).toEqual(["done", "check", "check"]);
    expect(failed(id)).toBeUndefined();
    expect(marks(id)?.state).toBe("done");
  });
});

describe("an Ignore of an order another phone confirmed", () => {
  it("leaves it confirmed here too and keeps a line saying so, in both languages", async () => {
    server = () => ({ body: { already: { by: "Sara", guestCancelled: false } } });
    const id = await press("ignore");
    expect(marks(id)?.state).toBe("done");
    expect(serious(notice(id)!)).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(noticeText(notice(id)!, false)).toBe("Table 4 · Already confirmed by Sara, so it was not ignored.");
    expect(noticeText(notice(id)!, true)).toContain("فلم يتم تجاهله");
  });
});

describe("a screen with a signed-in cashier", () => {
  it("says so on its writes, and one with nobody signed in does not", async () => {
    server = () => ({});
    await press("done");
    showingCashier(true);
    await press("done");
    expect(seen.map((one) => one.headers["x-nextap-cashier"])).toEqual([undefined, "1"]);
  });
});
