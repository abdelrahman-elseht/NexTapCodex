// Covers special menus in the owner app (apps/owner/screens/catalog/menu-times/menu*.ts*, what-runs.tsx, served-view.ts, merge-draft.ts): a menu
// the bot made opens and saves as it was, one made in the app equals the bot's, the dates a weekly menu is left out on, ending and using again,
// what the Served box says, and the page's lines. Excludes which menu wins (tests/unit/special-menus.test.ts), plain times (menu-times.test.tsx)
// and layout, which needs a browser.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { mergeDraft } from "@/apps/owner/screens/catalog/merge-draft";
import { menuAgain, menuForm, menuProblem, newMenu, rivalOf, savedMenu, timeOfMenu, withDays, withWeekly, type MenuForm } from "@/apps/owner/screens/catalog/menu-times/menu-form";
import { asMenu, bringBack, endMenu, isMenu, skipNext, skipsOf } from "@/apps/owner/screens/catalog/menu-times/menus";
import { removeTime } from "@/apps/owner/screens/catalog/menu-times/model";
import MenuTimesPage from "@/apps/owner/screens/catalog/menu-times/page";
import { timeOfForm } from "@/apps/owner/screens/catalog/menu-times/time-sheet";
import { servedCell } from "@/apps/owner/screens/catalog/served-view";
import { shortPrint, withPicks, type SpecialDraft } from "@/workers/phase1-foundation/src/bot/special-menu-draft";
import { planSpecial } from "@/workers/phase1-foundation/src/bot/special-menu-preview";
import { USUAL, validateMenuTimes, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { isSkip } from "@/workers/phase1-foundation/src/domain/special-menu-change";
import { withSpecialMenu } from "@/workers/phase1-foundation/src/domain/special-menu-edit";

const TODAY = "2027-01-01", OPENS = 480, ID = "t-new";
const CAFE = { today: TODAY, date: TODAY, minute: 720, opens: OPENS };
const BREAKFAST: MenuTime = { id: "b", name: { en: "Breakfast", ar: "الفطار" }, hours: [[480, 720]] };
const SUNDAYS: MenuTime = { id: "s", name: { ar: "منيو الأحد", en: "Sunday menu" }, days: [0], hours: [[480, 480]], only: true };
const RAMADAN: MenuTime = { id: "r", name: { ar: "منيو رمضان", en: "Ramadan menu" }, hours: [[1080, 120], [180, 240]], from: "2026-02-18", to: "2026-03-19", stops: ["b"], only: true };
const EVERY_DAY: MenuTime = { id: "e", name: { ar: "منيو خاص", en: "Special menu" }, days: [0, 1, 2, 3, 4, 5, 6], hours: [[480, 480]] };
const category = (id: string, times?: string[]) => ({ id, title: { en: id, ar: id }, ...(times ? { times } : {}) });
const product = (id: string, categoryIds: string[], times?: string[]): CatalogProduct =>
  ({ id, productCode: id, title: { en: id, ar: id }, options: [], priceMinor: 500, visible: id !== "secret", priceVisible: true, categoryIds, ...(times ? { times } : {}) });
const draft = (menuTimes: MenuTime[] = [BREAKFAST, SUNDAYS, RAMADAN, EVERY_DAY]): CatalogDraft => ({ menuTimes, categories: [category("mains"), category("morning", ["b"])],
  products: [product("grill", ["mains"], [USUAL, "s"]), product("fatta", ["mains"], ["r"]), product("secret", ["mains"], [USUAL, "s"]), product("eggs", ["morning"], [USUAL, "r", "e"]),
    product("water", ["morning"], []), product("tea", ["mains"])].map((one) => ({ ...one, times: one.times?.filter((id) => id === USUAL || menuTimes.some((time) => time.id === id)) })).map((one) => one.times?.length || one.id === "water" ? one : { ...one, times: undefined }) as CatalogProduct[] });
const follows = (menu: CatalogDraft) => menu.products.map((one) => one.times ?? null);
const save = (menu: CatalogDraft, form: MenuForm, base: MenuTime | null = null) => savedMenu(menu, { ...timeOfMenu(form, OPENS, menu, base), id: base?.id ?? ID }, form, TODAY);

describe("a menu there is, opened and saved", () => {
  it.each([SUNDAYS, RAMADAN, EVERY_DAY])("$id stays exactly as the bot made it", (time) => {
    const menu = draft(), form = menuForm(menu, time), after = save(menu, form, time);
    expect(after.menuTimes).toEqual(menu.menuTimes);
    expect(follows(after)).toEqual(follows(menu));
  });

  it("changes only what was changed", () => {
    const menu = draft(), renamed = save(menu, { ...menuForm(menu, RAMADAN), en: "Nights" }, RAMADAN);
    expect(renamed.menuTimes![2]).toEqual({ ...RAMADAN, name: { ...RAMADAN.name, en: "Nights" } });
    // the plain window too keeps what it does not ask
    const form = { en: "Alone", ar: "", hours: [[0, 60]] as Array<[number, number]>, days: [0, 1, 2, 3, 4, 5, 6], from: "", to: "", stops: [] };
    expect(timeOfForm(form, "e", [], { ...EVERY_DAY, only: true })).toMatchObject({ days: EVERY_DAY.days, only: true });
  });
});

describe("a menu made in the app equals the bot's", () => {
  const same = (menu: CatalogDraft, form: MenuForm, answers: Omit<SpecialDraft, "step">) => {
    const catalog = asMenu(menu), plan = planSpecial(withPicks({ step: "confirm", ...answers }, new Set(form.on.map(shortPrint))), catalog, { today: TODAY, opens: OPENS })!;
    const bot = withSpecialMenu(catalog, { ...plan.time, id: ID }, plan.on, plan.place), app = save(menu, form);
    expect(app.menuTimes).toEqual(bot.menuTimes);
    expect(follows(app)).toEqual(bot.products.map((one) => one.times ?? null));
    expect(() => validateMenuTimes(app.menuTimes, "en")).not.toThrow();
  };
  const weekend = newMenu("weekend", TODAY), ramadan = newMenu("ramadan", TODAY);

  it("every weekend, the next one only, Ramadan, and one added at some hours", () => {
    same(draft(), { ...weekend, on: ["grill", "tea", "water"] }, { occasion: "days", days: [5, 6], weekly: true, mode: "only" });
    const once = withWeekly(weekend, false, TODAY);
    expect([once.from, once.to]).toEqual(["2027-01-08", "2027-01-09"]);
    same(draft(), { ...once, on: ["tea"] }, { occasion: "days", days: [5, 6], weekly: false, from: once.from, to: once.to, mode: "only" });
    same(draft(), { ...ramadan, on: ["tea", "eggs"] }, { occasion: "ramadan", from: ramadan.from, to: ramadan.to, mode: "only" });
    same(draft([BREAKFAST]), { ...ramadan, only: false, whole: false, hours: [[1080, 120]], on: ["eggs", "tea"] }, { occasion: "ramadan", from: ramadan.from, to: ramadan.to, mode: "added", hours: [1080, 120] });
  });

  it("asks which one runs on the same days, and puts it below the other when told so", () => {
    const sunday = { ...withDays(newMenu("days", TODAY), [0], TODAY), on: ["tea"] };
    expect(sunday.en).toBe("Sunday menu");
    expect(rivalOf(draft(), { ...timeOfMenu(sunday, OPENS, draft(), null), id: ID }, TODAY)?.id).toBe("s");
    for (const winner of ["new", "old"] as const) same(draft(), { ...sunday, winner }, { occasion: "days", days: [0], weekly: true, mode: "only", winner });
  });

  it("is not made without days, or for dates that are over", () => {
    expect(menuProblem(newMenu("days", TODAY), "en", TODAY)).toEqual({ box: "days" });
    expect(menuProblem({ ...newMenu("dates", TODAY), from: "2026-12-01", to: "2026-12-02" }, "en", TODAY)).toEqual({ box: "dates" });
    expect(menuProblem(ramadan, "en", TODAY)).toBeNull();
  });
});

describe("leaving out, ending and using again", () => {
  it("leaves out the next Sunday and brings it back exactly", () => {
    const menu = draft(), left = skipNext(menu, SUNDAYS, CAFE)!, [skip] = skipsOf(left.menuTimes!, "s", TODAY);
    expect(skip).toMatchObject({ from: "2027-01-03", to: "2027-01-03", stops: ["s"] });
    expect(bringBack(left, skip!.id, "s").menuTimes).toEqual(menu.menuTimes);
    // it goes with its menu: nothing could bring it back
    expect(removeTime(left, "s", null).menuTimes!.filter(isSkip)).toEqual([]);
  });

  it("ends one, and uses it again on the next dates of its occasion", () => {
    const ended = endMenu(draft(), SUNDAYS, CAFE), sunday = ended.menuTimes![1]!;
    expect(sunday).toEqual({ ...SUNDAYS, to: "2026-12-31" });
    expect(save(ended, menuAgain(ended, sunday, TODAY), sunday).menuTimes![1]).toEqual(SUNDAYS);
    const again = save(draft(), menuAgain(draft(), RAMADAN, TODAY), RAMADAN);
    expect(again.menuTimes![2]).toEqual({ ...RAMADAN, from: "2027-02-08", to: "2027-03-08" });
    expect(follows(again)).toEqual(follows(draft()));
  });
});

describe("what follows a special menu, on the other screens", () => {
  it("says an item is served as usual and on the menu too", () => {
    const menu = draft(), cell = (at: number) => servedCell(menu.products[at]!, menu.categories, menu.menuTimes!, "en", "2026-03-01");
    expect(cell(0)).toEqual({ label: "Served", value: "All day", more: "Also on Sunday menu" });
    expect(cell(3)).toEqual({ label: "Served", value: "Breakfast", more: "Also on Ramadan menu and Special menu" });
    expect(cell(1)).toEqual({ label: "Own time", value: "Ramadan menu" });
  });

  it("leaves an ended menu out of the Served box, and says an item that is on ended menus alone is not served", () => {
    const over: MenuTime = { id: "wk", name: { en: "Weekend menu", ar: "قائمة الويكند" }, hours: [[OPENS, OPENS]], to: "2026-12-31", only: true };
    const friday: MenuTime = { id: "fri", name: { en: "Friday menu", ar: "قائمة الجمعة" }, hours: [[OPENS, OPENS]], days: [5], only: true };
    const sections = [category("all"), category("late", ["wk"])];
    const cell = (section: string, times?: string[], locale: "en" | "ar" = "en", date = TODAY) =>
      servedCell({ ...draft().products[0]!, categoryIds: [section], times: times ?? null }, sections, [over, friday], locale, date);
    expect(cell("all", [USUAL, "wk"])).toEqual({ label: "Served", value: "All day" });
    expect(cell("all", [USUAL, "wk", "fri"])).toEqual({ label: "Served", value: "All day", more: "Also on Friday menu" });
    expect(cell("all", ["wk"])).toEqual({ label: "Served", value: "Not served now", more: "Weekend menu ended" });
    expect(cell("all", ["wk"], "ar")).toEqual({ label: "يُقدَّم", value: "لا يُقدَّم الآن", more: "انتهى: قائمة الويكند" });
    expect(cell("all", ["wk", "fri"])).toEqual({ label: "Own time", value: "Friday menu" });
    expect(cell("late")).toEqual({ label: "Served", value: "Not served now", more: "Weekend menu ended" });
    expect(cell("late", [USUAL, "fri"])).toEqual({ label: "Served", value: "Friday menu" });
    // its last day still counts
    expect(cell("all", ["wk"], "en", "2026-12-31")).toEqual({ label: "Own time", value: "Weekend menu" });
  });

  it("keeps an item's usual days when the menu was changed somewhere else, and when the special one is deleted", () => {
    const base = draft(), mine = { ...base, products: base.products.map((one) => one.id === "tea" ? { ...one, priceMinor: 700 } : one) };
    expect(follows(mergeDraft(base, mine, structuredClone(base)).draft)).toEqual(follows(base));
    expect(follows(removeTime(base, "s", null))[0]).toBeNull();
  });
});

describe("the page", () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(`${TODAY}T10:00:00Z`) }); });
  afterEach(() => { vi.useRealTimers(); });
  const nothing = () => undefined;
  const page = (menu: CatalogDraft, locale: "en" | "ar" = "en") => renderToStaticMarkup(<MenuTimesPage businessId="b" pageId="p" locale={locale} pageLanguage="en" draft={menu} plan={{ tier: 3, pro: true, features: {}, featureTiers: {} } as never}
    hours={{}} timeZone="Africa/Cairo" open={null} onOpen={nothing} onClose={nothing} typed={{ current: null }} apply={nothing} />).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

  it("lists no left-out date as a menu, says it on its menu, and keeps ended ones apart", () => {
    const left = skipNext(draft(), SUNDAYS, CAFE)!, shown = page(left);
    expect(left.menuTimes!.filter((time) => isMenu(time, left.products)).map((time) => time.id)).toEqual(["s", "r", "e"]);
    expect(shown).not.toContain("day off");
    expect(shown).toContain("Not on Sun 3 Jan|Bring it back");
    expect(shown).toMatch(/Ended\|Ramadan menu\|Ended 19 Mar/);
    expect(page(left, "ar")).toContain("لا تعمل الأحد 3 يناير|أعدها");
  });

  it("says what guests see today and on the next days", () => {
    const shown = page(draft([BREAKFAST, SUNDAYS]));
    expect(shown).toContain("What guests see|Today|Usual menu|Sat 2 Jan|Usual menu|Sun 3 Jan|Sunday menu|Mon 4 Jan to Sat 9 Jan|Usual menu");
    expect(page(draft([BREAKFAST]))).not.toContain("What guests see");
  });
});
