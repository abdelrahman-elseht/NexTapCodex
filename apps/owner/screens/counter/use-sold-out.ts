// "Sold out today" on the cashier phone: the live page's items (GET counter/sold-out) and the switch for one of them.
// Read when More is opened and on return to the app; never on a timer, and never while orders are on screen. A change
// shows at once on the customer page; what was not saved, or not shown there yet, is said on the item's own row.
import { useEffect, useRef, useState } from "react";
import { counterCall, newKey } from "./counter-api";

export type MenuTitle = Partial<Record<"en" | "ar", string>>;
export type SoldItem = { id: string; title: MenuTitle; categoryIds: string[]; soldOutUntilUtc?: string };
export type SoldMenu = { published: boolean; categories: Array<{ id: string; title: MenuTitle }>; products: SoldItem[] };
/** Why an item's row asks to be pressed again. `not_shown`: saved, but customers do not see the change yet. */
export type ItemProblem = { kind: "offline" | "failed" | "gone" | "not_shown"; soldOut: boolean };
export type SoldToast = { item: SoldItem; soldOut: boolean };

export const TOAST_MS = 6_000;
export const isSoldOut = (item: SoldItem, now = Date.now()) => Boolean(item.soldOutUntilUtc && Date.parse(item.soldOutUntilUtc) > now);
export const itemName = (title: MenuTitle, ar: boolean) => (ar ? title.ar || title.en : title.en || title.ar) ?? "";

export function useSoldOut(base: string, active: boolean, onSignedOut: () => void) {
  const [menu, setMenu] = useState<SoldMenu | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState<readonly string[]>([]);
  const [problems, setProblems] = useState<Record<string, ItemProblem>>({});
  const [toast, setToast] = useState<SoldToast | null>(null);
  const busy = useRef(new Set<string>());
  // counts changes, so a list read before one of them answered does not put the old state back
  const changes = useRef(0);

  const load = async () => {
    const before = changes.current;
    setLoadFailed(false);
    const reply = await counterCall<SoldMenu>(base + "/sold-out");
    if (!reply.ok) {
      if (reply.status === 401) onSignedOut(); else setLoadFailed(true);
      return;
    }
    if (before === changes.current && Array.isArray(reply.data.products)) setMenu(reply.data);
  };

  useEffect(() => {
    if (!active) { setToast(null); return; }
    const shown = () => { if (document.visibilityState === "visible") void load(); };
    void load();
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [base, active]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const set = async (item: SoldItem, soldOut: boolean, undo = false) => {
    if (busy.current.has(item.id)) return;
    busy.current.add(item.id);
    setSaving([...busy.current]);
    setToast(null);
    changes.current += 1;
    const reply = await counterCall<{ soldOutUntilUtc: string | null; live: boolean }>(
      `${base}/sold-out/${encodeURIComponent(item.id)}`, { soldOut, idempotencyKey: newKey() }, "PUT");
    changes.current += 1;
    busy.current.delete(item.id);
    setSaving([...busy.current]);
    const problem = (kind: ItemProblem["kind"] | null) => setProblems((last) => {
      const next = { ...last };
      if (kind) next[item.id] = { kind, soldOut }; else delete next[item.id];
      return next;
    });
    if (!reply.ok) {
      if (reply.status === 401) onSignedOut();
      else problem(reply.error === "offline" ? "offline" : reply.error === "catalog_product_not_found" ? "gone" : "failed");
      return;
    }
    const until = reply.data.soldOutUntilUtc ?? undefined;
    setMenu((last) => last && { ...last, products: last.products.map((one) => (one.id !== item.id ? one
      : { id: one.id, title: one.title, categoryIds: one.categoryIds, ...(until ? { soldOutUntilUtc: until } : {}) })) });
    problem(reply.data.live ? null : "not_shown");
    if (reply.data.live && !undo) setToast({ item, soldOut });
  };

  const count = menu?.products.filter((item) => isSoldOut(item)).length ?? 0;
  return { menu, loadFailed, load, saving, problems, toast, set, count };
}
export type SoldOut = ReturnType<typeof useSoldOut>;
