// Owns the rules of the "ready-time" screen of the new setup: the two menu items its example shows, the chips each
// question offers, what a typed number may be, and what of it is kept in this browser until it is saved. The countdown
// itself is the Worker's rule (domain/late-order.ts). Excludes the screen (ready-time.tsx) and its saving
// (ready-time-settings.ts). Pure: no DOM, no network.
import { readWhole } from "@/apps/owner/number-text";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { DEFAULT_READY_MAX, DEFAULT_READY_OFF, LATE_MINUTES_MAX, LATE_MINUTES_MIN, READY_BUFFER_MAX, READY_BUFFER_MIN } from "@/workers/phase1-foundation/src/domain/late-order";
import { PHONE_GAP_MAX, PHONE_GAP_MIN, TABLE_WAITING_MAX, TABLE_WAITING_MIN } from "@/workers/phase1-foundation/src/domain/order-limits";
import { prepMinutesOf } from "@/workers/phase1-foundation/src/domain/prep-time";
import type { Lang } from "./menu-model";

export type Key = "extra" | "untimed" | "red" | "table" | "gap";
export type Values = Partial<Record<Key, number>>;

export const BOUNDS: Record<Key, readonly [number, number]> = {
  extra: [READY_BUFFER_MIN, READY_BUFFER_MAX], untimed: [DEFAULT_READY_OFF, DEFAULT_READY_MAX], red: [LATE_MINUTES_MIN, LATE_MINUTES_MAX],
  table: [TABLE_WAITING_MIN, TABLE_WAITING_MAX], gap: [PHONE_GAP_MIN, PHONE_GAP_MAX],
};

/** The number typed for a setting, or null when it is not a whole number inside its limits. */
export function typedValue(key: Key, text: string): number | null {
  const value = readWhole(text);
  const [min, max] = BOUNDS[key];
  return typeof value === "number" && value >= min && value <= max ? value : null;
}

/** The values with what is typed now over them, so the lines follow the box as it is typed; what cannot be a value yet changes nothing. */
export function withTyped(values: Values, typed: Typed): Values {
  const shown = { ...values };
  for (const [name, text] of Object.entries(typed) as Array<[Key, string]>) {
    const value = typedValue(name, text);
    if (value !== null) shown[name] = value;
  }
  return shown;
}

export const EXTRA_CHIPS = [0, 5, 10] as const;
export const RED_CHIPS = [3, 5, 10] as const;
/** The time for an order with no item time; a saved time of the owner's own is offered beside them. "No countdown" is apart. */
export const untimedChips = (saved: number | undefined): number[] => [...new Set([10, 15, 20, ...(saved ? [saved] : [])])].sort((a, b) => a - b);

export type TimedItem = { name: string; minutes: number };

/** The quickest item with a time and the slowest, as the example's order; empty when no item has one. */
export function exampleItems(menu: CatalogDraft | null, locale: Lang): TimedItem[] {
  const timed = (menu?.products ?? []).flatMap((product) => {
    const minutes = prepMinutesOf(product.details);
    return minutes === null ? [] : [{ name: product.title[locale] || product.title.en || product.title.ar || "", minutes }];
  });
  if (!timed.length) return [];
  const quick = timed.reduce((best, item) => (item.minutes < best.minutes ? item : best));
  // the slowest, or another item when they all take the same
  const slow = timed.reduce((best, item) => (item !== quick && (best === quick || item.minutes > best.minutes) ? item : best), quick);
  return slow === quick ? [quick] : [quick, slow];
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type Typed = Partial<Record<Key, string>>;

export const typedKey = (businessId: string, pageId: string) => `nextap.owner.setup.ready.${businessId}.${pageId}`;

export function readTyped(store: Store | null, key: string): Typed {
  try {
    const saved = JSON.parse(store?.getItem(key) ?? "null") as Typed | null;
    return saved && typeof saved === "object" ? saved : {};
  } catch { return {}; }
}

export function writeTyped(store: Store | null, key: string, typed: Typed): void {
  try {
    if (Object.keys(typed).length) store?.setItem(key, JSON.stringify(typed));
    else store?.removeItem(key);
  } catch { /* storage refused: it lasts as long as the screen */ }
}
