// Whether a page takes table orders: GET /order-modes `tableOrders` (domain/profile-presentation.ts takesTableOrders: a
// "general" page always, other types while on-site is one of their order types). Waiter tables, waiter sections and the
// table count only mean something then; a page without them (a pharmacy, a shop, a salon) has its pager answered by the
// cashier alone (owner, Dec 17 2026). The guest side follows the same rule in render-site-page.ts (no waiter page).
import { useEffect, useState } from "react";
import { ownerGet } from "./api";

/** Reads it once; a failed read or an older answer without `tableOrders` keeps the tables shown, as before this rule. */
export function readTakesTableOrders(businessId: string, pageId: string): Promise<boolean> {
  return ownerGet<{ tableOrders?: boolean }>(businessId, pageId, "/order-modes")
    .then((value) => value.tableOrders ?? true, () => true);
}

/** true or false once read; undefined while loading. */
export function useTakesTableOrders(businessId: string, pageId: string): boolean | undefined {
  const [takes, setTakes] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setTakes(undefined);
    void readTakesTableOrders(businessId, pageId).then((value) => { if (!cancelled) setTakes(value); });
    return () => { cancelled = true; };
  }, [businessId, pageId]);
  return takes;
}
