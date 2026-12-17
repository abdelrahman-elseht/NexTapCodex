// Whether a page takes table (on-site) orders: its order types (GET /order-modes, the owner's choice within the business
// type) include on-site. Waiter tables, waiter sections and the table count only mean something then; a page without
// on-site orders (a pharmacy, a shop, a salon) has its pager answered by the cashier alone (owner, Dec 17 2026).
// The guest side follows the same rule in render-site-page.ts (no waiter page) and cart.js (no group order).
import { useEffect, useState } from "react";
import { ownerGet } from "./api";

/** true or false once read; undefined while loading. A failed read keeps the tables shown, as before this rule. */
export function useTakesTableOrders(businessId: string, pageId: string): boolean | undefined {
  const [takes, setTakes] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setTakes(undefined);
    ownerGet<{ orderModes?: string[] }>(businessId, pageId, "/order-modes")
      .then((value) => { if (!cancelled) setTakes(value.orderModes?.includes("onsite") ?? true); })
      .catch(() => { if (!cancelled) setTakes(true); });
    return () => { cancelled = true; };
  }, [businessId, pageId]);
  return takes;
}
