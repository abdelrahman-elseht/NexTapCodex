// Covers that no item choice is lost between the server's notification and the owner's order page: several choices on one item,
// paid extras (in the line's price), and long Arabic names. The service worker copies the payload's items as they are.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { OrderPage } from "@/apps/owner/screens/order-page";
import { cleanPagerOrder, pagerOrderHash, readPagerOrder } from "@/apps/owner/screens/pager-order";
import { formatPagerPayload } from "../../../workers/phase1-foundation/src/domain/pager-push";

const items = [
  { name: "قهوة إسبانيش لاتيه مثلجة بالكراميل المملح والقرفة", quantity: 2, minor: 31000,
    options: ["الحجم: كبير جدًا", "نوع اللبن: لبن الشوفان", "الإضافات: شوت إسبريسو زيادة", "الإضافات: كريمة مخفوقة", "الإضافات: صوص كراميل", "السكر: بدون سكر", "الثلج: ثلج قليل", "درجة الحرارة: بارد جدًا"] },
  { name: "Flat white", quantity: 1, minor: 9500, options: ["Size: Large", "Milk: Oat", "Extras: Extra shot"] },
  { name: "Flat white", quantity: 1, minor: 7000, options: ["Size: Small", "Milk: Whole"] },
];

describe("an order's choices on its page", () => {
  it("shows every choice of every item, and each line's price with its paid extras", () => {
    const payload = JSON.parse(new TextDecoder().decode(formatPagerPayload({ tableNumber: "4", customerName: "منى", items,
      prices: { subtotalMinor: 47500, serviceMinor: 0, taxMinor: 0, deliveryFeeMinor: 0, totalMinor: 47500, currency: "EGP" } }))) as { items: unknown; table: string; name: string };
    const order = cleanPagerOrder({ table: payload.table, name: payload.name, items: payload.items, note: "",
      prices: { subtotal: 47500, service: 0, tax: 0, delivery: 0, total: 47500, currency: "EGP" } });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={[`/owner/x${pagerOrderHash(order)}`]}><OrderPage locale="en" /></MemoryRouter>);
    for (const item of items) {
      expect(html).toContain(item.name);
      for (const option of item.options) expect(html).toContain(option.slice(option.indexOf(": ") + 2));
    }
    for (const price of ["310.00", "95.00", "70.00", "475.00"]) expect(html).toContain(price);
  });

  it("keeps the name of the customer's ready gift, and reads an order without one as before", () => {
    const id = "0d4b7c1e-2f3a-4b5c-8d6e-7f8091a2b3c4", card = { stamps: 3, needed: 8, ready: 1, taken: 2 }, gift = { en: "A free latte", ar: "لاتيه مجاني" };
    const read = (raw: Record<string, unknown>) => readPagerOrder(pagerOrderHash(cleanPagerOrder({ id, table: "4", items: [], card: raw })))?.card;
    expect(read({ ...card, gift })).toEqual({ ...card, gift });
    expect(read(card)).toEqual(card);
    for (const broken of [{ ...card, gift: { en: "A free latte" } }, { ...card, gift: "latte" }]) expect(read(broken)).toEqual(card);
    expect(read({ ...card, ready: 0, gift })).toEqual({ ...card, ready: 0 });
    expect(read({ ...card, gift: { en: "x".repeat(90), ar: "ع" } })?.gift?.en.length).toBeLessThanOrEqual(60);
  });

  it("opens the largest order history can hand it, far bigger than a notification", () => {
    const long = (length: number) => "ق".repeat(length);
    const order = cleanPagerOrder({ table: "4", items: Array.from({ length: 40 }, () => ({ n: long(80), q: 2, o: Array.from({ length: 8 }, () => long(60)), p: 100 })), note: long(100) });
    expect(readPagerOrder(pagerOrderHash(order))?.items).toHaveLength(40);
  });
});
