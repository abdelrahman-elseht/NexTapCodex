// Owns the two reads of the Sales page: the daily totals and the regular customers. Apart from sales.ts, so that the sums can be
// used without the owner app's sign-in (the report page in Telegram, ../report/).
import { ownerGet } from "../api";
import type { Regulars, SalesAnswer } from "./sales";

export const loadSales = (businessId: string, pageId: string, all: boolean) => ownerGet<SalesAnswer>(businessId, pageId, `/pager/sales${all ? "?all=1" : ""}`);
export const loadRegulars = (businessId: string, pageId: string, from: string, weekday: number | null) =>
  ownerGet<Regulars>(businessId, pageId,
    `/pager/sales/regulars${from || weekday !== null ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(weekday === null ? {} : { weekday: String(weekday) }) })}` : ""}`);
