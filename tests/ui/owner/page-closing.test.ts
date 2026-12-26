// Guards what a closing page does with writes still waiting their turn: they leave at once, only the newest of each kind,
// naming the earlier ones still unanswered (screens: Wi-Fi, order types and times), and what the page draft's two writers
// name of each other.
import { describe, expect, it } from "vitest";
import { createLeavingQueue, sendNoted } from "@/apps/owner/screens/live-editor/page-closing";
import { createSavesOnWay } from "@/apps/owner/screens/live-editor/saves-on-way";
import { orderTypesOnWay } from "@/apps/owner/screens/live-editor/order-types-on-way";
import { contentPrint, orderModesPart } from "@/workers/phase1-foundation/src/domain/content-print";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Writes that answer only when told to. */
function writes() {
  const left: string[] = [], answers: Array<() => void> = [];
  const write = (name: string) => () => new Promise<boolean>((resolve) => { left.push(name); answers.push(() => resolve(true)); });
  return { left, answers, write };
}

describe("writes as the page closes", () => {
  it("waits its turn while the page is open, and only the newest of a kind goes", async () => {
    const { left, answers, write } = writes();
    const queue = createLeavingQueue();
    void queue.add("network", write("first"), false);
    await settle();
    void queue.add("network", write("second"), false);
    void queue.add("network", write("third"), false);
    await settle();
    expect(left).toEqual(["first"]);
    answers[0]!();
    await settle();
    expect(left).toEqual(["first", "third"]);
  });

  it("sends what waits, and what comes later, without waiting for an unanswered write", async () => {
    const { left, write } = writes();
    const queue = createLeavingQueue();
    void queue.add("form", write("switch"), false);
    await settle();
    void queue.add("network", write("password"), false);
    queue.push();
    void queue.add("form", write("days"), true);
    expect(left).toEqual(["switch", "password", "days"]);
  });

  it("lets a write that is waiting for the screen's other saves go when the page closes", async () => {
    const queue = createLeavingQueue();
    const sent: string[] = [];
    void queue.add("modes", async () => { await queue.unlessLeaving(new Promise(() => {})); sent.push("modes"); return true; }, false);
    await settle();
    expect(sent).toEqual([]);
    queue.push();
    await settle();
    expect(sent).toEqual(["modes"]);
  });

  it("names the save that got no answer, so the next one is taken whether that one landed or not", async () => {
    const onWay = createSavesOnWay();
    const fences: Array<{ expectedRevision: number; after?: string[] }> = [];
    await expect(sendNoted(onWay, "first", 4, async (fence) => { fences.push(fence); throw new Error("offline"); })).rejects.toThrow("offline");
    await sendNoted(onWay, "second", 4, async (fence) => { fences.push(fence); return 1; });
    expect(fences).toEqual([{ expectedRevision: 4 }, { expectedRevision: 4, after: [contentPrint("first")] }]);
    expect(onWay.unknown()).toBe(false);
  });

  it("leaves the answer to the newer save when one left after it", async () => {
    const onWay = createSavesOnWay();
    let fail!: (error: Error) => void;
    const older = sendNoted(onWay, "first", 4, () => new Promise<number>((_, reject) => { fail = reject; }));
    const newer = sendNoted(onWay, "second", 4, async () => 2);
    fail(new Error("cut off"));
    await expect(older).resolves.toBeNull();
    await expect(newer).resolves.toBe(2);
  });
});

describe("the page draft's two writers, both unanswered", () => {
  const stored = { name: "Cafe", orderModes: ["delivery", "pickup"], orderTimes: {} };
  const chosen = { orderModes: ["delivery"], orderTimes: {} };

  it("puts the unconfirmed order types into a page save and names them", () => {
    const { sent, also } = orderTypesOnWay.carried(stored, chosen);
    expect(sent).toEqual({ name: "Cafe", ...chosen });
    expect(also).toEqual([contentPrint(orderModesPart(chosen.orderModes, chosen.orderTimes))]);
    expect(orderTypesOnWay.after(["earlier"], also)).toEqual(["earlier", ...also]);
  });

  it("leaves a page save alone when nothing is waiting or it already holds the same order types", () => {
    for (const waiting of [null, { orderModes: ["delivery", "pickup"], orderTimes: {} }]) {
      expect(orderTypesOnWay.carried(stored, waiting)).toEqual({ sent: stored, also: [] });
    }
    expect(orderTypesOnWay.after(undefined, [])).toBeUndefined();
  });

  it("names what each unanswered page save leaves as order types, and no more prints than the Worker takes", () => {
    expect(orderTypesOnWay.sent([stored])).toEqual([orderModesPart(stored.orderModes, stored.orderTimes)]);
    const full = Array.from({ length: 16 }, (_, index) => `print-${index}`);
    expect(orderTypesOnWay.after(full, ["modes"])).toEqual([...full.slice(1), "modes"]);
  });
});
