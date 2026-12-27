// Owns the order history CSV (UTF-8 with a BOM so Excel opens Arabic correctly), its times on the café's clock. Writes
// nothing; the screen saves or shares it.
import { cafeZone } from "./safety";
import type { KeptOrder } from "./store";

/** Quotes a cell; a cell that starts like a formula gets a leading ' so a spreadsheet never runs it. */
export function csvCell(value: string): string {
  const safe = "=+-@".includes(value.trimStart().charAt(0)) && value.trim() !== "" ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** A time on the café's clock (the phone's own without a zone), as a spreadsheet sorts it: 2026-12-12 14:05. */
export function localStamp(ms: number, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", ...(timeZone ? { timeZone } : {}) }).formatToParts(ms);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((one) => one.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}`;
}

const copy = {
  en: { head: ["Received", "Type", "Table", "Name", "WhatsApp", "Delivery address or pickup time", "Building / floor / apartment", "Delivery instructions", "Items", "Item count", "Note", "Status", "Check (possible spam)", "Order id"],
    type: { table: "Table", delivery: "Delivery", pickup: "Pickup" }, state: { open: "Open", done: "Done", ignored: "Ignored", stamped: "Stamped", cancelled: "Cancelled" }, byGuest: "Cancelled by guest", yes: "Yes", more: (n: number) => `+${n} more` },
  ar: { head: ["وقت الوصول", "النوع", "الطاولة", "الاسم", "واتساب", "عنوان التوصيل أو وقت الاستلام", "المبنى / الطابق / الشقة", "تعليمات التوصيل", "الأصناف", "عدد القطع", "ملاحظة", "الحالة", "تحقق (قد يكون مزعجًا)", "رقم الطلب"],
    type: { table: "طاولة", delivery: "توصيل", pickup: "استلام" }, state: { open: "مفتوح", done: "تم", ignored: "تم تجاهله", stamped: "مختوم", cancelled: "ملغي" }, byGuest: "ألغاه العميل", yes: "نعم", more: (n: number) => `+${n} أخرى` },
};

/** One item per line: "2× Latte — Size: Large, Milk: Oat". Inside a CSV cell each line shows as its own line in Excel
 * and Numbers (turn on Wrap Text in Excel to see them all). */
export function itemsText(order: KeptOrder, locale: "en" | "ar"): string {
  const comma = locale === "ar" ? "، " : ", ";
  const parts = order.items.map((item) => `${item.q}× ${item.n}${item.o?.length ? ` — ${item.o.join(comma)}` : ""}`);
  if (order.truncated > 0) parts.push(copy[locale].more(order.truncated));
  return parts.join("\n");
}

export function buildOrderCsv(orders: KeptOrder[], locale: "en" | "ar"): string {
  const t = copy[locale];
  const rows = orders.map((order) => [
    localStamp(order.receivedAt, cafeZone(order.pageId)), t.type[order.mode ?? "table"], order.mode ? "" : order.table, order.name, order.phone ?? "", order.details ?? "", order.building ?? "", order.instructions ?? "",
    itemsText(order, locale), String(order.items.reduce((sum, item) => sum + item.q, 0)), order.note, order.byGuest ? t.byGuest : t.state[order.state ?? "open"], order.flagged ? t.yes : "", order.id ?? "",
  ]);
  return `\uFEFF${[t.head, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
