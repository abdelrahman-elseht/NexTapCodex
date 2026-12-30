// Menu times: the one rule that says whether a time is on (public site menu-times.js), run on the phone's copy (the scripts as the page loads
// them) and on the Worker's (domain/menu-times.ts), with the same cases; what an owner may save; what a published page keeps; and the server's
// price of an order with items outside their time (order-pricing.ts, order-code-pricing.ts) and the words the guest reads (order-refused.ts).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { publishedMenuTimes, savedMenuTimes, siteMenuTimes, validateMenuTimes, withoutMenuTimes, type MenuTime } from "../../workers/phase1-foundation/src/domain/menu-times";
import { priceOrder, pricingSource, PRICING_PATHS, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { priceOrderCode } from "../../workers/phase1-foundation/src/domain/order-code-pricing";
import { menuMoment, offTimeRefusal } from "../../workers/phase1-foundation/src/domain/order-refused";
import { siteCatalogData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";
import type { PublishedCatalog } from "../../workers/phase1-foundation/src/domain/catalog";

const phone = createContext({});
for (const file of ["open-status.js", "menu-times.js"]) runInContext(readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${file}`, import.meta.url), "utf8"), phone);
const copies = { phone: (phone as unknown as { SiteMenuTimes: typeof siteMenuTimes }).SiteMenuTimes, server: siteMenuTimes };

const ZONE = "Africa/Cairo";
/** A time on the café's clock: Cairo is UTC+2 in winter. January 12, 2027 is a Tuesday. */
const cairo = (wall: string, offset = "+02:00") => Date.parse(`${wall}:00${offset}`);
const breakfast: MenuTime = { id: "b", name: { en: "Breakfast", ar: "الفطور" }, hours: [[480, 720]] };
const lunch: MenuTime = { id: "l", name: { en: "Lunch", ar: "الغداء" }, hours: [[720, 960]] };
const dinner: MenuTime = { id: "d", name: { en: "Dinner" }, hours: [[1080, 1380]] };
const night: MenuTime = { id: "n", name: { en: "Night" }, days: [4], hours: [[1320, 120]] };
const friday: MenuTime = { id: "f", name: { en: "Friday brunch" }, days: [5], hours: [[600, 900]] };
const ramadan: MenuTime = { id: "r", name: { en: "Ramadan" }, hours: [[1050, 1440 - 1]], from: "2027-02-08", to: "2027-03-09", stops: ["b", "l"] };

describe.each(Object.entries(copies))("the rule, %s's copy", (_name, rule) => {
  const at = (times: MenuTime[], ids: string[], wall: string, offset?: string) => { const { on, ends, starts, id } = rule.state(times, ids, ZONE, cairo(wall, offset)); return { on, ends, starts, id }; };
  const on = (times: MenuTime[], ids: string[], wall: string, offset?: string) => at(times, ids, wall, offset).on;

  it("is off the minute before a start, on at it, on the minute before the end and off at it", () => {
    expect(at([breakfast], ["b"], "2027-01-12T07:59")).toEqual({ on: false, ends: null, starts: 480, id: "b" });
    expect(at([breakfast], ["b"], "2027-01-12T08:00")).toEqual({ on: true, ends: 720, starts: 1440 + 480, id: "b" });
    expect(on([breakfast], ["b"], "2027-01-12T08:01")).toBe(true);
    expect(on([breakfast], ["b"], "2027-01-12T11:59")).toBe(true);
    expect(at([breakfast], ["b"], "2027-01-12T12:00")).toEqual({ on: false, ends: null, starts: 1440 + 480, id: "b" });
    expect(on([breakfast], ["b"], "2027-01-12T12:01")).toBe(false);
  });
  it("says the café's day and minute, so a page knows how long to wait", () => {
    expect(rule.state([breakfast], ["b"], ZONE, Date.parse("2027-01-12T22:30:00Z"))).toMatchObject({ day: "2027-01-13", min: 30, starts: 480 });
  });
  it("runs past midnight on the day it started on", () => {
    expect(on([night], ["n"], "2027-01-14T01:00")).toBe(false);                  // Thursday 1 AM is Wednesday's night
    expect(at([night], ["n"], "2027-01-14T22:00")).toEqual({ on: true, ends: 1440 + 120, starts: 7 * 1440 + 1320, id: "n" });
    expect(at([night], ["n"], "2027-01-15T01:59")).toMatchObject({ on: true, ends: 120 });
    expect(at([night], ["n"], "2027-01-15T02:00")).toMatchObject({ on: false, starts: 6 * 1440 + 1320 });
  });
  it("runs on Friday only", () => {
    expect(at([friday], ["f"], "2027-01-14T11:00")).toEqual({ on: false, ends: null, starts: 1440 + 600, id: "f" });
    expect(on([friday], ["f"], "2027-01-15T11:00")).toBe(true);
    expect(on([friday], ["f"], "2027-01-16T11:00")).toBe(false);
  });
  it("keeps its first and last date, and knows the next start however far", () => {
    const dated: MenuTime = { ...breakfast, from: "2027-01-12", to: "2027-01-13" };
    expect([on([dated], ["b"], "2027-01-11T09:00"), on([dated], ["b"], "2027-01-12T09:00"), on([dated], ["b"], "2027-01-13T11:59"), on([dated], ["b"], "2027-01-14T09:00")]).toEqual([false, true, true, false]);
    expect(at([dated], ["b"], "2027-01-13T09:00")).toMatchObject({ on: true, ends: 720, starts: null });
    expect(at([dated], ["b"], "2027-01-14T09:00")).toEqual({ on: false, ends: null, starts: null, id: null });
    // a last date's night still runs after midnight
    expect(on([{ ...night, days: undefined, to: "2027-01-12" } as unknown as MenuTime], ["n"], "2027-01-13T01:00")).toBe(true);
    expect(at([ramadan], ["r"], "2027-01-12T09:00").starts).toBe(27 * 1440 + 1050);
  });
  it("pauses breakfast on the dates of the time that stops it", () => {
    const menu = [breakfast, lunch, ramadan];
    expect([on(menu, ["b"], "2027-02-07T09:00"), on(menu, ["b"], "2027-02-08T09:00"), on(menu, ["b"], "2027-03-09T09:00"), on(menu, ["b"], "2027-03-10T09:00")]).toEqual([true, false, false, true]);
    // the next breakfast is after the pause: February 8 to March 10 is 30 days
    expect(at(menu, ["b"], "2027-02-08T09:00")).toMatchObject({ starts: 30 * 1440 + 480, id: "b" });
    expect(on(menu, ["r"], "2027-02-08T18:00")).toBe(true);
  });
  it("joins two times of one item, and answers the one that comes next", () => {
    expect(at([breakfast, lunch, dinner], ["b", "l"], "2027-01-12T11:00")).toMatchObject({ on: true, ends: 960, id: "b" });
    expect(at([breakfast, lunch, dinner], ["b", "d"], "2027-01-12T13:00")).toEqual({ on: false, ends: null, starts: 1080, id: "d" });
    expect(at([breakfast, lunch, dinner], ["b", "d"], "2027-01-12T09:00")).toMatchObject({ on: true, ends: 720, starts: 1080 });
  });
  it("takes several hours in one time, and a whole day", () => {
    const two: MenuTime = { ...breakfast, hours: [[480, 600], [900, 960]] };
    expect([on([two], ["b"], "2027-01-12T09:59"), on([two], ["b"], "2027-01-12T10:00"), on([two], ["b"], "2027-01-12T15:00")]).toEqual([true, false, true]);
    const always: MenuTime = { ...breakfast, hours: [[0, 0]] };
    expect(at([always], ["b"], "2027-01-12T00:00")).toEqual({ on: true, ends: null, starts: null, id: "b" });
    expect(at([{ ...always, days: [5] }], ["b"], "2027-01-15T23:59")).toMatchObject({ on: true, ends: 1440 });
  });
  it("follows the wall clock when the clocks change", () => {
    // Cairo skips from 00:00 to 01:00 on Friday April 30, 2027, and repeats 23:00 to 00:00 on Thursday October 28, 2027
    expect([on([breakfast], ["b"], "2027-04-29T07:59"), on([breakfast], ["b"], "2027-04-29T08:00")]).toEqual([false, true]);
    expect([on([breakfast], ["b"], "2027-04-30T07:59", "+03:00"), on([breakfast], ["b"], "2027-04-30T08:00", "+03:00")]).toEqual([false, true]);
    expect([on([breakfast], ["b"], "2027-10-28T08:00", "+03:00"), on([breakfast], ["b"], "2027-10-29T07:59"), on([breakfast], ["b"], "2027-10-29T08:00")]).toEqual([true, false, true]);
    expect([on([night], ["n"], "2027-04-29T23:30"), on([night], ["n"], "2027-04-30T01:30", "+03:00"), on([night], ["n"], "2027-04-30T02:00", "+03:00")]).toEqual([true, true, false]);
  });
  it("is all day with no times, or with none the page has", () => {
    expect(rule.state([], null, ZONE, 0)).toMatchObject({ on: true, ends: null, starts: null });
    expect(on([breakfast], ["gone"], "2027-01-12T20:00")).toBe(true);
  });
  it("reads what an item follows: its own times, else its sections', on while either is", () => {
    const sections = [{ id: "s1", times: ["b"] }, { id: "s2", times: ["d"] }, { id: "s3" }];
    expect(rule.of({ categoryIds: ["s1"] }, sections)).toEqual(["b"]);
    expect(rule.of({ categoryIds: ["s1", "s2"] }, sections)).toEqual(["b", "d"]);
    expect(rule.of({ categoryIds: ["s1", "s3"] }, sections)).toBeNull();
    expect(rule.of({ categoryIds: ["s1"], times: [] }, sections)).toBeNull();
    expect(rule.of({ categoryIds: ["s3"], times: ["l"] }, sections)).toEqual(["l"]);
    expect(rule.of({ categoryIds: [] }, sections)).toBeNull();
  });
});

describe("what an owner may save", () => {
  it("takes the plan's times", () => { expect(() => validateMenuTimes([breakfast, lunch, dinner, night, friday, ramadan], "en")).not.toThrow(); });
  it.each<[string, unknown]>([
    ["no list", {}], ["no name in the page's language", [{ ...breakfast, name: { ar: "الفطور" } }]], ["a blank name", [{ ...breakfast, name: { en: "Breakfast", ar: " " } }]],
    ["no hours", [{ ...breakfast, hours: [] }]], ["a minute past the day", [{ ...breakfast, hours: [[0, 1440]] }]], ["a day twice", [{ ...breakfast, days: [1, 1] }]], ["no day", [{ ...breakfast, days: [] }]],
    ["a date that is not one", [{ ...breakfast, from: "2027-02-30" }]], ["a last date before the first", [{ ...breakfast, from: "2027-02-02", to: "2027-02-01" }]],
    ["two times with one id", [breakfast, breakfast]], ["a stop with no dates", [breakfast, { ...lunch, stops: ["b"] }]], ["a stop of itself", [{ ...ramadan, stops: ["r"] }]],
    ["a stop of a time that is not there", [ramadan]], ["an unknown field", [{ ...breakfast, colour: "red" }]], ["more than 20", Array.from({ length: 21 }, (_, n) => ({ ...breakfast, id: `t${n}` }))],
  ])("refuses %s", (_name, value) => { expect(() => validateMenuTimes(value, "en")).toThrow("invalid_menu_times"); });

  const stored = { menuTimes: [breakfast, lunch], categories: [{ id: "s1", times: ["b"] }, { id: "s2" }], products: [{ id: "eggs", times: ["b", "l"] }, { id: "tea" }] };
  const bare = { categories: [{ id: "s1" }, { id: "s2" }], products: [{ id: "eggs" }, { id: "tea" }] };
  it("keeps everything a save does not name", () => {
    const saved = savedMenuTimes(stored, bare);
    expect(saved).toMatchObject({ menuTimes: stored.menuTimes, changed: false });
    expect([[...saved.categories], [...saved.products]]).toEqual([[["s1", ["b"]]], [["eggs", ["b", "l"]]]]);
    expect(savedMenuTimes(stored, { ...bare, menuTimes: [breakfast, lunch], products: [{ id: "eggs", times: ["l", "b"] }] }).changed).toBe(false);
  });
  it("sees a change, and takes a copy with its times as none", () => {
    expect(savedMenuTimes(stored, { ...bare, products: [{ id: "eggs" }, { id: "tea", times: ["b"] }] }).changed).toBe(true);
    expect(savedMenuTimes(stored, { ...bare, categories: [{ id: "s1", times: null }] })).toMatchObject({ changed: true, categories: new Map() });
    const copy = savedMenuTimes(stored, { categories: [...bare.categories, { id: "s1-copy", times: ["b"] }], products: [...bare.products, { id: "eggs-copy", times: ["b", "l"] }] });
    expect([copy.changed, copy.categories.get("s1-copy"), copy.products.get("eggs-copy")]).toEqual([false, ["b"], ["b", "l"]]);
    expect(savedMenuTimes(stored, { ...bare, products: [{ id: "new", times: ["l"] }] }).changed).toBe(true);
  });
  it("asks for an answer for each section and item that used only the deleted time", () => {
    const gone = () => savedMenuTimes(stored, { ...bare, menuTimes: [lunch] });
    expect(gone).toThrow("menu_time_in_use");
    try { gone(); } catch (error) { expect(error).toMatchObject({ status: 422, details: { categories: ["s1"], products: [] } }); }
    const answered = savedMenuTimes(stored, { ...bare, menuTimes: [lunch], categories: [{ id: "s1", times: null }, { id: "s2" }] });
    expect([[...answered.categories], [...answered.products]]).toEqual([[], [["eggs", ["l"]]]]);
    expect(() => savedMenuTimes(stored, { ...bare, products: [{ id: "tea", times: ["never"] }] })).toThrow("invalid_menu_times");
  });
});

const item = (id: string, categoryIds: string[], extra: Record<string, unknown> = {}) => ({ id, productCode: id, title: { en: id }, options: [], position: 0, statusLabels: {}, imageAssetId: null, categoryIds, priceMinor: 1000, ...extra });
const menu = { pageId: "p", revision: 1, menuTimes: [breakfast, lunch, dinner],
  categories: [{ id: "morning", title: { en: "Morning" }, position: 0, times: ["b"] }, { id: "drinks", title: { en: "Drinks" }, position: 1 }],
  products: [item("eggs", ["morning"]), item("juice", ["morning", "drinks"]), item("steak", ["drinks"], { times: ["d"] }), item("honey", ["morning"], { times: [] }),
    item("tea", ["drinks"], { options: [{ id: "x", title: { en: "Add" }, selection: "multi", max: 2, values: [{ label: { en: "Eggs" }, productId: "eggs" }, { label: { en: "Mint" }, priceMinorDelta: 100 }] }] }),
    item("sold", ["morning"], { soldOutUntilUtc: "2099-01-01T00:00:00Z" })] } as unknown as PublishedCatalog;

describe("what a page carries", () => {
  it("publishes the times something follows, and the ones that stop those", () => {
    expect(publishedMenuTimes({ ...menu, menuTimes: [...menu.menuTimes!, ramadan, friday] }).menuTimes!.map(({ id, stops }) => [id, stops])).toEqual([["b", undefined], ["d", undefined], ["r", ["b"]]]);
    expect(publishedMenuTimes({ menuTimes: [breakfast], categories: [{}], products: [{}] })).toEqual({});
  });
  it("leaves them out below tier 3", () => {
    const plain = withoutMenuTimes(menu);
    expect(JSON.stringify(plain)).not.toMatch(/"times"|menuTimes/);
    expect(plain.products).toHaveLength(6);
  });
  it("puts them in the guest page's data only when the menu has some", () => {
    const data = siteCatalogData(menu, undefined).catalog;
    expect([data.menuTimes!.length, data.categories[0]!.times, data.categories[1]!.times, data.products.find((one) => one.id === "honey")!.times]).toEqual([3, ["b"], undefined, []]);
    expect(JSON.stringify(siteCatalogData(withoutMenuTimes(menu), undefined))).not.toMatch(/imes/);
  });
});

describe("the server's price of an order", () => {
  const source: PricingSource = { products: menu.products as never, categories: menu.categories, offers: [{ productIds: ["eggs", "tea"], title: "Morning deal", priceMinor: 1500, endsAtUtc: "2099-01-01T00:00:00Z" }],
    liveOffers: null, charges: null, deals: [], best: false, currency: "EGP", menuTimes: menu.menuTimes! };
  const price = (ids: Array<string | [string, string[]]>, wall: string, more: Partial<Parameters<typeof priceOrder>[2]> = {}, from = source) => priceOrder(from, ids.map((one) => {
    const [id, options] = typeof one === "string" ? [one, undefined] : one; return { id, name: id, quantity: 1, options }; }), { mode: "pickup", now: new Date(cairo(wall)), timeZone: ZONE, language: "en", ...more })!;
  const problems = (...args: Parameters<typeof price>) => price(...args).lines.map((line) => line.problem ?? "ok");

  it("reads the times in the one published-page read, last, so nothing before it moves", () => {
    expect(PRICING_PATHS.at(-1)).toBe("$.catalog.menuTimes");
    expect(pricingSource(JSON.stringify([[], [], null, null, null, null, null, "EGP", [breakfast]]))!.menuTimes).toEqual([breakfast]);
    expect(pricingSource(JSON.stringify([[], [], null, null, null, null, null, "EGP", null]))).not.toHaveProperty("menuTimes");
  });
  it("takes an order for now up to 15 minutes after the end", () => {
    expect(["2027-01-12T07:59", "2027-01-12T08:00", "2027-01-12T11:59", "2027-01-12T12:14", "2027-01-12T12:15", "2027-01-12T12:16"].map((wall) => problems(["eggs"], wall)[0]))
      .toEqual(["off_time", "ok", "ok", "ok", "ok", "off_time"]);
    expect(price(["eggs", "tea"], "2027-01-12T12:16")).toMatchObject({ totalMinor: 1000, lines: [{ name: "eggs", problem: "off_time", offTime: { name: { en: "Breakfast" }, next: "2027-01-13T08:00" } }, { lineMinor: 1000 }] });
  });
  it("follows an item's own time, and the section that is on", () => {
    expect(problems(["juice", "honey", "steak"], "2027-01-12T13:00")).toEqual(["ok", "ok", "off_time"]);
    expect(problems(["steak"], "2027-01-12T18:00")).toEqual(["ok"]);
    expect(problems(["sold"], "2027-01-12T13:00")).toEqual(["sold_out"]);
  });
  it("judges a later order by the time the guest picked, with nothing after the end", () => {
    const now = "2027-01-12T13:00", at = (wall: string) => ({ served: menuMoment(cairo(wall), undefined, cairo(now), ZONE) });
    expect([problems(["eggs"], now, at("2027-01-13T09:00")), problems(["eggs"], now, at("2027-01-13T12:05")), problems(["eggs"], "2027-01-12T09:00", at("2027-01-12T13:00"))]).toEqual([["ok"], ["off_time"], ["off_time"]]);
    expect(menuMoment(null, "2027-01-13T09:00", cairo(now), ZONE)).toEqual({ at: cairo("2027-01-13T09:00"), late: false });
    expect(menuMoment(null, "2027-01-12T12:00", cairo(now), ZONE)).toEqual({ at: cairo(now), late: true });
  });
  it("has a meal deal on only while every item in it is", () => {
    expect([problems(["__bundle_offer_0"], "2027-01-12T09:00"), problems(["__bundle_offer_0"], "2027-01-12T13:00")]).toEqual([["ok"], ["off_time"]]);
  });
  it("gives no free item and no loyalty gift while it is off", () => {
    const bogo = { ...source, deals: [{ id: "free", kind: "buy_get" as const, on: true, productIds: ["tea"], freeIds: ["eggs"], buy: 1, get: 1 }] };
    expect(price(["tea", "eggs"], "2027-01-12T09:00", {}, bogo)).toMatchObject({ discountMinor: 1000, totalMinor: 1000 });
    expect(price(["tea", "eggs"], "2027-01-12T13:00", {}, bogo)).toMatchObject({ discountMinor: 0, totalMinor: 1000, offers: [] });
    const gift = { on: { deal: { id: "gift", kind: "buy_get" as const, on: true, productIds: ["eggs"], buy: 0, get: 1 } }, name: "Free eggs" };
    expect(price(["tea", "eggs"], "2027-01-12T09:00", { gift }).gift).toMatchObject({ minor: 1000 });
    expect(price(["tea", "eggs"], "2027-01-12T13:00", { gift })).not.toHaveProperty("gift");
  });
  it("has an extra that is a menu item follow its own time", () => {
    expect(price([["tea", ["Add: eggs", "Add: Mint"]]], "2027-01-12T09:00").lines[0]).toMatchObject({ lineMinor: 2100 });
    expect(price([["tea", ["Add: eggs"]]], "2027-01-12T13:00").lines[0]).toMatchObject({ problem: "off_time", soldChoice: "Add: eggs", offTime: { next: "2027-01-13T08:00" } });
    expect(problems([["tea", ["Add: Mint"]]], "2027-01-12T13:00")).toEqual(["ok"]);
  });
  it("judges a scanned code by the minute it was made, and picks the item that is on among two with one name", () => {
    const scan = (made: string, from = source, name = "eggs") => priceOrderCode(from, [{ name, quantity: 1 }], { mode: "dine_in", now: new Date(cairo("2027-01-12T13:00")), timeZone: ZONE, language: "en", served: { at: cairo(made), late: true } }).lines[0]!;
    expect([scan("2027-01-12T11:50").problem, scan("2027-01-12T12:30").problem]).toEqual([undefined, "off_time"]);
    const twice = { ...source, products: [...source.products, { ...item("eggs-2", ["drinks"], { title: { en: "eggs" }, times: ["d"], priceMinor: 3000 }) } as never] };
    expect([scan("2027-01-12T09:00", twice).lineMinor, scan("2027-01-12T19:00", twice).lineMinor]).toEqual([1000, 3000]);
  });
  it("tells the guest the item, its time and when it is next on, in both languages", () => {
    const now = cairo("2027-01-12T12:16"), say = (ids: Parameters<typeof price>[0], language: "en" | "ar", moment = menuMoment(null, undefined, now, ZONE)) =>
      offTimeRefusal(price(ids, "2027-01-12T12:16", { served: moment }).lines, ids.map((id) => ({ name: String(Array.isArray(id) ? id[0] : id) })), { language, now, timeZone: ZONE, moment });
    expect(say(["tea"], "en")).toBeNull();
    expect(say(["eggs", "tea"], "en")).toEqual({ error: "not_orderable", reason: "off_time", off: [{ name: "eggs", time: "Breakfast", next: "2027-01-13T08:00" }],
      message: "Not served now: eggs (Breakfast, starts tomorrow at 8:00 AM). Remove it from your order, then send it again." });
    expect(say(["eggs", "steak"], "en")!.message).toBe("Not served now: eggs (Breakfast, starts tomorrow at 8:00 AM), steak (Dinner, starts at 6:00 PM). Remove them from your order, then send it again.");
    expect(say(["eggs"], "ar")!.message).toBe("غير متاح الآن: eggs (الفطور، يبدأ غدًا الساعة 8:00 ص). احذفه من طلبك ثم أرسله مرة أخرى.");
    expect(say(["eggs"], "en", menuMoment(cairo("2027-01-16T15:00"), undefined, now, ZONE))!.message).toBe("Not served at the time you chose: eggs (Breakfast, starts Sunday at 8:00 AM). Remove it from your order, then send it again.");
    expect(say(["sold", "eggs"], "en")!.message).toMatch(/^Sold out: sold\. .* Not served now: eggs/);
  });
});
