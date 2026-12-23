// Covers what staff see after Confirm: Ready and what reached the guest, the WhatsApp button, Cancel's question, and the list of orders being
// made. Rendered to markup with the parts' own words; taps and the phone's storage are the browser checklist's and order-history's.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CancelStep, madeCalls, minutesLeft, readyMessage, ReadyStep, readyText } from "@/apps/owner/screens/order-made";
import { PagerOrderCard, readPagerOrder, type PagerOrder } from "@/apps/owner/screens/pager-order";
import { afterMade, beingMade, listTitle } from "@/apps/owner/order-history/made-orders";
import type { KeptOrder } from "@/apps/owner/order-history/store";

const id = "00000000-0000-4000-8000-000000000001";
const order: PagerOrder = { id, table: "4", name: "Sara", items: [{ n: "Latte", q: 1 }], note: "", truncated: 0, receivedAt: Date.now() };
const none = async () => ({ error: "offline" });

describe("Ready on the staff's order card", () => {
  it("says what really reached the guest, and what to do when nothing did", () => {
    const guest = { ...order, phone: "01012345678" };
    expect(readyText({ told: false, open: true }, false, guest)).toBe("Ready. The guest's page is open and ringing.");
    expect(readyText({ told: true, open: false }, false, guest)).toBe("Ready. A notification was sent to the guest's phone.");
    expect(readyText({ told: false, open: false }, false, guest)).toContain("page is closed, so no alert reached them. They'll see it when they open it. Send them a WhatsApp.");
    expect(readyText({ told: false, open: false }, false, order)).toContain("Call their name or take it to their table.");
    expect(readyText({ told: false, open: false }, true, guest)).toContain("أرسل له على واتساب.");
  });

  it("has the WhatsApp message typed in once the order is ready, for a guest with a number only", () => {
    const at = (one: PagerOrder, readyAt?: number, ar = false) => renderToStaticMarkup(<ReadyStep ar={ar} order={one} ready={none} readyAt={readyAt} />);
    expect(at({ ...order, phone: "01012345678" })).toContain("Ready, tell the guest");
    expect(at({ ...order, phone: "01012345678" })).not.toContain("wa.me");
    expect(at({ ...order, phone: "01012345678" }, 1)).toContain("https://wa.me/201012345678?text=Hi%20Sara%2C%20your%20order%20is%20ready.");
    expect(at(order, 1)).not.toContain("wa.me");
    expect(at({ ...order, phone: "01012345678" }, 1, true)).toContain(encodeURIComponent("أهلًا Sara، طلبك جاهز."));
    expect(readyMessage(false, { name: "", mode: "delivery" })).toBe("Hi, your order is ready and going out for delivery.");
  });

  it("says ready and not collected yet, then received, and offers no WhatsApp once the guest has it (trial)", () => {
    const at = (ar: boolean, gotAt?: number) => renderToStaticMarkup(<ReadyStep ar={ar} order={{ ...order, phone: "01012345678" }} ready={none} readyAt={1} gotAt={gotAt} />);
    expect(at(false)).toContain("Ready, not collected yet.");
    expect(at(true)).toContain("جاهز، لم يُستلم بعد.");
    for (const [ar, words] of [[false, "Received."], [true, "تم الاستلام."]] as const) {
      const got = at(ar, 2);
      expect(got).toContain(words);
      expect(got).not.toMatch(/wa\.me|<button/);
    }
  });

  it("keeps the answer of a Ready that came after the guest had it", async () => {
    const calls = madeCalls("/orders", async () => ({ data: { ready: true, told: false, open: false, already: true, received: true } }));
    expect(await calls.ready(id)).toEqual({ told: false, open: false, received: true });
  });

  it("asks before it cancels", () => {
    const markup = renderToStaticMarkup(<CancelStep ar={false} order={order} cancel={none} onCancelled={() => undefined} />);
    expect(markup).toContain("Cancel order");
    expect(markup).not.toContain("Yes, cancel order");
  });

  it("offers neither on an order that is not confirmed yet", () => {
    const hash = `#order=${Buffer.from(JSON.stringify(order)).toString("base64url")}`;
    const markup = renderToStaticMarkup(<MemoryRouter initialEntries={[`/owner/x${hash}`]}><PagerOrderCard locale="en" onMark={async () => false} made={{ ready: none, cancel: none }} /></MemoryRouter>);
    expect(markup).toContain("Confirm order");
    expect(markup).not.toMatch(/tell the guest|Cancel order/);
  });

  it("reads the two routes' answers, and keeps a refusal's code", async () => {
    const post = vi.fn(async (path: string): Promise<{ data: unknown } | { error: string }> => path.endsWith("/cancel") ? { data: { stampsRemoved: 1, stampsKept: 0 } } : { data: { ready: true, told: true, open: false } });
    const calls = madeCalls("/orders", post);
    expect(await calls.ready(id)).toEqual({ told: true, open: false });
    expect(await calls.cancel(id)).toEqual({ stampsRemoved: 1, stampsKept: 0 });
    expect(post.mock.calls).toEqual([[`/orders/${id}`, { action: "ready" }], [`/orders/${id}/cancel`, {}]]);
    expect(await madeCalls("/orders", async () => ({ error: "order_not_confirmed" })).ready(id)).toEqual({ error: "order_not_confirmed" });
  });
});

describe("the orders being made", () => {
  const now = Date.now(), kept = (over: Partial<KeptOrder>): KeptOrder => ({ ...order, key: "k", pageId: "p", state: "done", doneAt: now - 60_000, ...over });
  it("lists what this phone confirmed in the last two hours and did not mark ready or cancel, oldest first", () => {
    const rows = [kept({ key: "new", doneAt: now }), kept({ key: "stamped", state: "stamped" }), kept({ key: "ready", readyAt: now }), kept({ key: "off", state: "cancelled" }),
      kept({ key: "fake", state: "ignored" }), kept({ key: "old", doneAt: now - 3 * 3_600_000 }), { ...order, key: "waiting", pageId: "p" }];
    expect(beingMade(rows, now).map((row) => row.key)).toEqual(["stamped", "new"]);
  });
  it("then keeps the ready and not collected ones until closed, and shows a received one for five minutes", () => {
    const rows = [kept({ key: "got", gotAt: now - 60_000 }), kept({ key: "got long ago", gotAt: now - 6 * 60_000 }), kept({ key: "ready", readyAt: now - 30 * 60_000 }),
      kept({ key: "closed", readyAt: now, closedAt: now }), kept({ key: "uncollected too long", readyAt: now - 3 * 3_600_000 }), kept({ key: "cancelled", state: "cancelled", gotAt: now }), kept({ key: "making" })];
    expect(afterMade(rows, now).map((row) => row.key)).toEqual(["ready", "got"]);
    expect(beingMade(rows, now).map((row) => row.key)).toEqual(["making"]);
  });
  it("is headed by what is under it: never \"Being made (0)\" over ready or received rows (trial)", () => {
    const making = [kept({})], ready = kept({ readyAt: now }), got = kept({ gotAt: now });
    expect([listTitle(making, [ready], false), listTitle([], [ready, got], false), listTitle([], [got], false)]).toEqual(["Being made (1)", "Ready, not collected (1)", "Received (1)"]);
    expect([listTitle(making, [], true), listTitle([], [ready], true), listTitle([], [got], true)]).toEqual(["قيد التحضير (1)", "جاهز، لم يُستلم (1)", "تم الاستلام (1)"]);
  });
  it("counts the guest's minutes from the confirm", () => {
    expect(minutesLeft({ readyInMinutes: 20, doneAt: now - 5 * 60_000 }, now)).toBe(15);
    expect(minutesLeft({ readyInMinutes: 20, doneAt: now - 25 * 60_000 }, now)).toBe(-5);
    expect(minutesLeft({ doneAt: now }, now)).toBeNull();
  });
  it("takes the countdown from the notification only in its limits", () => {
    const read = (minutes: unknown) => readPagerOrder(`#order=${Buffer.from(JSON.stringify({ ...order, readyInMinutes: minutes })).toString("base64url")}`)!.readyInMinutes;
    expect([read(20), read(0), read(500), read("20")]).toEqual([20, undefined, undefined, undefined]);
  });
});
