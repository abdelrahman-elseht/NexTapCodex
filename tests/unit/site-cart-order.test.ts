import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { siteCartSettings } from "../../workers/phase1-foundation/src/profile-ui/site/site-cart-settings";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

// The browser helpers, loaded as the page loads them: profile-cart-routing.js first (it provides profileCartRouting), then cart-order.js.
const publicDir = new URL("../../workers/phase1-foundation/public/profile-assets/", import.meta.url);
const context = createContext({ URL });
runInContext(readFileSync(new URL("profile-cart-routing.js", publicDir), "utf8"), context);
runInContext(readFileSync(new URL("site/cart-order.js", publicDir), "utf8"), context);

interface Line { productId: string; name: string; qty: number; options: Array<{ name: string; value: string; priceMinorDelta?: number }>; priceMinor: number }
interface Choice { id: string; label: string }
interface Group { id: string; label: string; choices: Choice[]; defaultId: string }
interface Product { id: string; name: string; price: number; photo: string; options: Array<Group & { alt?: string; choices: Array<{ id: string; label: string; alt?: string }> }> }
interface Rows { tax: { percent: number; minor: number } | null; service: { percent?: number; minor: number } | null; deliveryFee: { minor: number } | null; deals: unknown[] }
interface Helpers {
  segments(modes: Array<{ id: string; label: { en?: string; ar?: string } }>, language: string): Array<{ id: string; label: string; icon: string }>;
  amounts(lines: Array<{ priceMinor: number; qty: number }>, charges: unknown, modeId: string): { subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; totalMinor: number };
  chargeRows(charges: unknown, modeId: string, computed: unknown): Rows;
  isValidLine(line: Line, products: Product[]): boolean;
  optionsFromKey(key: string, products: Product[]): { productId: string; options: Array<{ name: string; value: string }> };
  itemFromLine(line: Line, products: Product[]): { key: string; name: string; desc: string; price: number; photo: string; qty: number; options: Line["options"]; priceMinor: number };
  toStored(items: unknown[], now: number): { updatedAt: number; lines: Line[] };
  fromStored(saved: unknown, now: number): Line[] | null;
  detailsText(modeId: string, language: string, address: string): string;
  isHandoffDestination(destination: string): boolean;
  whatsappUrl(destination: string, text: string): string;
  orderMessage(input: unknown): string;
  optionSummary(options: Array<{ name: string; value: string }>, format?: { valueSeparator?: string; groupSeparator?: string }): string;
}
const helpers = (context as unknown as { SiteCartOrder: Helpers }).SiteCartOrder;

const honeyOat: Product = {
  id: "honey-oat-latte", name: "Honey oat latte", price: 5.8, photo: "/photo.png",
  options: [
    { id: "milk", label: "Milk", choices: [{ id: "Oat milk", label: "Oat milk" }, { id: "Dairy", label: "Dairy" }], defaultId: "Oat milk" },
    { id: "temp", label: "Temperature", choices: [{ id: "Hot", label: "Hot" }, { id: "Iced", label: "Iced" }], defaultId: "Iced" },
  ],
};
const products = [honeyOat];
const honeyLine: Line = { productId: "honey-oat-latte", name: "Honey oat latte", qty: 2, options: [{ name: "Milk", value: "Oat milk" }, { name: "Temperature", value: "Iced" }], priceMinor: 580 };
const charges = { onsite: { taxPercent: 14, servicePercent: 12 }, delivery: { taxPercent: 14, deliveryFeeMinor: 2500 }, pickup: { taxPercent: 14 } };

describe("cart order helpers", () => {
  it("names each option group so a bare value like No still reads clearly", () => {
    const options = [
      { name: "Warm it up", value: "No" },
      { name: "Add-ons", value: "Butter" },
      { name: "Add-ons", value: "Jam" },
    ];
    expect(helpers.optionSummary(options)).toBe("Warm it up: No · Add-ons: Butter, Jam");
    expect(helpers.optionSummary(options, { valueSeparator: "، " })).toBe("Warm it up: No · Add-ons: Butter، Jam");
    expect(helpers.optionSummary([])).toBe("");
  });

  it("maps the page's order types in cart order with EN/AR labels and icons", () => {
    const segments = helpers.segments([
      { id: "pickup", label: { en: "Pickup", ar: "استلام" } },
      { id: "dine_in", label: { en: "On-site", ar: "داخل المكان" } },
    ], "ar");
    expect(segments).toEqual([
      { id: "pickup", label: "استلام", icon: "bag" },
      { id: "dine_in", label: "داخل المكان", icon: "knife" },
    ]);
    expect(helpers.segments([{ id: "delivery", label: { en: "Delivery" } }], "ar")[0]?.label).toBe("Delivery");
  });

  it("computes tax, service and delivery fee per order type from the page charges", () => {
    const lines = [{ priceMinor: 580, qty: 2 }, { priceMinor: 475, qty: 1 }];
    const onsite = helpers.amounts(lines, charges, "dine_in");
    // subtotal 1635; service round(1635 * 12%) = 196; tax round((1635 + 196) * 14%) = 256
    expect(onsite).toMatchObject({ subtotalMinor: 1635, serviceMinor: 196, taxMinor: 256, deliveryFeeMinor: 0, totalMinor: 2087 });
    expect(helpers.amounts(lines, charges, "delivery")).toMatchObject({ taxMinor: 229, deliveryFeeMinor: 2500, totalMinor: 4364 });
    expect(helpers.amounts(lines, charges, "pickup")).toMatchObject({ serviceMinor: 0, taxMinor: 229, totalMinor: 1864 });
    expect(helpers.amounts(lines, null, "pickup").totalMinor).toBe(1635);
  });

  it("keeps the fractional discounted unit value for the rounded line total", () => {
    expect(helpers.amounts([{ priceMinor: 1002.5, qty: 20 }], null, "pickup")).toMatchObject({ subtotalMinor: 20050, totalMinor: 20050 });
    // a line total over a qty that does not divide it comes back whole (199998 / 90 * 90 is not 199998 in binary floats)
    expect(helpers.amounts([{ priceMinor: 199998 / 90, qty: 90 }], { pickup: { taxPercent: 14 } }, "pickup")).toMatchObject({ subtotalMinor: 199998, totalMinor: 227998 });
  });

  it("taxes a flat on-site service with the subtotal: 4.75 EGP plus a 1.14 service gives 6.71 EGP", () => {
    const flat = { onsite: { taxPercent: 14, serviceFeeMinor: 114 } };
    expect(helpers.amounts([{ priceMinor: 475, qty: 1 }], flat, "dine_in")).toMatchObject({ serviceMinor: 114, taxMinor: 82, totalMinor: 671 });
  });

  it("the demo's on-site service is a percent (owner, Dec 11): 4.75 EGP plus 12% service and 14% tax gives 6.06 EGP", () => {
    const demo = (northsideDemoProfile as BusinessProfileViewModel).orderCharges;
    expect(helpers.amounts([{ priceMinor: 475, qty: 1 }], demo, "dine_in")).toMatchObject({ serviceMinor: 57, taxMinor: 74, totalMinor: 606 });
  });

  it("shows the flat service row without a percent and keeps the percent row for percent service", () => {
    const flat = { onsite: { taxPercent: 14, serviceFeeMinor: 114 } };
    const computed = helpers.amounts([{ priceMinor: 475, qty: 1 }], flat, "dine_in");
    expect(helpers.chargeRows(flat, "dine_in", computed)).toEqual({ tax: { percent: 14, minor: 82 }, service: { minor: 114 }, deliveryFee: null, deals: [] });
    const text = helpers.orderMessage({ language: "en", modeId: "dine_in", details: "Served at your table", orderNo: "NS-1",
      items: [{ ...honeyLine, qty: 1, priceMinor: 475, options: [] }], rows: helpers.chargeRows(flat, "dine_in", computed), totalMinor: 671, currency: "EGP" });
    expect(text).toContain("Service: 1.14 EGP");
    expect(text).not.toContain("Service (");
  });

  it("shows only the rows the charges set", () => {
    const computed = helpers.amounts([{ priceMinor: 1000, qty: 1 }], charges, "dine_in");
    expect(helpers.chargeRows(charges, "dine_in", computed)).toEqual({
      tax: { percent: 14, minor: computed.taxMinor }, service: { percent: 12, minor: computed.serviceMinor }, deliveryFee: null, deals: [],
    });
    expect(helpers.chargeRows(charges, "pickup", computed)).toEqual({ tax: { percent: 14, minor: computed.taxMinor }, service: null, deliveryFee: null, deals: [] });
  });

  it("treats a line as valid only while the catalog offers the same product and options, whatever its price", () => {
    expect(helpers.isValidLine(honeyLine, products)).toBe(true);
    expect(helpers.isValidLine({ ...honeyLine, productId: "gone" }, products)).toBe(false);
    // a reprice never leaves a line out of the total: it takes today's price (below)
    expect(helpers.isValidLine({ ...honeyLine, priceMinor: 600 }, products)).toBe(true);
    expect(helpers.isValidLine({ ...honeyLine, options: [{ name: "Milk", value: "Almond" }] }, products)).toBe(false);
    expect(helpers.isValidLine({ ...honeyLine, options: [{ name: "Size", value: "Oat milk" }] }, products)).toBe(false);
  });

  it("gives a repriced line today's price, stored whole and painted exact, so its row and the total agree", () => {
    const stale = { ...honeyLine, priceMinor: 500 };
    expect(helpers.itemFromLine(stale, products)).toMatchObject({ price: 5.8, priceMinor: 580 });
    // a percentage offer's unit keeps its fraction on the page and is stored as whole minor units
    expect(helpers.itemFromLine(stale, [{ ...honeyOat, price: 10.0250000001 }])).toMatchObject({ price: 10.0250000001, priceMinor: 1003 });
  });

  it("leaves a line as it was saved while its item is sold out, gone or without its option", () => {
    const stale = { ...honeyLine, priceMinor: 500 };
    for (const catalog of [[{ ...honeyOat, soldOut: true }], [], [{ ...honeyOat, options: [] }]]) {
      expect(helpers.itemFromLine(stale, catalog)).toMatchObject({ price: 5, priceMinor: 500 });
    }
  });

  it("never gives a bundle line the price of another offer standing in its place", () => {
    const bundle: Product = { id: "__bundle_offer_0", name: "A little extra", price: 20, photo: "/offer.png", options: [] };
    const saved: Line = { productId: bundle.id, name: bundle.name, qty: 1, options: [], priceMinor: 1800 };
    // the same offer, repriced
    expect(helpers.itemFromLine(saved, [bundle])).toMatchObject({ price: 20, priceMinor: 2000 });
    // saved on the other language's page at the same price: the same offer, named in this language
    expect(helpers.itemFromLine({ ...saved, priceMinor: 2000 }, [{ ...bundle, name: "إضافة" }])).toMatchObject({ name: "إضافة", priceMinor: 2000 });
    // another name at another price: kept as saved, and not orderable
    const other = [{ ...bundle, name: "Breakfast box", price: 90 }], kept = helpers.itemFromLine(saved, other);
    expect(kept).toMatchObject({ name: "A little extra", price: 18, priceMinor: 1800 });
    expect(helpers.isValidLine(kept as unknown as Line, other)).toBe(false);
  });

  it("treats a line as invalid while its item is sold out, so the order waits for the guest to review the cart", () => {
    expect(helpers.isValidLine(honeyLine, products.map((product) => ({ ...product, soldOut: true })))).toBe(false);
  });

  it("accepts a bundle as a single catalog priced line for WhatsApp ordering", () => {
    const bundle: Product = { id: "__bundle_offer_0", name: "A little extra", price: 20, photo: "/offer.png", options: [] };
    const line: Line = { productId: bundle.id, name: bundle.name, qty: 1, options: [], priceMinor: 2000 };
    expect(helpers.isValidLine(line, [bundle])).toBe(true);
    const amounts = helpers.amounts([line], null, "pickup");
    expect(amounts.totalMinor).toBe(2000);
    expect(helpers.orderMessage({ language: "en", modeId: "pickup", details: "Pickup", orderNo: "B-1", items: [line], rows: helpers.chargeRows(null, "pickup", amounts), totalMinor: amounts.totalMinor, currency: "EGP" }))
      .toContain("A little extra × 1 — 20.00 EGP");
  });

  it("adds the customer's special instructions as a Note line after the details, only when written", () => {
    const order = { modeId: "pickup", details: "Pickup", orderNo: "B-2", items: [], rows: helpers.chargeRows(null, "pickup", helpers.amounts([], null, "pickup")), totalMinor: 0, currency: "EGP" };
    expect(helpers.orderMessage({ ...order, language: "en", note: "No sugar please" })).toContain("Details: Pickup\nNote: No sugar please\n");
    expect(helpers.orderMessage({ ...order, language: "ar", note: "بدون سكر" })).toContain("ملاحظة: بدون سكر");
    expect(helpers.orderMessage({ ...order, language: "en" })).not.toContain("Note:");
  });

  it("adds the customer's name and delivery instructions after the details, each only when written", () => {
    const order = { modeId: "delivery", details: "12 Main St, Apt 4", orderNo: "B-3", items: [], rows: helpers.chargeRows(null, "delivery", helpers.amounts([], null, "delivery")), totalMinor: 0, currency: "EGP" };
    expect(helpers.orderMessage({ ...order, language: "en", name: "Mona", instructions: "Ring twice", note: "Extra napkins" }))
      .toContain("Details: 12 Main St, Apt 4\nName: Mona\nDelivery instructions: Ring twice\nNote: Extra napkins\n");
    expect(helpers.orderMessage({ ...order, language: "ar", name: "منى", instructions: "اضغط الجرس" })).toContain("الاسم: منى\nتعليمات التوصيل: اضغط الجرس");
    const plain = helpers.orderMessage({ ...order, language: "en" });
    expect(plain).not.toContain("Name:");
    expect(plain).not.toContain("Delivery instructions:");
  });

  it("reads a catalog key into the product id and options by group title", () => {
    expect(helpers.optionsFromKey("honey-oat-latte|Oat milk|Iced", products)).toEqual({
      productId: "honey-oat-latte", options: [{ name: "Milk", value: "Oat milk" }, { name: "Temperature", value: "Iced" }],
    });
    expect(helpers.itemFromLine(honeyLine, products)).toMatchObject({ key: "honey-oat-latte|MilkOat milk|TemperatureIced", price: 5.8, photo: "/photo.png", qty: 2 });
  });

  it("stores the cart in the old runtime's format and reads it back within a week", () => {
    const now = Date.parse("2026-12-08T12:00:00Z");
    const stored = helpers.toStored([{ ...helpers.itemFromLine(honeyLine, products), productId: "honey-oat-latte", name: "Honey oat latte", options: honeyLine.options, priceMinor: 580, qty: 2 }], now);
    expect(stored).toEqual({ updatedAt: now, lines: [{ productId: "honey-oat-latte", name: "Honey oat latte", quantity: 2, options: honeyLine.options, priceMinor: 580 }] });
    expect(helpers.fromStored(JSON.parse(JSON.stringify(stored)), now + 1000)).toEqual([
      expect.objectContaining({ productId: "honey-oat-latte", qty: 2, priceMinor: 580 }),
    ]);
    expect(helpers.fromStored(stored, now + 8 * 24 * 60 * 60 * 1000)).toBeNull();
    expect(helpers.fromStored({ updatedAt: now, lines: "bad" }, now)).toBeNull();
    expect(helpers.fromStored(null, now)).toBeNull();
  });

  it("keeps a line added on the English page counted and editable after switching to Arabic", () => {
    // catalog-data.js gives each group and choice the other language's label (alt)
    const honeyOatEn: Product = { ...honeyOat, options: [
      { ...honeyOat.options[0]!, alt: "الحليب", choices: [{ id: "Oat milk", label: "Oat milk", alt: "حليب الشوفان" }, { id: "Whole milk", label: "Whole milk", alt: "حليب عادي" }] },
      { ...honeyOat.options[1]!, alt: "الحرارة", choices: [{ id: "Hot", label: "Hot", alt: "ساخن" }, { id: "Iced", label: "Iced", alt: "مثلج" }] },
    ] };
    const honeyOatAr: Product = { ...honeyOat, name: "لاتيه الشوفان بالعسل", options: [
      { id: "milk", label: "الحليب", alt: "Milk", choices: [{ id: "حليب الشوفان", label: "حليب الشوفان", alt: "Oat milk" }, { id: "حليب عادي", label: "حليب عادي", alt: "Whole milk" }], defaultId: "حليب الشوفان" },
      { id: "temp", label: "الحرارة", alt: "Temperature", choices: [{ id: "ساخن", label: "ساخن", alt: "Hot" }, { id: "مثلج", label: "مثلج", alt: "Iced" }], defaultId: "مثلج" },
    ] };
    const now = 1_000;
    // a cart saved on the English page by the code before this fix: exactly what is in the guest's storage
    const savedBeforeFix = { updatedAt: now, lines: [{ productId: "honey-oat-latte", name: "Honey oat latte", quantity: 2, priceMinor: 580,
      options: [{ name: "Milk", value: "Oat milk", priceMinorDelta: 0 }, { name: "Temperature", value: "Iced", priceMinorDelta: 0 }] }] };
    const [line] = helpers.fromStored(JSON.parse(JSON.stringify(savedBeforeFix)), now)!;
    const arabic = helpers.itemFromLine(line!, [honeyOatAr]);
    expect(arabic.name).toBe("لاتيه الشوفان بالعسل");
    expect(arabic.options.map(({ name, value }) => [name, value])).toEqual([["الحليب", "حليب الشوفان"], ["الحرارة", "مثلج"]]);
    expect(arabic.key).toBe("honey-oat-latte|الحليبحليب الشوفان|الحرارةمثلج");
    expect(helpers.isValidLine({ ...arabic, productId: "honey-oat-latte" } as Line, [honeyOatAr])).toBe(true);
    // back on the English page, the same line (now saved in Arabic) reads in English again
    const back = helpers.itemFromLine(helpers.fromStored(JSON.parse(JSON.stringify(helpers.toStored([{ ...arabic, productId: "honey-oat-latte" }], now))), now)![0]!, [honeyOatEn]);
    expect(back.options.map(({ value }) => value)).toEqual(["Oat milk", "Iced"]);
    expect(back.name).toBe("Honey oat latte");
    expect(helpers.isValidLine({ ...back, productId: "honey-oat-latte" } as Line, [honeyOatEn])).toBe(true);
    // a line already in the page's language, and one whose option is no longer in the catalog, stay as they are
    expect(helpers.itemFromLine(honeyLine, [honeyOatEn]).options).toEqual(honeyLine.options);
    const gone = { ...line!, options: [{ name: "Milk", value: "Soy milk" }] };
    expect(helpers.itemFromLine(gone, [honeyOatAr]).options).toEqual(gone.options);
  });

  it("drops stored lines that are malformed or out of the quantity limit", () => {
    const now = 1_000;
    const saved = { updatedAt: now, lines: [
      { productId: "a", name: "A", quantity: 1, options: [], priceMinor: 100 },
      { productId: "b", name: "B", quantity: 0, options: [], priceMinor: 100 },
      { productId: "c", name: "C", quantity: 1001, options: [], priceMinor: 100 },
      { productId: "d", name: "D", quantity: 1, options: [{ name: "x" }], priceMinor: 100 },
    ] };
    expect(helpers.fromStored(saved, now)?.map((line) => line.productId)).toEqual(["a"]);
  });

  it("names the details line per order type and takes the address for delivery", () => {
    expect(helpers.detailsText("dine_in", "en", "")).toBe("Served at your table");
    expect(helpers.detailsText("pickup", "en", "")).toBe("The business will confirm pickup time.");
    expect(helpers.detailsText("delivery", "en", "12 main st, cairo, Apt 12")).toBe("12 main st, cairo, Apt 12");
  });

  it("accepts only https wa.me and api.whatsapp.com destinations", () => {
    expect(helpers.isHandoffDestination("https://wa.me/14165550148")).toBe(true);
    expect(helpers.isHandoffDestination("https://api.whatsapp.com/send?phone=1")).toBe(true);
    expect(helpers.isHandoffDestination("http://wa.me/14165550148")).toBe(false);
    expect(helpers.isHandoffDestination("https://example.test/14165550148")).toBe(false);
    expect(helpers.isHandoffDestination("")).toBe(false);
  });

  it("builds the order message as the old public cart did and hands it to WhatsApp", () => {
    const computed = helpers.amounts([{ priceMinor: 580, qty: 2 }], charges, "delivery");
    const text = helpers.orderMessage({
      language: "en", modeId: "delivery", details: "12 main st, cairo, Apt 12", orderNo: "NS-12345",
      items: [honeyLine], rows: helpers.chargeRows(charges, "delivery", computed), totalMinor: computed.totalMinor, currency: "EGP",
    });
    expect(text).toBe([
      "Hello, I would like to ask about:",
      "Fulfilment: Delivery",
      "Order number: #NS-12345",
      "Details: 12 main st, cairo, Apt 12",
      "• Honey oat latte × 2 (Milk: Oat milk, Temperature: Iced) — 11.60 EGP",
      "The business confirms final price and availability.",
      "Taxes (14%): 1.62 EGP",
      "Delivery Fees: 25.00 EGP",
      "Total: 38.22 EGP",
    ].join("\n"));
    const url = new URL(helpers.whatsappUrl("https://wa.me/14165550148", text));
    expect(url.origin + url.pathname).toBe("https://api.whatsapp.com/send");
    expect(url.searchParams.get("phone")).toBe("14165550148");
    expect(url.searchParams.get("text")).toBe(text);
  });
});

describe("site cart settings from the profile view model", () => {
  it("offers the presentation's order types and the page's charges and contact", () => {
    const model = northsideDemoProfile as BusinessProfileViewModel;
    const settings = siteCartSettings(model);
    expect(settings.orderModes.map((mode) => mode.id)).toEqual(["dine_in", "delivery", "pickup"]);
    // the demo's sample checkout offers (demo-order-deals.ts) ride beside the charges
    expect(settings.charges).toEqual({ ...model.orderCharges, deals: model.orderDeals });
    expect(settings.whatsapp).toBe(model.contact.whatsapp);
    expect(settings.business).toEqual({ name: model.businessName, area: model.branches?.[0]?.address });
  });

  it("leaves out order types the presentation does not offer", () => {
    const model = { ...northsideDemoProfile, presentation: { preset: { fulfilmentModes: ["delivery", "pickup"] } } } as unknown as BusinessProfileViewModel;
    expect(siteCartSettings(model).orderModes.map((mode) => mode.id)).toEqual(["delivery", "pickup"]);
  });

  it("leaves out delivery and pickup without a WhatsApp link, since they are sent by WhatsApp (job 7)", () => {
    const off = { ...northsideDemoProfile, contact: { ...northsideDemoProfile.contact, whatsapp: "" } } as BusinessProfileViewModel;
    expect(siteCartSettings(off).orderModes.map((mode) => mode.id)).toEqual(["dine_in"]);
    // with nothing else offered they stay, and the cart says there is no WhatsApp number yet
    const remoteOnly = { ...off, presentation: { preset: { fulfilmentModes: ["delivery", "pickup"] } } } as unknown as BusinessProfileViewModel;
    expect(siteCartSettings(remoteOnly).orderModes.map((mode) => mode.id)).toEqual(["delivery", "pickup"]);
  });
});
