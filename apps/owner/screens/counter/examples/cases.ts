// The made-up orders of the example page: one per case, as the cashier's tabs would hand them to the real open order
// (../orders/tabs.ts Entry), with times counted back from `now`. First names only, and a phone number nobody has. An id here
// is never a real order's (those are UUIDs). What is said about each is help/topics/example-tours.ts.
import { EXAMPLE_IDS, type ExampleId } from "../../../help/topics/example-tours";
import type { Words } from "../../../help/types";
import type { PagerOrder, PagerOrderItem } from "../../pager-order";
import type { OrderRecord } from "../orders/session";
import type { Entry, Marks, Tab } from "../orders/tabs";
import { tabName } from "../orders/words";

const MIN = 60_000;
/** A number that is clearly nobody's. */
export const SAFE_PHONE = "01000000000";

export type Group = Tab | "problems";
const GROUP: Record<ExampleId, Group> = { table: "new", delivery: "new", pickup: "new", gift: "new", discount: "new", late: "new", number: "new",
  confirmed: "making", making: "making", ready: "ready", "not-told": "ready", got: "ready", later: "later", cancelled: "problems", failed: "problems" };
export const GROUPS: ReadonlyArray<{ id: Group; name: Words }> = [...(["new", "making", "ready", "later"] as const).map((id) => ({ id, name: tabName[id] })),
  { id: "problems", name: { en: "Problems", ar: "مشكلات" } }];

/** What this phone's café has: stamps, and orders that are marked late. */
export type Has = { stamps: boolean; late: boolean };
/** The cases to show, in their groups; one about something the café does not have is left out. */
export const casesIn = (group: Group, has: Has): ExampleId[] =>
  EXAMPLE_IDS.filter((id) => GROUP[id] === group && (has.stamps || (id !== "gift" && id !== "number")) && (has.late || id !== "late"));

/** `tab`: which open order draws it. `kept`: what the screen would know of it by then (../orders/requests.ts Place). */
export type Example = { entry: Entry; tab: Tab; kept?: OrderRecord };

export function exampleOf(id: ExampleId, { ar, now, stamps, lateMinutes }: { ar: boolean; now: number; stamps: boolean; lateMinutes: number }): Example {
  const say = (en: string, arabic: string) => ar ? arabic : en;
  const latte: PagerOrderItem = { n: say("Flat white", "فلات وايت"), q: 2, o: [say("Milk: Oat", "اللبن: شوفان")], p: 19000 };
  const croissant: PagerOrderItem = { n: say("Butter croissant", "كرواسون زبدة"), q: 1, p: 8500 };
  const order = (more: Partial<PagerOrder> = {}, minutes = 1): PagerOrder => ({ id: `example-${id}`, table: "7", name: say("Karim", "كريم"), items: [latte, croissant], note: "", truncated: 0,
    receivedAt: now - minutes * MIN, prices: { subtotal: 27500, service: 0, tax: 0, delivery: 0, total: 27500, currency: "EGP" }, ...more });
  const pickup = (more: Partial<PagerOrder> = {}, minutes = 1) => order({ mode: "pickup", table: "", name: say("Mona", "منى"), phone: SAFE_PHONE, details: say("In 20 minutes", "بعد 20 دقيقة"), ...more }, minutes);
  const entry = (one: PagerOrder, marks: Marks = {}, more: Partial<Entry> = {}): Entry => ({ id: one.id!, key: one.id!, order: one, tag: null, url: null, title: "", body: "", test: false,
    at: one.receivedAt, ringing: false, kept: false, linked: false, marks, hold: null, ...more });
  const kept = (one: PagerOrder, more: Partial<OrderRecord>): OrderRecord => ({ key: one.id!, order: one, marks: {}, group: 0, phone: "", ...more });
  const done = (minutes: number): Marks => ({ state: "done", doneAt: now - minutes * MIN });

  switch (id) {
    case "table": return { tab: "new", entry: entry(order({ note: say("No sugar, please", "بدون سكر من فضلك") })) };
    case "delivery": return { tab: "new", entry: entry(order({ mode: "delivery", table: "", name: say("Laila", "ليلى"), phone: SAFE_PHONE, details: say("12 Garden Street", "12 شارع الحديقة"),
      building: say("Floor 3, flat 5", "الدور 3، شقة 5"), prices: { subtotal: 27500, service: 0, tax: 0, delivery: 2500, total: 30000, currency: "EGP" } })) };
    case "pickup": return { tab: "new", entry: entry(pickup(stamps ? { stamp: true } : {})) };
    case "gift": return { tab: "new", entry: entry(order({ card: { stamps: 2, needed: 8, ready: 1, taken: 0, gift: { en: "Free coffee", ar: "قهوة مجانية" } } })) };
    case "discount": return { tab: "new", entry: entry(order({ offers: [say("Discount 10%", "خصم 10%")], offerMinors: [2750], prices: { subtotal: 27500, service: 0, tax: 0, delivery: 0, total: 24750, currency: "EGP" } })) };
    case "late": return { tab: "new", entry: entry(order({}, lateMinutes + 3)) };
    case "number": return { tab: "new", entry: entry(order({ stampByPhone: true })) };
    case "confirmed": return { tab: "making", entry: entry(order(), {}, { hold: "held", holdAction: "done" }) };
    case "making": {
      const one = pickup({ readyInMinutes: 15, ...(stamps ? { stamp: true } : {}) }, 6);
      return { tab: "making", entry: entry(one, done(5)), ...(stamps ? { kept: kept(one, { reply: { stamp: { ok: true, eventId: "example", card: { firstName: one.name, stamps: 4, stampsNeeded: 8, rewardsReady: 0 }, rewardEn: "", rewardAr: "" } } }) } : {}) };
    }
    case "ready": { const one = order({}, 16); return { tab: "ready", entry: entry(one, { ...done(15), readyAt: now - 2 * MIN }), kept: kept(one, { ready: { told: true, open: false } }) }; }
    case "not-told": { const one = pickup({}, 16); return { tab: "ready", entry: entry(one, { ...done(15), readyAt: now - 2 * MIN }), kept: kept(one, { ready: { told: false, open: false } }) }; }
    case "got": return { tab: "ready", entry: entry(order({}, 20), { ...done(19), readyAt: now - 6 * MIN, gotAt: now - MIN }) };
    // still long before its start, so its time to start never comes while it is on screen
    case "later": { const one = pickup({ details: say("In 3 hours", "بعد 3 ساعات") }, 30); return { tab: "later", entry: entry(one, done(29), { booked: { due: now + 180 * MIN, start: now + 165 * MIN, listed: true } }) }; }
    case "cancelled": return { tab: "new", entry: entry(order({}, 3), { state: "cancelled", byGuest: true }) };
    case "failed": return { tab: "new", entry: entry(order({}, 2), {}, { hold: "failed", holdAction: "done", problem: "failed" }) };
  }
}
