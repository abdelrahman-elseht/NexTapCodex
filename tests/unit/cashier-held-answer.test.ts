// The cashier's hold-then-send for Confirm and Ignore (apps/owner/screens/counter/orders/held-answer.ts): held five seconds for
// Undo, sent early by the next answer or a flush, never sent twice, and a failed send kept with its reason for Try again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHolder, HOLD_MS, type Held, type SendResult } from "../../apps/owner/screens/counter/orders/held-answer";

type Reply = { n: number };
const ok: SendResult<Reply> = { ok: true, reply: { n: 1 } };

function setup(answer: (item: Held<string>) => Promise<SendResult<Reply>> = async () => ok) {
  const send = vi.fn(answer), sent = vi.fn<(item: Held<string>, reply: Reply) => void>();
  return { send, sent, holder: createHolder<string, Reply>({ send, sent }) };
}
const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("an answer held for Undo", () => {
  it("is sent when the five seconds end, not before", async () => {
    const { holder, send, sent } = setup();
    expect(holder.hold("a", "done", "table 1")).toBe(true);
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1);
    expect(send).not.toHaveBeenCalled();
    expect(holder.get().held).toEqual({ id: "a", action: "done", payload: "table 1" });
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(sent).toHaveBeenCalledWith({ id: "a", action: "done", payload: "table 1" }, { n: 1 });
    expect(holder.get()).toEqual({ held: null, sending: [], failed: [] });
  });

  it("sends nothing after Undo, and the same order can then be answered again", async () => {
    const { holder, send } = setup();
    holder.hold("a", "done", "table 1");
    expect(holder.undo()).toEqual({ id: "a", action: "done", payload: "table 1" });
    await vi.advanceTimersByTimeAsync(HOLD_MS * 2);
    expect(send).not.toHaveBeenCalled();
    expect(holder.undo()).toBeNull();
    expect(holder.hold("a", "ignore", "table 1")).toBe(true);
  });

  it("goes out at once when another order is answered, and gives that one its own five seconds", async () => {
    const { holder, send } = setup();
    holder.hold("a", "done", "1");
    await vi.advanceTimersByTimeAsync(1000);
    holder.hold("b", "ignore", "2");
    // called in the same turn: a page being closed has no later one
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0].id).toBe("a");
    expect(holder.get().held?.id).toBe("b");
    await vi.advanceTimersByTimeAsync(HOLD_MS);
    expect(send.mock.calls.map(([item]) => [item.id, item.action])).toEqual([["a", "done"], ["b", "ignore"]]);
  });

  it("starts the request inside flush itself, and resolves once every request has ended", async () => {
    let finish!: (result: SendResult<Reply>) => void;
    const { holder, send } = setup(() => new Promise((resolve) => { finish = resolve; }));
    holder.hold("a", "done", "1");
    let flushed = false;
    void holder.flush().then(() => { flushed = true; });
    expect(send).toHaveBeenCalledTimes(1);
    expect(ids(holder.get().sending)).toEqual(["a"]);
    // Undo is over once it left
    expect(holder.undo()).toBeNull();
    await vi.advanceTimersByTimeAsync(HOLD_MS);
    expect(flushed).toBe(false);
    finish(ok);
    await vi.advanceTimersByTimeAsync(0);
    expect(flushed).toBe(true);
    expect(holder.get().sending).toEqual([]);
  });

  it("is never sent twice: not while held, on its way, or already taken", async () => {
    let finish!: (result: SendResult<Reply>) => void;
    const { holder, send } = setup(() => new Promise((resolve) => { finish = resolve; }));
    holder.hold("a", "done", "1");
    expect(holder.hold("a", "done", "1")).toBe(false);
    void holder.flush();
    expect(holder.hold("a", "done", "1")).toBe(false);
    finish(ok);
    await vi.advanceTimersByTimeAsync(0);
    expect(holder.hold("a", "done", "1")).toBe(false);
    void holder.flush();
    await vi.advanceTimersByTimeAsync(HOLD_MS);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("keeps a refused answer as failed, never as taken, and sends it again only on Try again", async () => {
    const results: SendResult<Reply>[] = [{ ok: false, problem: "failed" }, ok];
    const { holder, send, sent } = setup(async () => results.shift()!);
    holder.hold("a", "done", "1");
    await vi.advanceTimersByTimeAsync(HOLD_MS);
    expect(sent).not.toHaveBeenCalled();
    expect(holder.get()).toEqual({ held: null, sending: [], failed: [{ id: "a", action: "done", payload: "1", problem: "failed" }] });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(1);
    holder.retry("a");
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(holder.get().failed).toEqual([]);
  });

  it("reads a request that throws as unsure, and drops a failure that is answered anew", async () => {
    const { holder } = setup(async () => { throw new TypeError("Failed to fetch"); });
    holder.hold("a", "done", "1");
    await vi.advanceTimersByTimeAsync(HOLD_MS);
    expect(holder.get().failed).toEqual([{ id: "a", action: "done", payload: "1", problem: "unsure" }]);
    expect(holder.hold("a", "ignore", "1")).toBe(true);
    expect(holder.get().failed).toEqual([]);
    await vi.advanceTimersByTimeAsync(HOLD_MS);
    holder.drop("a");
    expect(holder.get().failed).toEqual([]);
  });

  it("settles an answer that got no reply by what the server says, unless it was sent again meanwhile", async () => {
    const { holder, send, sent } = setup(async () => { throw new TypeError("Failed to fetch"); });
    holder.hold("a", "done", "1");
    await vi.advanceTimersByTimeAsync(HOLD_MS);
    const first = holder.get().failed[0]!;
    holder.settle(first, { ok: false, problem: "failed" });
    expect(holder.get().failed).toEqual([{ id: "a", action: "done", payload: "1", problem: "failed" }]);
    // an answer about an item that is no longer the listed one changes nothing
    holder.settle(first, ok);
    expect(sent).not.toHaveBeenCalled();
    holder.settle(holder.get().failed[0]!, ok);
    expect(sent).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }), { n: 1 });
    expect(holder.get().failed).toEqual([]);
    // taken: it is never sent again
    expect(holder.hold("a", "done", "1")).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("tells its listeners of each change until they leave", () => {
    const { holder } = setup();
    const heard = vi.fn();
    const leave = holder.subscribe(heard);
    holder.hold("a", "done", "1");
    holder.undo();
    expect(heard).toHaveBeenCalledTimes(2);
    leave();
    holder.hold("b", "done", "2");
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
