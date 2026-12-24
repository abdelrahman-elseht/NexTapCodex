// The needs shared by the topic documents. Live orders, the ring and cashier phones start where the Worker's cashierRing
// feature does; the page must also take orders in the store.
import type { Need } from "../types";

export const ORDERS: Need = { feature: "cashierRing", store: true };
export const STAMPS: Need = { feature: "loyalty", store: true, setting: "loyalty" };
export const CART: Need = { feature: "cart" };
