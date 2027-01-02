// What Help on the cashier phone holds: the cashier's own topics only, cut to what this person can do there, and no lesson
// of the owner's. The pages and the order stepping in front of a lesson are walked in a browser.
import { describe, expect, it } from "vitest";
import { counterDocs } from "@/apps/owner/help/counter";
import { topics } from "@/apps/owner/help/topics";
import { helpDocs } from "@/apps/owner/help/topics/docs";

const ids = (can: { stamps: boolean; manager: boolean; camera: boolean }) => counterDocs(helpDocs, can).map((doc) => doc.id);
const everything = { stamps: true, manager: true, camera: true };
const ORDER_TOPICS = ["first-day", "pin", "new-order", "red-screen", "fake-order", "ready", "cancel-order", "stop-orders"];
const PHONE_TOPICS = ["counter-ring", "counter-sign-out", "counter-leave", "sold-out-counter"];
// The two a lesson sends a phone to when it gets no notifications.
const SETUP_TOPICS = ["install", "allow-notifications"];
// The questions come last: an order that rang no phone.
const QUESTIONS = ["order-waiting"];

describe("help on the cashier phone", () => {
  it("lists the cashier's jobs, the order ones first", () => {
    expect(ids(everything)).toEqual([...ORDER_TOPICS, "stamp", "counter-stamp", "free-code", "order-gift", "undo-stamp", "new-guest", "counter-name", ...PHONE_TOPICS, ...SETUP_TOPICS, ...QUESTIONS]);
  });

  it("keeps stamps off a phone that gives none, the camera off one that cannot scan, and leaving to a manager", () => {
    expect(ids({ ...everything, stamps: false })).toEqual([...ORDER_TOPICS, ...PHONE_TOPICS, ...SETUP_TOPICS, ...QUESTIONS]);
    expect(ids({ ...everything, camera: false })).not.toContain("free-code");
    expect(ids({ ...everything, manager: false })).not.toContain("counter-leave");
    const lines = counterDocs(helpDocs, { ...everything, stamps: false }).flatMap((doc) => doc.steps.flatMap((step) => step.careful ?? []));
    expect(lines.filter((line) => /stamp/i.test(line.en))).toEqual([]);
  });

  it("leaves the addresses of the example orders to them", () => {
    expect(helpDocs.filter((doc) => /^example(s|-)/.test(doc.id))).toEqual([]);
  });

  it("starts only lessons made for this phone, and no document of the owner's starts one of them", () => {
    const shown = counterDocs(helpDocs, everything);
    for (const doc of shown.filter((one) => one.lesson)) expect(topics[doc.lesson!]?.counter, doc.id).toBe(true);
    const owners = helpDocs.filter((doc) => !doc.counter && doc.lesson).map((doc) => doc.lesson!);
    expect(owners.filter((id) => topics[id]?.counter)).toEqual([]);
  });
});
