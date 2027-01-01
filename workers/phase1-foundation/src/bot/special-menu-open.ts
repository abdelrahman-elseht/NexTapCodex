// Owns opening a special menu there is in the steps that make one (special-menu.ts): the answers it was made of, read back from the saved
// time, as a change of it, for another time, or as the start of a menu for one day; and the items that were on it and left the menu since.
// Read only. Excludes the steps, the confirmation (special-menu-preview.ts) and the save.
import type { Catalog } from "../domain/catalog";
import type { MenuTime } from "../domain/menu-times";
import { onMenu } from "../domain/special-menu-change";
import { isWholeDay } from "../domain/special-menu-days";
import type { Occasion } from "../domain/special-menu-occasions";
import { itemName } from "./actions";
import type { ActionContext } from "./chat";
import { shortPrint, withPicks, type SpecialDraft } from "./special-menu-draft";
import { shownName } from "./special-menu-preview";
import { readSpecial } from "./special-menu-read";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** The occasion in its name: Ramadan's dates come from the calendar again. "eid": one of the two, which is asked. */
function occasionOf(time: MenuTime, today: string): Occasion | "eid" | undefined {
  const { occasion } = readSpecial(shownName(time), today).when;
  return occasion === "days" || occasion === "dates" ? undefined : occasion;
}

/** The answers as the saved menu has them. */
function answersOf(catalog: Catalog, time: MenuTime): SpecialDraft {
  const { days, from, to, hours } = time;
  return withPicks({ step: "confirm", days: days ?? (from || to ? undefined : ALL_DAYS), weekly: !from && !to, from, to, ...(isWholeDay(time) ? {} : { hours: hours[0] }), mode: time.only ? "only" : "added",
    base: { id: time.id, name: time.name, ...(hours.length > 1 ? { moreHours: true as const } : {}) } },
  new Set(catalog.products.filter((product) => product.visible && onMenu(catalog, product, time.id)).map((product) => shortPrint(product.id))));
}

export function draftToChange(catalog: Catalog, time: MenuTime, today: string): SpecialDraft {
  const occasion = occasionOf(time, today);
  return { ...answersOf(catalog, time), occasion: !time.from && !time.to ? "days" : occasion && occasion !== "eid" && time.from && time.to ? occasion : "dates" };
}

/** Its items and hours, with its dates asked or proposed anew. */
export function draftToUseAgain(catalog: Catalog, time: MenuTime, today: string): { draft: SpecialDraft; eid: boolean } {
  const draft = answersOf(catalog, time), said = occasionOf(time, today), occasion = said === "eid" ? undefined : said;
  return { eid: said === "eid", draft: { ...draft, edit: true, weekly: undefined, from: undefined, to: undefined, base: { ...draft.base!, again: true }, occasion: occasion ?? (time.days && !time.from ? "days" : "dates") } };
}

/** A new menu for one day, which starts as the one that runs then. */
export const draftForOneDay = (catalog: Catalog, time: MenuTime, name: string | undefined, date?: string): SpecialDraft =>
  ({ ...answersOf(catalog, time), base: undefined, name, days: undefined, weekly: false, occasion: "dates", edit: true, from: date, to: date, step: date ? "confirm" : "dates" });

/** The names of the items on it the last time it was published that are not in the menu any more. */
export async function goneItems(ctx: ActionContext, catalog: Catalog, id: string): Promise<string[]> {
  const row = await ctx.db.prepare(`SELECT cp.snapshot_json FROM catalog_publications cp WHERE cp.page_id=? AND instr(cp.snapshot_json,?)>0 ORDER BY cp.revision DESC LIMIT 1`)
    .bind(catalog.pageId, JSON.stringify(id)).first<{ snapshot_json: string }>();
  if (!row) return [];
  const before = JSON.parse(row.snapshot_json) as Pick<Catalog, "products">, left = new Set(catalog.products.map((product) => product.id));
  return before.products.filter((product) => product.times?.includes(id) && !left.has(product.id)).map(itemName);
}
