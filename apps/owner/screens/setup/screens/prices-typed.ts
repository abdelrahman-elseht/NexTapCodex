// Owns what is typed on the "prices" screen and not saved yet, and saving it. Every letter is kept in this browser as it
// is typed, so a reload, Back or "Finish later" loses nothing; it goes into the menu when its box is left, and a value
// the Worker would refuse stays here, as typed, until it is fixed. A group window left open before Done is kept the
// same way. Excludes the rules (prices-model.ts) and use-menu.ts.
import { useCallback, useRef, useState } from "react";
import { clearedAs } from "@/apps/owner/sign-out/device-data";
import type { CatalogOption } from "@/apps/owner/screens/catalog/catalog-model";
import type { GroupHeld } from "@/apps/owner/screens/catalog/option-flow";
import { useSetup } from "../step";
import { applyTyped, type Typed, type TypedKey } from "./prices-model";
import type { Menu } from "./use-menu";

/** The "Add an item" window as it is being filled. */
export type AddDraft = {
  en: string; ar: string; price: string; sectionId: string | null; sectionEn: string; sectionAr: string;
  imageAssetId?: string | null; imageContentType?: "image/avif" | "image/webp" | null; options: CatalogOption[];
};
export const NO_ADD: AddDraft = { en: "", ar: "", price: "", sectionId: null, sectionEn: "", sectionAr: "", options: [] };

/** A group window with typing in it: of one item, or of the item being added (`at` is "add"). */
export type OpenGroup = { at: string; groupId?: string | undefined; held: GroupHeld };

type Buffer = { items: Record<string, Typed>; add: AddDraft; group?: OpenGroup | undefined };
const keyOf = (businessId: string, pageId: string) => `nextap.setup.prices.${businessId}.${pageId}`;

function read(key: string): Buffer {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<Buffer> | null;
    return { items: saved?.items ?? {}, add: { ...NO_ADD, ...saved?.add }, group: saved?.group };
  } catch { return { items: {}, add: NO_ADD }; }
}

export function useTyped(menuState: Menu) {
  const { businessId, pageId } = useSetup();
  const key = keyOf(businessId, pageId);
  const [buffer, setBuffer] = useState(() => read(key));
  const now = useRef(buffer);
  const menu = useRef(menuState);
  menu.current = menuState;
  /** Changes sent and not answered yet, so leaving a box twice saves once. */
  const sent = useRef(new Set<string>());

  const write = useCallback((change: (buffer: Buffer) => Buffer) => {
    now.current = change(now.current);
    setBuffer(now.current);
    if (clearedAs() === "all") return;
    try { localStorage.setItem(key, JSON.stringify(now.current)); } catch { /* full or blocked: kept for this visit */ }
  }, [key]);

  const type = useCallback((id: string, patch: Typed) => write((all) => ({ ...all, items: { ...all.items, [id]: { ...all.items[id], ...patch } } })), [write]);
  const typeAdd = useCallback((patch: Partial<AddDraft>) => write((all) => ({ ...all, add: { ...all.add, ...patch } })), [write]);
  const clearAdd = useCallback((keep: Partial<AddDraft> = {}) => write((all) => ({ ...all, add: { ...NO_ADD, ...keep } })), [write]);

  const holdGroup = useCallback((at: string, groupId: string | undefined, held: GroupHeld | null) => write((all) =>
    held ? { ...all, group: { at, groupId, held } } : all.group?.at === at ? { ...all, group: undefined } : all), [write]);

  /** Forgets the typed values that still read as `taken` did. */
  const forget = useCallback((id: string, taken: Typed) => write((all) => {
    const left: Typed = { ...all.items[id] };
    for (const field of Object.keys(taken) as TypedKey[]) if (JSON.stringify(left[field]) === JSON.stringify(taken[field])) delete left[field];
    const items = { ...all.items };
    if (Object.keys(left).length) items[id] = left; else delete items[id];
    return { ...all, items };
  }), [write]);

  /** Puts what is typed for one item into the menu. */
  const commit = useCallback((id: string) => {
    const { menu: draft, language, change, mark } = menu.current;
    const typed = now.current.items[id];
    if (!draft || !typed) return;
    const product = draft.products.find((each) => each.id === id);
    if (!product) { forget(id, typed); return; }
    const { used } = applyTyped(draft, product, typed, language);
    if (!used.length) return;
    const taken = Object.fromEntries(used.map((field) => [field, typed[field]])) as Typed;
    const stamp = `${id}:${JSON.stringify(taken)}`;
    if (sent.current.has(stamp)) return;
    if (JSON.stringify(applyTyped(draft, product, taken, language).next) === JSON.stringify(product)) { forget(id, taken); return; }
    sent.current.add(stamp);
    // what the owner typed is no longer in doubt
    mark((marks) => {
      const doubts = (marks.unsure[id] ?? []).filter((doubt) => (doubt === "price" ? !used.includes("price") : !used.includes("en") && !used.includes("ar")));
      const unsure = { ...marks.unsure };
      if (doubts.length) unsure[id] = doubts; else delete unsure[id];
      return { ...marks, unsure };
    });
    void change((latest) => ({ ...latest, products: latest.products.map((each) => (each.id === id ? applyTyped(latest, each, taken, language).next : each)) }))
      .then((saved) => { sent.current.delete(stamp); if (saved) forget(id, taken); });
  }, [forget]);

  const commitAll = useCallback(() => { for (const id of Object.keys(now.current.items)) commit(id); }, [commit]);

  /** Which typed values of an item cannot be saved as they are. */
  const bad = useCallback((id: string): TypedKey[] => {
    const { menu: draft, language } = menu.current;
    const product = draft?.products.find((each) => each.id === id);
    const typed = now.current.items[id];
    return draft && product && typed ? applyTyped(draft, product, typed, language).bad : [];
  }, []);

  return { items: buffer.items, add: buffer.add, group: buffer.group, holdGroup, type, typeAdd, clearAdd, commit, commitAll, bad, forget };
}

export type TypedState = ReturnType<typeof useTyped>;
