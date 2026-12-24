// Covers "Order types and times" on the owner app's screens: what the window draws in both languages, and the notice before
// the Publish that starts ordering times. The working out: tests/unit/order-times-model.test.ts; the save: the route tests.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OrderTypesForm, type OrderTypesFormProps } from "@/apps/owner/screens/live-editor/editors/order-types-form";
import { typeTimes } from "@/apps/owner/screens/live-editor/editors/order-times-model";
import { noticeContent, publishAfterNotice } from "@/apps/owner/screens/live-editor/order-times-notice";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";

const NOW = new Date("2026-12-24T12:00:00Z");
const week = (days = [0, 1, 2, 3, 4, 5, 6]) => days.map((weekday) => ({ weekday, startMinute: 540, endMinute: 1380, allDay: false }));
const data: OwnerOrderModes = {
  draftRevision: 3, presetOrderModes: ["onsite", "pickup", "delivery"], orderModes: ["onsite", "delivery"], tableOrders: true,
  orderTimes: { delivery: { kind: "hours", open: 30, close: -30 } },
  hours: { openingHours: [], openingWeek: { timezone: "Africa/Cairo", intervals: week() } }, timezone: "Africa/Cairo",
  followsTimes: false, ordering: true, liveOrders: true, booking: false,
};
const draw = (over: Partial<OrderTypesFormProps> = {}) => renderToStaticMarkup(createElement(OrderTypesForm, {
  locale: "en", data, selected: data.orderModes, forms: {}, stops: {}, now: NOW, lastOn: null, onTurn: () => undefined, onTimes: () => undefined,
  onOpenHours: () => undefined, ...over,
}));
const card = (html: string, mode: string) => new RegExp(`<section[^>]*data-order-type="${mode}".*?</section>`).exec(html)![0];

describe("the order types and times window", () => {
  it("draws one card per offered type: on or off, its choice and the result on a real day", () => {
    const html = draw();
    expect([...html.matchAll(/data-order-type="(\w+)"/g)].map((match) => match[1])).toEqual(["onsite", "delivery", "pickup"]);
    const delivery = card(html, "delivery");
    expect(delivery).toContain("Delivery today: 9:30 AM to 10:30 PM");
    for (const word of ["Follows opening hours", "Its own times", "Always on", "Off", "Open now", "after opening", "before closing", 'aria-expanded="true"']) expect(delivery).toContain(word);
    // no buffer yet: the two numbers stay folded
    expect(card(html, "onsite")).toContain('aria-expanded="false"');
    expect(card(html, "pickup")).toContain("Guests cannot choose it on your page.");
    expect(card(html, "pickup")).not.toContain("today");
    for (const fact of ["A day marked closed closes every type, even Always on.", "Stop orders closes a type too, even Always on.", "Guests see this after you publish."]) expect(html).toContain(fact);
    expect(html).not.toContain("No opening hours yet");
  });

  it("says the same in Arabic", () => {
    const html = draw({ locale: "ar", selected: ["delivery", "pickup"] });
    for (const word of ["الطلب داخل المكان", "التوصيل", "الاستلام", "زي مواعيد العمل", "مواعيد خاصة", "شغال دايمًا", "يبدأ", "يقف", "بعد الفتح", "قبل القفل",
      "التوصيل النهارده: 9:30 ص إلى 10:30 م", "الاستلام بيتحسب بميعاد الاستلام"]) expect(html).toContain(word);
  });

  it("draws a type's own week from the hours editor's rows", () => {
    const own = card(draw({ forms: { delivery: { ...typeTimes({ kind: "own", week: week([5]) }) } } }), "delivery");
    expect(own).toContain('aria-label="Delivery Friday opens"');
    expect(own).toContain('aria-label="Delivery Monday closed"');
    expect(own).toContain("Delivery: closed today. Friday: 9:00 AM to 11:00 PM");
  });

  it("warns with the day's name when a buffer leaves a day with no time", () => {
    const short: OwnerOrderModes = { ...data, hours: { openingHours: [], openingWeek: { timezone: "Africa/Cairo",
      intervals: [...week([0]), { weekday: 5, startMinute: 540, endMinute: 600, allDay: false }] } } };
    expect(card(draw({ data: { ...short, orderTimes: { delivery: { kind: "hours", open: 60, close: -30 } } } }), "delivery"))
      .toContain("This leaves no time for orders on Friday");
  });

  it("says orders are accepted at any time until there are hours, with the way there", () => {
    const html = draw({ data: { ...data, orderTimes: {}, hours: { openingHours: [] } } });
    expect(html).toContain("No opening hours yet, so orders are accepted at any time until you add them.");
    expect(html).toContain("Add opening hours");
  });

  it("marks a stopped type and the refusal to switch off the last one", () => {
    const html = draw({ stops: { delivery: { from: 0, until: null } }, lastOn: "onsite" });
    expect(card(html, "delivery")).toContain("Stopped");
    expect(card(html, "onsite")).toContain("Keep at least one order type on.");
  });
});

describe("the notice before the Publish that starts ordering times", () => {
  const on = { publish: vi.fn(), change: vi.fn(), cancel: vi.fn() };

  it("offers Publish, Change the times and Cancel", () => {
    expect(noticeContent("en", false, on)).toMatchObject({ title: "Orders will follow your hours", actions: [{ label: "Publish" }, { label: "Change the times" }, { label: "Cancel" }] });
    expect(noticeContent("ar", false, on)).toMatchObject({ title: "الطلبات هتمشي على مواعيدك", actions: [{ label: "نشر" }, { label: "غيّر المواعيد" }, { label: "إلغاء" }] });
    expect(noticeContent("en", true, on).actions.map((action) => action.label)).toEqual(["Try again", "Cancel"]);
  });

  it("publishes at once when nothing starts, asks first when it does, and publishes nothing when the check fails", async () => {
    const run = async (read: () => Promise<OwnerOrderModes>) => {
      const publish = vi.fn(), ask = vi.fn();
      await publishAfterNotice(read, publish, ask, NOW);
      return [publish.mock.calls.length, ask.mock.calls];
    };
    expect(await run(async () => data)).toEqual([0, [[false]]]);
    expect(await run(async () => ({ ...data, followsTimes: true }))).toEqual([1, []]);
    expect(await run(async () => Promise.reject(new Error("offline")))).toEqual([0, [[true]]]);
  });
});
