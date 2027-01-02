// What the open order's copy buttons write, for pasting into the café's POS.
import { latinDigits } from "../../guest-card-share";
import type { PagerOrder } from "../../pager-order";
import { placeName, type Locale } from "./words";

/** The heading's note. Table: "Ahmed, Table 5". Pickup: "Pickup, Ahmed 482", with the phone's last 3 digits. Delivery: the
 * name, phone and whole address. */
export function posNote(order: PagerOrder, locale: Locale): string {
  const join = (parts: Array<string | undefined>) => parts.filter(Boolean).join(locale === "ar" ? "، " : ", ");
  const place = placeName({ ...order, name: "" }, locale);
  if (!order.mode) return join([order.name, place]);
  if (order.mode === "pickup") return join([place, [order.name, latinDigits(order.phone ?? "").replace(/\D/g, "").slice(-3)].filter(Boolean).join(" ")]);
  return join([order.name, order.phone, order.details, order.building]) || place;
}
