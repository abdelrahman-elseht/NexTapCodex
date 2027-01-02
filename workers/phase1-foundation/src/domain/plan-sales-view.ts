// Owns what a plan without Pro gets of a café's sales and orders (owner, 2026-12-30): the last 7 café days, today included.
// Its history is read over those days only (order-history.ts), and Sales is cut down here to each day's money and order count
// and the 3 items that sold most, worked out from the same days. An older or hidden number is left out of the answer, never
// blurred; `locked` says that there is more. Nothing here changes what is saved, so older numbers show once Pro is on.
// Excludes who may ask and which plan has what (routes/owner-order-history.ts, entitlements.ts) and the reads themselves.
import type { DayItem, Money } from "./order-day-summary";
import type { SalesAnswer } from "./order-sales";

/** The café days a plan without Pro reads, today included. */
export const SHORT_DAYS = 7;
export const SHORT_TOP_ITEMS = 3;
/** On an answer that Pro would make longer. */
export type LockedByPro = { pro: true };
export const LOCKED_BY_PRO: LockedByPro = { pro: true };

/** `confirmed` and `money` as on the full answer's days; `unpriced`: confirmed orders with no price. */
export type ShortSalesDay = { day: string; confirmed: number; money: Money; unpriced: number };
/** `name`: as it was last sold; `ar`: its Arabic name on the menu, or `name` when it has none; `minor`: its money. */
export type ShortSalesItem = { name: string; ar: string; quantity: number; minor: number };
export type ShortSalesAnswer = { today: string; days: ShortSalesDay[]; top: ShortSalesItem[]; locked: LockedByPro };

/** A menu item: id, English name, Arabic name. */
type MenuNames = ReadonlyArray<readonly [id: string, en: string, ar: string, ...rest: unknown[]]>;
type Sold = { name: string; id?: string | undefined; members?: string[] | undefined; quantity: number; minor: number };

/** The published menu's items, so Sales can name what never sold and show Arabic names. `1` marks one hidden from guests:
 * it is named, never listed as not sold. */
export function publishedMenuNames(products: string | null): Array<[id: string, en: string, ar: string, hidden?: 1]> {
  try {
    const list = products ? JSON.parse(products) as Array<{ id?: unknown; title?: { en?: string; ar?: string } | string; productCode?: string; visible?: boolean }> : [];
    return list.flatMap((product): Array<[string, string, string, 1?]> => {
      if (typeof product.id !== "string") return [];
      const title = typeof product.title === "string" ? { en: product.title, ar: product.title } : product.title ?? {};
      const en = title.en?.trim() || title.ar?.trim() || product.productCode || "", ar = title.ar?.trim() || en;
      return en ? [product.visible === false ? [product.id, en, ar, 1] : [product.id, en, ar]] : [];
    });
  } catch {
    return [];
  }
}

/** What each item sold, counted as the owner app counts them (apps/owner/order-history/sales.ts): by the menu's id, a meal
 * offer by its name, and a line with no id under the menu item of the same name. The key is the app's too. */
export function itemSums(days: ReadonlyArray<{ items: readonly DayItem[] }>): Map<string, Sold> {
  const items = new Map<string, Sold>();
  for (const day of days) for (const [name, quantity, minor, , extra] of day.items) {   // oldest first: the newest name stays
    const key = extra?.meal ? `m:${name}` : extra?.id ? `i:${extra.id}` : `n:${name}`;
    const item = items.get(key);
    if (item) Object.assign(item, { name, quantity: item.quantity + quantity, minor: item.minor + minor });
    else items.set(key, { name, id: extra?.id, members: extra?.meal && extra.members, quantity, minor });
  }
  const byName = new Map([...items.values()].filter((item) => item.id).map((item) => [item.name, item]));
  for (const [key, item] of items) {
    const same = key.startsWith("n:") ? byName.get(item.name) : undefined;
    if (!same) continue;
    same.quantity += item.quantity;
    same.minor += item.minor;
    items.delete(key);
  }
  return items;
}

/** The menu items guests see that did not sell: not by id, not by name, not inside a meal offer that sold. */
export function itemsNotSold<T extends MenuNames[number]>(days: ReadonlyArray<{ items: readonly DayItem[] }>, menu: readonly T[]): T[] {
  const ids = new Set<string>(), names = new Set<string>();
  for (const day of days) for (const [name, , , , extra] of day.items) {
    names.add(name);
    for (const id of [extra?.id, ...extra?.members ?? []]) if (id) ids.add(id);
  }
  return menu.filter(([id, en, ar, hidden]) => !hidden && !ids.has(id) && !names.has(en) && !names.has(ar));
}

/** The items that sold most. The Telegram bot uses it too. */
export function topItems(days: ReadonlyArray<{ items: readonly DayItem[] }>, menu: MenuNames, limit = SHORT_TOP_ITEMS): ShortSalesItem[] {
  const names = new Map(menu.map(([id, en, ar]) => [id, { en, ar }]));
  const arabic = ({ name, id, members }: Sold): string => {
    if (id) return names.get(id)?.ar ?? name;
    // a meal offer with no title of its own is named after its items
    const parts = (members ?? []).flatMap((member) => names.get(member) ?? []);
    return parts.length && parts.length === members?.length && name === parts.map((part) => part.en).join(" + ") ? parts.map((part) => part.ar).join(" + ") : name;
  };
  return [...itemSums(days).values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)).slice(0, limit)
    .map((item) => ({ name: item.name, ar: arabic(item), quantity: item.quantity, minor: item.minor }));
}

/** Sales without Pro, from a read of the last `SHORT_DAYS` days. Every part is named here, so a part added to the full answer
 * later stays out of this one. */
export function shortSales(sales: SalesAnswer, menu: MenuNames): ShortSalesAnswer {
  return { today: sales.today, top: topItems(sales.days, menu), locked: LOCKED_BY_PRO,
    days: sales.days.map(({ day, confirmed, sales: money }) => ({ day, confirmed, money: money?.total ?? {}, unpriced: money ? money.unpriced : confirmed })) };
}
