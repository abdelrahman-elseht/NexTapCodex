// Owns what a press does to the special menus there are, through the bot's own functions (workers/.../domain/special-menu-change.ts): ending one,
// leaving a weekly one out on its next dates, and bringing it back. Pure. Excludes making or changing one (menu-form.ts) and plain times (model.ts).
import type { Catalog } from "@/workers/phase1-foundation/src/domain/catalog";
import { MAX_MENU_TIMES, USUAL, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { endedSpecialMenu, isSkip, skippedSpecialMenu } from "@/workers/phase1-foundation/src/domain/special-menu-change";
import { isWholeDay, lastDay, nextRun, type CafeNow } from "@/workers/phase1-foundation/src/domain/special-menu-days";
import type { EditedMenu } from "@/workers/phase1-foundation/src/domain/special-menu-edit";
import { skipName } from "@/workers/phase1-foundation/src/domain/special-menu-occasions";
import type { CatalogDraft, CatalogProduct } from "../catalog-model";
import { keptTimes, withStopsIn } from "./model";
import { timeName } from "./words";

/** The draft as the domain reads a menu: a cleared list (null) is none. */
export const asMenu = (draft: CatalogDraft): Catalog => {
  const plain = <R extends { times?: string[] | null }>({ times, ...record }: R) => ({ ...record, ...(times ? { times } : {}) });
  return { ...draft, categories: draft.categories.map(plain), products: draft.products.map((product) => ({ ...plain(product), categoryIds: product.categoryIds ?? [] })) } as unknown as Catalog;
};
/** The draft with the edited menu's times and what each item follows; nothing else of it changes. */
export const withMenu = <D extends CatalogDraft>(draft: D, edited: EditedMenu): D => ({ ...draft, menuTimes: edited.menuTimes, products: draft.products.map((product, at) => {
  const times = edited.products[at]!.times;
  return JSON.stringify(times ?? null) === JSON.stringify(product.times ?? null) ? product : { ...product, times: times ?? null };
}) });

/** A time made as a special menu: the only one while it runs, a whole day, or one that usual items are on too. Its own window changes it. */
export const isMenu = (time: MenuTime, products: readonly CatalogProduct[]): boolean => !isSkip(time)
  && Boolean(time.only || isWholeDay(time) || products.some((product) => product.times?.includes(USUAL) && product.times.includes(time.id)));

export const endMenu = <D extends CatalogDraft>(draft: D, time: MenuTime, cafe: CafeNow): D => withMenu(draft, endedSpecialMenu(asMenu(draft), time.id, lastDay(time, cafe)));

/** The dates a weekly one runs next, which it can be left out on. */
export const nextDates = (times: readonly MenuTime[], time: MenuTime, cafe: CafeNow) => time.to ? null : nextRun(times, time, cafe.date);
/** The menu without the weekly one's next run; null when the list of times is full. */
export function skipNext<D extends CatalogDraft>(draft: D, time: MenuTime, cafe: CafeNow): D | null {
  const dates = nextDates(draft.menuTimes ?? [], time, cafe);
  const edited = dates && skippedSpecialMenu(asMenu(draft), time.id, dates, skipName(timeName(time, "ar")), cafe.date);
  return edited && edited.menuTimes.length <= MAX_MENU_TIMES ? withMenu(draft, edited) : null;
}

/** The dates still to come that it is left out on. */
export const skipsOf = (times: readonly MenuTime[], id: string, date: string): MenuTime[] => times.filter((time) => isSkip(time) && time.stops?.includes(id) && (time.to ?? "") >= date);
export function bringBack<D extends CatalogDraft>(draft: D, skipId: string, id: string): D {
  const times = draft.menuTimes ?? [], others = new Set(times.map((time) => time.id).filter((one) => one !== id));
  return { ...draft, menuTimes: keptTimes(times.map((time) => time.id === skipId ? withStopsIn(time, others) : time)) };
}
