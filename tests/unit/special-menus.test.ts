// Special menus (a menu time with `only`): which one runs, what is off under it and what returns, one list of cases judged by the phone's copy
// of the rule (site/menu-times.js) and by the server's servedAt (domain/menu-times.ts); what an owner may save; what a published page keeps
// of one that ended; the lists of days and clashes; and the words on the card, in the cart and in the server's refusal. Excludes menu times
// without `only` (menu-times.test.ts) and the order route (phase1-menu-times-orders.test.ts).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { publishedMenuTimes, savedMenuTimes, servedAt, specialMenuClashes, specialMenusByDay, USUAL, validateMenuTimes, type MenuTime, type siteMenuTimes } from "../../workers/phase1-foundation/src/domain/menu-times";
import { priceOrder, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { menuMoment, offTimeRefusal } from "../../workers/phase1-foundation/src/domain/order-refused";

const ZONE = "Africa/Cairo";
/** A time on the café's clock: Cairo is UTC+2 in winter. March 5, 2027 is a Friday in the last ten days of Ramadan. */
const cairo = (wall: string) => Date.parse(`${wall}:00+02:00`);
const site = (file: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${file}`, import.meta.url), "utf8");
function phone(data: object = {}, now = 0) {
  const globals: Record<string, unknown> = { __nextapSiteData: { language: "en", menuTimeZone: ZONE, ...data }, clock: now };
  globals.window = globals;
  const vm = createContext(globals);
  runInContext("Date.now = () => clock;", vm);
  for (const file of ["open-status.js", "menu-times.js", "menu-times-view.js"]) runInContext(site(file), vm);
  return globals as { SiteMenuTimes: typeof siteMenuTimes; SiteMenuView: { label(id: string): string; on(id: string): boolean; section(id: string): { on: boolean }; line(s: object): string; nextLine(): string } };
}
const rule = phone().SiteMenuTimes;

// the café opens at 10:00 and may stay open past midnight, so each special day is 10:00 to 10:00
const DAY: MenuTime["hours"] = [[600, 600]];
const breakfast: MenuTime = { id: "b", name: { en: "Breakfast", ar: "الفطور" }, hours: [[480, 720]] };
const weekend: MenuTime = { id: "w", name: { en: "Weekend menu" }, days: [5, 6], hours: DAY, only: true };
const ramadan: MenuTime = { id: "r", name: { en: "Ramadan menu", ar: "قائمة رمضان" }, from: "2027-02-08", to: "2027-03-09", hours: DAY, only: true };
const lastTen: MenuTime = { id: "t", name: { en: "Last ten days" }, from: "2027-02-28", to: "2027-03-09", hours: DAY, only: true };
const oneFriday: MenuTime = { id: "o", name: { en: "This Friday" }, from: "2027-03-05", to: "2027-03-05", hours: DAY, only: true };
const layers = [oneFriday, weekend, breakfast, lastTen, ramadan];
const categories = [{ id: "morning", times: ["b"] }, { id: "drinks" }, { id: "feast", times: ["w"] }];
const item = (id: string, categoryIds: string[], times?: string[]) => ({ id, categoryIds, ...(times ? { times } : {}) });
const products = [item("tea", ["drinks"]), item("water", ["drinks"], []), item("eggs", ["morning"]), item("omelette", ["morning"], [USUAL, "r"]), item("fatta", ["drinks"], [USUAL, "w", "r", "t"]),
  item("grill", ["drinks", "feast"]), item("dates", ["drinks"], ["r"]), item("cake", ["drinks"], ["t"]), item("fish", ["drinks"], ["o"])];

describe("which menu runs, and what is served", () => {
  const usual = "tea water fatta grill";
  const late: MenuTime = { ...weekend, id: "w", days: [4], hours: [[1080, 120]] }, lunch: MenuTime = { ...weekend, hours: [[720, 960]] };
  const stopsWeekend: MenuTime = { ...breakfast, id: "s", from: "2027-01-15", to: "2027-01-15", stops: ["w"] };
  it.each<[string, MenuTime[], string, string]>([
    ["a weekly menu starts", layers, "2027-01-15T10:00", "fatta grill"],
    ["the day before is not over", layers, "2027-01-15T09:59", `${usual} eggs omelette`],
    ["a second day of it, after midnight", layers, "2027-01-17T01:00", "fatta grill"],
    ["it is over, all day things and breakfast are back", layers, "2027-01-17T10:00", `${usual} eggs omelette`],
    ["Ramadan, over the weekend too", layers, "2027-02-12T11:00", "omelette fatta dates"],
    ["Ramadan, the night before the last ten days", layers, "2027-02-28T01:00", "omelette fatta dates"],
    ["the last ten days win over Ramadan", layers, "2027-02-28T10:00", "fatta cake"],
    ["one Friday wins over both", layers, "2027-03-05T10:00", "fish"],
    ["its night, until the café's day ends", layers, "2027-03-06T09:59", "fish"],
    ["the last ten days are back", layers, "2027-03-06T10:00", "fatta cake"],
    ["all are over", layers, "2027-03-10T10:00", `${usual} eggs omelette`],
    ["hours of a part of the day: before", [lunch], "2027-01-15T11:59", usual],
    ["hours of a part of the day: in", [lunch], "2027-01-15T12:00", "fatta grill"],
    ["hours of a part of the day: after", [lunch], "2027-01-15T16:00", usual],
    ["hours past midnight keep the day they started on", [late, { ...oneFriday, from: "2027-01-15", to: "2027-01-15", hours: [[0, 0]] }], "2027-01-15T01:59", "fatta grill"],
    ["and then the next day's menu", [late, { ...oneFriday, from: "2027-01-15", to: "2027-01-15", hours: [[0, 0]] }], "2027-01-15T02:00", "fish"],
    ["two of one rank: the later in the list", [lastTen, { ...oneFriday, from: lastTen.from!, to: lastTen.to! }], "2027-03-01T12:00", "fish"],
    ["one that is stopped that day", [weekend, stopsWeekend], "2027-01-15T12:00", usual],
  ])("%s", (_name, times, wall, expected) => {
    const ids = expected.split(" ").sort(), at = cairo(wall);
    // in a menu that has no breakfast an id of it is an unknown one, all day as before
    const judged = products.filter((one) => times.some((time) => time.id === "b") || !one.categoryIds.includes("morning"));
    const known = judged.filter((one) => !one.times?.length || one.times.includes(USUAL) || one.times.some((id) => times.some((time) => time.id === id)));
    expect(known.filter((one) => rule.state(times, rule.of(one, categories, times), ZONE, at).on).map((one) => one.id).sort()).toEqual(ids);
    const off = servedAt({ menuTimes: times, categories }, ZONE, { at, late: false });
    expect(known.filter((one) => !off(one)).map((one) => one.id).sort()).toEqual(ids);
  });
  it("says what is on in an all day item's place and when it is back, however far", () => {
    const at = cairo("2027-03-05T12:00"), tea = products[0]!;
    expect(rule.state(layers, rule.of(tea, categories, layers), ZONE, at)).toEqual({ on: false, ends: null, starts: 5 * 1440 + 600, id: null, day: "2027-03-05", min: 720, only: "o" });
    const off = servedAt({ menuTimes: layers, categories }, ZONE, { at, late: true });
    expect([off(tea), off(item("x", [], ["t"]))]).toEqual([{ only: true, name: oneFriday.name, next: "2027-03-10T10:00" }, { name: lastTen.name, next: "2027-03-06T10:00" }]);
    // an order for now is still taken 15 minutes into the special menu, as after any end
    expect([14, 16].map((minute) => servedAt({ menuTimes: layers, categories }, ZONE, { at: cairo(`2027-01-15T10:${minute}`), late: true })(tea)?.name.en)).toEqual([undefined, "Weekend menu"]);
  });
});

describe("the days and the clashes", () => {
  it("lists each day's menus, the one that wins first", () => {
    expect(specialMenusByDay(layers, "2027-03-04", "2027-03-06").map(({ date, menus }) => `${date} ${menus}`)).toEqual(["2027-03-04 t,r", "2027-03-05 o,t,r,w", "2027-03-06 t,r,w"]);
    expect(specialMenusByDay(layers, "2027-03-10", "2027-03-10")).toEqual([{ date: "2027-03-10", menus: [] }]);
  });
  it.each<[string, MenuTime[], unknown[]]>([
    ["layers", layers, []],
    ["the same dates", [ramadan, { ...oneFriday, from: ramadan.from!, to: ramadan.to! }], [{ date: "2027-02-08", menus: ["o", "r"] }]],
    ["a shared week day", [weekend, { ...oneFriday, from: undefined, to: undefined, days: [6, 0] } as unknown as MenuTime], [{ date: "2027-01-02", menus: ["o", "w"] }]],
    ["other hours of one day", [{ ...weekend, hours: [[600, 720]] }, { ...weekend, id: "w2", hours: [[720, 900]] }], []],
    ["over already", [{ ...oneFriday, from: "2026-12-01", to: "2026-12-01" }, { ...oneFriday, id: "o2", from: "2026-12-01", to: "2026-12-01" }], []],
  ])("finds what is of one rank: %s", (_name, times, clashes) => { expect(specialMenuClashes(times, "2027-01-01")).toEqual(clashes); });
});

describe("saving and publishing", () => {
  it("takes `only: true`, and no id the rule keeps for itself", () => {
    expect(() => validateMenuTimes(layers.map((time) => ({ ...time, name: { en: "Menu" } })), "en")).not.toThrow();
    for (const wrong of [{ ...weekend, only: false }, { ...weekend, only: "yes" }, { ...weekend, id: USUAL }, { ...weekend, id: "ended" }]) expect(() => validateMenuTimes([wrong], "en")).toThrow("invalid_menu_times");
  });
  it("keeps USUAL beside a menu, and drops it when it is all that is left", () => {
    const stored = { menuTimes: [weekend, ramadan], categories: [], products: [{ id: "fatta", times: [USUAL, "w"] }] }, sent = { categories: [], products: [{ id: "fatta" }] };
    expect(savedMenuTimes(stored, sent)).toMatchObject({ changed: false, products: new Map([["fatta", [USUAL, "w"]]]) });
    expect(savedMenuTimes(stored, { ...sent, menuTimes: [ramadan] }).products.size).toBe(0);
  });
  it("leaves a menu that ended out of the page, and what was on it alone stays off", () => {
    const menu = { menuTimes: layers, categories, products }, at = cairo("2027-07-01T12:00"), saved = JSON.stringify(menu);
    const page = publishedMenuTimes(menu, at), times = page.menuTimes!;
    expect(times.map((time) => time.id)).toEqual(["w", "b", "ended"]);
    for (const shown of [{ ...menu, ...page }, menu /* a page published while they ran */]) {
      const off = servedAt({ menuTimes: shown.menuTimes, categories: shown.categories }, ZONE, { at, late: true });
      const on = shown.products.filter((one) => !off(one)).map((one) => one.id);
      expect(on).toEqual(["tea", "water", "fatta", "grill"]);
      expect(shown.products.filter((one) => rule.state(shown.menuTimes, rule.of(one, shown.categories, shown.menuTimes), ZONE, at).on).map((one) => one.id)).toEqual(on);
    }
    // the only time the menu had, and a section that followed it
    const alone = publishedMenuTimes({ menuTimes: [ramadan], categories: [{ id: "iftar", times: ["r"] }], products: [item("soup", ["iftar"])] }, at);
    expect(servedAt({ menuTimes: alone.menuTimes!, categories: alone.categories! }, ZONE, { at, late: true })(alone.products![0]!)).toMatchObject({ next: null });
    // the saved menu has it still: new dates are all it needs
    expect(JSON.stringify(menu)).toBe(saved);
    // one that just ended stays until its last night is over everywhere
    expect(publishedMenuTimes(menu, cairo("2027-03-10T12:00")).menuTimes!.map((time) => time.id)).toContain("r");
  });
  it("gives a menu without special menus its times and nothing else, and no page a menu nothing is on", () => {
    const dated: MenuTime = { ...breakfast, id: "d", from: "2026-01-01", to: "2026-01-02" };
    expect(publishedMenuTimes({ menuTimes: [breakfast, dated, { ...oneFriday, to: "2099-01-01" }], categories, products: [item("x", [], ["d"])] }, cairo("2027-07-01T12:00"))).toEqual({ menuTimes: [breakfast, dated] });
  });
});

describe("what the guest reads", () => {
  const now = cairo("2027-01-15T12:00"), times = [breakfast, weekend];
  const named = products.map((one) => ({ ...one, title: { en: one.id }, priceMinor: 1000, options: [] }));
  it("greys an all day item until it is back, and keeps a section with an item of the menu on", () => {
    const { SiteMenuView: view } = phone({ catalog: { categories, products: named, menuTimes: times } }, now);
    expect([view.label("tea"), view.label("eggs"), view.label("fatta"), view.on("grill")]).toEqual(["Sunday 10:00 AM", "Sunday 10:00 AM", "", true]);
    expect([view.section("drinks").on, view.section("morning").on, view.nextLine()]).toEqual([true, false, ""]);
    const before = phone({ catalog: { categories, products: named, menuTimes: times } }, cairo("2027-01-13T07:00")).SiteMenuView;   // a Wednesday
    expect([before.line(before.section("drinks")), before.nextLine()]).toEqual(["", "Breakfast from 8:00 AM"]);
  });
  it("is told by the server too, and sold out is said in its place", () => {
    const source = { products: named.map((one) => one.id === "fatta" ? { ...one, soldOutUntilUtc: "2099-01-01T00:00:00Z" } : one), categories, offers: [], liveOffers: null, charges: null, deals: [], best: false, currency: "EGP", menuTimes: times } as unknown as PricingSource;
    const say = (id: string, language: "en" | "ar") => {
      const { lines } = priceOrder(source, [{ id, name: id, quantity: 1 }], { mode: "pickup", now: new Date(now), timeZone: ZONE, language })!;
      return lines[0]!.problem === "sold_out" ? "sold_out" : offTimeRefusal(lines, [{ name: id }], { language, now, timeZone: ZONE, moment: menuMoment(null, now) })?.message;
    };
    expect(say("tea", "en")).toBe("Not served now: tea (Weekend menu only, back Sunday at 10:00 AM). Remove it from your order, then send it again.");
    expect(say("tea", "ar")).toBe("غير متاح الآن: tea (Weekend menu فقط، يعود الأحد الساعة 10:00 ص). احذفه من طلبك ثم أرسله مرة أخرى.");
    expect([say("fatta", "en"), say("grill", "en")]).toEqual(["sold_out", undefined]);
  });
});
