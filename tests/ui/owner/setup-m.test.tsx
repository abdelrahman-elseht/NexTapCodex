import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { arriveCopy } from "@/apps/owner/screens/setup/screens/arrive-copy";
import { exampleOrder, waysOf } from "@/apps/owner/screens/setup/screens/arrive-model";
import { numberIn, numberWords } from "@/apps/owner/screens/setup/screens/reach-contacts";
import { isAllZeros, recognise } from "@/apps/owner/screens/live-editor/contact/recognise";
import { WhatsappBox } from "@/apps/owner/screens/setup/screens/arrive-parts";
import { readyCopy } from "@/apps/owner/screens/setup/screens/ready-time-copy";
import { exampleItems, readTyped, typedValue, untimedChips, withTyped, writeTyped } from "@/apps/owner/screens/setup/screens/ready-time-model";
import { Example } from "@/apps/owner/screens/setup/screens/ready-time-parts";
import { withPrepMinutes } from "@/workers/phase1-foundation/src/domain/prep-time";

const page = (orderModes?: string[]) => ({ ...(orderModes ? { orderModes } : {}) }) as unknown as ProfileModel;

type Item = { name: string; price?: number; section?: string; minutes?: number };
const menu = (items: Item[]) => ({
  categories: [], revision: 0,
  products: items.map((item, index) => ({
    id: `p${index}`, title: { en: item.name, ar: `${item.name} ع` }, priceMinor: item.price ?? null, categoryIds: [item.section ?? "coffee"],
    ...(item.minutes ? { details: withPrepMinutes(undefined, item.minutes) } : {}),
  })),
}) as unknown as CatalogDraft;

describe("new setup, where orders arrive", () => {
  it("takes the ways to order the page will publish", () => {
    expect(waysOf(page(), null)).toEqual({ delivery: true, pickup: true, tables: true });
    expect(waysOf(page(["pickup"]), "restaurant")).toEqual({ delivery: false, pickup: true, tables: false });
    expect(waysOf(page(["onsite"]), "restaurant")).toEqual({ delivery: false, pickup: false, tables: true });
  });

  it("shows three items from different sections first, with the bill the guest would get", () => {
    const order = exampleOrder(menu([
      { name: "Flat white", price: 9_500 }, { name: "Latte", price: 10_000 }, { name: "No price" },
      { name: "Croissant", price: 7_000, section: "bakery" }, { name: "Toast", price: 6_000, section: "kitchen" },
    ]), { delivery: true, pickup: true, tables: true }, { delivery: { taxPercent: 14, deliveryFeeMinor: 2_000 } }, "en");
    expect(order.items.map((item) => item.name)).toEqual(["Flat white", "Croissant", "Toast"]);
    expect(order).toMatchObject({ mode: "delivery", made: false, totalMinor: 25_650 + 2_000 });
  });

  it("uses example items only while the menu has no priced item, and says pickup when there is no delivery", () => {
    const order = exampleOrder(null, { delivery: false, pickup: true, tables: true }, undefined, "ar");
    expect(order).toMatchObject({ mode: "pickup", made: true, totalMinor: 25_500 });
    expect(order.items[0]!.name).toBe("فلات وايت");
  });

  it("writes the message in the page's own words", () => {
    const html = renderToStaticMarkup(<WhatsappBox t={arriveCopy("en")} locale="en" number="010 0123 4567" unsure={false} unit="EGP" messages={{ total: "To pay" }}
      order={exampleOrder(menu([{ name: "Flat white", price: 9_500 }]), { delivery: true, pickup: false, tables: true }, undefined, "en")} onChange={() => undefined} />);
    expect(html).toContain("On your page&#x27;s WhatsApp");
    expect(html).toContain("To pay: <bdi>95.00 EGP</bdi>");
  });

  it("says what is missing with no number", () => {
    const html = renderToStaticMarkup(<WhatsappBox t={arriveCopy("ar")} locale="ar" number="" unsure={false} unit="ج.م" messages={undefined} order={null} onChange={() => undefined} />);
    expect(html).toContain("بدونه لا يمكن إرسال طلبات التوصيل والاستلام.");
  });

  it("counts phones in Arabic", () => {
    const { others } = arriveCopy("ar");
    expect([others(1), others(2), others(3)]).toEqual(["هاتف واحد مرتبط.", "هاتفان مرتبطان.", "3 هواتف مرتبطة."]);
  });
});

describe("new setup, a number of only zeros", () => {
  it.each(["both", "calls", "whatsapp"] as const)("is refused in the %s box with \"Check this number\"", (key) => {
    expect(numberIn(key, "0000000000")).toEqual({ problem: "number" });
    expect(numberWords("0000000000", "en")).toBe("Check this number.");
  });
});

describe("the add window, a number of only zeros", () => {
  it("is told apart, so the window can say to check it", () => {
    for (const zeros of ["0000000000", "000 000 0000", "+00000000", "٠٠٠٠٠٠٠٠"]) {
      expect(recognise(zeros), zeros).toBeNull();
      expect(isAllZeros(zeros), zeros).toBe(true);
    }
    for (const other of ["01001234567", "0", "abc000", ""]) expect(isAllZeros(other), other).toBe(other === "0");
  });
});

describe("new setup, ready time", () => {
  it("follows a number as it is typed, and keeps the last one while it is not allowed", () => {
    const values = { extra: 5, untimed: 15, red: 5 };
    expect(withTyped(values, { extra: "١٢" })).toEqual({ extra: 12, untimed: 15, red: 5 });
    expect(withTyped(values, { extra: "99", red: "" })).toEqual(values);
  });

  it("words the extra minutes line after what is picked", () => {
    expect(readyCopy("en").extraNote(5)).toBe("We start with 5 extra minutes. Choose more or less.");
    expect(readyCopy("en").extraNote(10)).toBe("10 extra minutes are added. Choose more or less.");
    expect(readyCopy("en").extraNote(1)).toBe("1 extra minute is added. Choose more or less.");
    expect(readyCopy("en").extraNote(0)).toBe("No extra minutes are added. Choose more if you need them.");
    expect(readyCopy("ar").extraNote(2)).toBe("نضيف دقيقتين إضافيتين. اختر أكثر أو أقل.");
    expect(readyCopy("ar").extraNote(10)).toBe("نضيف 10 دقائق إضافية. اختر أكثر أو أقل.");
  });

  it("shows the quickest and the slowest item that have a time", () => {
    const items = exampleItems(menu([{ name: "Flat white", minutes: 10 }, { name: "Water" }, { name: "Focaccia", minutes: 20 }, { name: "Latte", minutes: 15 }]), "en");
    expect(items).toEqual([{ name: "Flat white", minutes: 10 }, { name: "Focaccia", minutes: 20 }]);
    expect(exampleItems(menu([{ name: "Latte", minutes: 10 }, { name: "Mocha", minutes: 10 }]), "en").map((item) => item.name)).toEqual(["Latte", "Mocha"]);
    expect(exampleItems(menu([{ name: "Latte", minutes: 10 }]), "en")).toHaveLength(1);
    expect(exampleItems(menu([{ name: "Water" }]), "en")).toEqual([]);
  });

  it("adds the extra minutes to the longest item, and with no time uses the one for every order", () => {
    const items = [{ name: "Flat white", minutes: 10 }, { name: "Focaccia", minutes: 20 }];
    const timed = renderToStaticMarkup(<Example t={readyCopy("en")} items={items} countdown={{ extra: 5, untimed: 15 }} />);
    expect(timed).toContain("Longest item + 5 extra");
    expect(timed).toContain("25 min");
    const none = renderToStaticMarkup(<Example t={readyCopy("en")} items={[]} countdown={{ extra: 5, untimed: 0 }} />);
    expect(none).toContain("No countdown");
    expect(none).not.toContain("25 min");
    // a plan without the countdown: the item times alone
    expect(renderToStaticMarkup(<Example t={readyCopy("ar")} items={items} countdown={null} />)).not.toContain("data-total");
  });

  it("takes a typed number only inside its limits, Arabic digits included", () => {
    expect([typedValue("extra", "٧"), typedValue("extra", "61"), typedValue("extra", "7.5"), typedValue("extra", "")]).toEqual([7, null, null, null]);
    expect([typedValue("red", "0"), typedValue("red", "240"), typedValue("table", "21"), typedValue("gap", "0")]).toEqual([null, 240, null, 0]);
    expect(untimedChips(30)).toEqual([10, 15, 20, 30]);
    expect(untimedChips(0)).toEqual([10, 15, 20]);
  });

  it("keeps what is typed in the browser until there is nothing left", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } };
    writeTyped(store, "k", { extra: "1" });
    expect(readTyped(store, "k")).toEqual({ extra: "1" });
    writeTyped(store, "k", {});
    expect(kept.size).toBe(0);
  });

  it("words minutes in Arabic by their count", () => {
    const { minutes, longest } = readyCopy("ar");
    expect([minutes(10), minutes(25), longest(2), longest(5)]).toEqual(["10 دقائق", "25 دقيقة", "أطول صنف + دقيقتين", "أطول صنف + 5 دقائق"]);
  });
});
