import { describe, expect, it } from "vitest";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import type { Program } from "@/apps/owner/screens/counter/counter-api";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { addList, readList } from "@/apps/owner/screens/setup/screens/menu-model";
import {
  answersOf, canStack, newOwn, offerIdeas, offerItems, offerMenu, offerTitle, sectionsOf, toDeal, repeats, withOffers, NO_MEMORY,
} from "@/apps/owner/screens/setup/screens/offers-model";
import { keptNames } from "@/apps/owner/screens/live-editor/checkout-offers/offer-model";
import { billOf, exampleLine } from "@/apps/owner/screens/setup/screens/offers-bill";
import { cardOf, freeChoices, lineUnder, pickedName } from "@/apps/owner/screens/setup/screens/stamps-model";
import { validateOrderDeals, type OrderDeal } from "@/workers/phase1-foundation/src/domain/order-deals";

const empty = (): CatalogDraft => ({ categories: [], products: [], revision: 0 }) as unknown as CatalogDraft;
const catalog = () => addList(empty(), readList("Coffee:\nFlat white 95\nCappuccino 90\nSpanish latte 110\nEspresso 60\nBakery:\nButter croissant 52\nCinnamon roll 70"), "en");
const delivery = { offered: true, feeMinor: 2000 };
const none = { offered: false, feeMinor: 0 };
const page = (deals?: OrderDeal[]) => ({
  language: "en", orderModes: ["onsite", "delivery"], orderCharges: { onsite: { taxPercent: 14 }, delivery: { taxPercent: 14, deliveryFeeMinor: 2000 } },
  ...(deals ? { orderDeals: deals } : {}),
}) as unknown as ProfileModel;

// one menu for every test: each reading of a list gives new ids
const draft = catalog();

function cafe(where = delivery) {
  const menu = offerMenu(draft);
  const words = { menu, sections: sectionsOf(draft), unit: "EGP" };
  return { draft, menu, words, ideas: offerIdeas(draft, menu, where) };
}
const dealsOf = (ids: string[], where = delivery) => {
  const { words, ideas } = cafe(where);
  return ids.map((id) => toDeal(ideas.find((idea) => idea.id === id)!, words, "en", "en") as OrderDeal);
};

describe("new setup, offers: the ideas", () => {
  it("proposes three from the menu, each with its name and a money example in both languages", () => {
    const { words, ideas } = cafe();
    expect(ideas.map((idea) => [offerTitle(idea, words, "en"), exampleLine(idea, words, delivery, "en")])).toEqual([
      ["3 coffees, pay for 2", "3 × Flat white: 285 becomes 190"],
      ["10% off orders from 200", "An order of 320 becomes 288"],
      ["Free delivery from 300", "Delivery of 20 becomes free"],
    ]);
    expect(ideas.map((idea) => offerTitle(idea, words, "ar"))).toEqual(["3 قهوة وادفع ثمن 2", "خصم 10% على الطلبات من 200", "توصيل مجاني من 300"]);
  });

  it("offers a pairing from the menu instead when the café does not deliver", () => {
    const { words, ideas } = cafe(none);
    expect(offerTitle(ideas[2]!, words, "en")).toBe("Butter croissant at half price with a coffee");
    expect(exampleLine(ideas[2]!, words, none, "en")).toBe("Flat white + Butter croissant: 147 becomes 121");
  });

  it("makes offers the page accepts", () => {
    expect(() => validateOrderDeals(dealsOf(["setup-buy", "setup-percent", "setup-delivery"]))).not.toThrow();
    expect(() => validateOrderDeals(dealsOf(["setup-together"], none))).not.toThrow();
    const { menu, words } = cafe();
    const own = newOwn(menu, [], 1_700_000_000_000);
    expect(() => validateOrderDeals([toDeal(own.draft, words, "en", "en") as OrderDeal])).not.toThrow();
    expect(answersOf(own.draft)).toEqual(own.answers);
  });

  it("saves a ready-made name in both languages and a typed one in one", () => {
    const { words, ideas } = cafe();
    const both = { ...words, otherUnit: "ج.م" };
    const percent = ideas.find((idea) => idea.id === "setup-percent")!;
    const made = toDeal(percent, both, "en", "en") as OrderDeal;
    expect([made.name, made.i18n]).toEqual(["10% off orders from 200", { ar: { name: "خصم 10% على الطلبات من 200" } }]);
    expect(() => validateOrderDeals([made])).not.toThrow();
    expect(toDeal(percent, both, "ar", "en")).toMatchObject({ name: "خصم 10% على الطلبات من 200", i18n: { en: { name: "10% off orders from 200" } } });
    expect(toDeal({ ...percent, name: "Morning deal" }, both, "en", "en")).not.toHaveProperty("i18n");
    // the same offer saved earlier with one name still counts as this one
    expect(repeats(made, [{ ...(toDeal({ ...percent, name: "Ten off" }, both, "en", "en") as OrderDeal), id: "old" }], "en")).toBe(true);
    expect(keptNames(made, made.name!)).toEqual({ i18n: made.i18n });
    expect(keptNames(made, "Ten off")).toEqual({});
  });

  it("works out the guest's bill as the cart would", () => {
    const { menu } = cafe();
    const bill = billOf(dealsOf(["setup-buy", "setup-percent"]), false, page(), menu, "en", "EGP");
    expect(bill.lines).toEqual([{ name: "Flat white", qty: 3, value: "285.00 EGP" }, { name: "Butter croissant", qty: 1, value: "52.00 EGP" }]);
    expect(bill.rows.map((row) => row.value)).toEqual(["-95.00 EGP", "-24.20 EGP", "30.49 EGP"]);
    expect(bill.total).toBe("248.29 EGP");
  });
});

describe("new setup, offers: what goes on the page", () => {
  it("ticks the first two until something was added, then reads the page", () => {
    const { words, ideas } = cafe();
    expect(offerItems(ideas, page(), NO_MEMORY, words).map((item) => item.ticked)).toEqual([true, true, false]);
    const added = page(dealsOf(["setup-delivery"]));
    expect(offerItems(ideas, added, NO_MEMORY, words).map((item) => item.ticked)).toEqual([false, false, true]);
  });

  it("changes only the offers made here", () => {
    const theirs = { id: "happy", kind: "order_off", on: true, pct: 20, name: "Happy hour" } as OrderDeal;
    const [buy, percent] = dealsOf(["setup-buy", "setup-percent"]);
    const next = withOffers(page([theirs, buy!]), [percent!], null);
    expect((next.orderDeals as OrderDeal[]).map((deal) => deal.id)).toEqual(["happy", "setup-percent"]);
    expect((withOffers(next, [], null).orderDeals as OrderDeal[]).map((deal) => deal.id)).toEqual(["happy"]);
  });

  it("asks about both offers only when two money-off offers can meet", () => {
    expect(canStack(dealsOf(["setup-buy", "setup-percent", "setup-delivery"]))).toBe(false);
    const theirs = { id: "happy", kind: "order_off", on: true, pct: 20 } as OrderDeal;
    const [percent] = dealsOf(["setup-percent"]);
    expect(canStack([theirs, percent!])).toBe(true);
    expect(withOffers(page([theirs]), [percent!], true)).toMatchObject({ orderDealsBestOnly: true });
    expect(withOffers(page(), [percent!], true)).not.toHaveProperty("orderDealsBestOnly");
  });

  it("keeps a name the owner typed and lets its own name follow a later change", () => {
    const { words, ideas } = cafe();
    const [buy] = dealsOf(["setup-buy"]);
    expect(offerItems(ideas, page([buy!]), NO_MEMORY, words)[0]!.draft.name).toBe("");
    expect(offerItems(ideas, page([{ ...buy!, name: "Coffee club" }]), NO_MEMORY, words)[0]!.draft.name).toBe("Coffee club");
  });
});

describe("new setup, offers: what a guest must not see twice", () => {
  it("knows an offer that reads or does the same as another", () => {
    const [buy, percent] = dealsOf(["setup-buy", "setup-percent"]);
    const copy = { ...percent!, id: "setup-own-a" };
    expect(repeats(copy, [buy!, percent!], "en")).toBe(true);
    expect(repeats({ ...copy, name: "Ten off" }, [percent!], "en")).toBe(true);
    expect(repeats({ ...buy!, id: "setup-own-b", name: percent!.name! }, [percent!], "en")).toBe(true);
    expect(repeats({ ...copy, name: "15% off orders from 200", pct: 15 }, [buy!, percent!], "en")).toBe(false);
    expect(repeats(percent!, [percent!], "en")).toBe(false);
  });

  it("says what two whole-order offers take together, each from what is left", () => {
    const { menu } = cafe();
    const [percent] = dealsOf(["setup-percent"]);
    const second = { id: "setup-own-a", kind: "order_off", on: true, pct: 10 } as OrderDeal;
    const bill = billOf([percent!, second], false, page(), menu, "en", "EGP");
    expect(bill.rows.slice(0, 2).map((row) => row.value)).toEqual(["-21.70 EGP", "-19.53 EGP"]);
    expect(bill.together).toBe("41.23 EGP");
    expect(billOf([percent!, second], true, page(), menu, "en", "EGP").together).toBeNull();
  });
});

describe("new setup, stamps", () => {
  const saved: Program = { enabled: false, stampsNeeded: 8, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 30, cashierDailyCap: 200, undoMinutes: 10, lineMode: "default", lineEn: "", lineAr: "" };

  it("offers a free item from the menu and starts with the first, until one was chosen", () => {
    const choices = freeChoices(catalog());
    expect(choices.map((choice) => choice.label.en)).toEqual(["A coffee", "A croissant"]);
    expect(cardOf(saved, choices, {}).rewardEn).toBe("A free coffee");
    expect(cardOf({ ...saved, enabled: true }, choices, {}).rewardEn).toBe("A free drink");
    expect(cardOf({ ...saved, rewardEn: "A free cake" }, choices, {}).rewardEn).toBe("A free cake");
    expect(cardOf(saved, choices, { rewardEn: "A free croissant" }).rewardEn).toBe("A free croissant");
  });

  it("names the free item picked on the chip", () => {
    const menu = { categories: draft.categories, products: draft.products, currency: "EGP" };
    const roll = { ...saved, rewardEn: "A free Cinnamon roll" };
    expect(pickedName(roll, menu, "en")).toBe("Cinnamon roll");
    expect(pickedName({ ...saved, rewardEn: "A free item from Bakery" }, menu, "en")).toBe("Any from Bakery");
    expect(pickedName({ ...saved, rewardEn: "A tote bag", rewardAr: "حقيبة" }, menu, "ar")).toBe("حقيبة");
    expect(pickedName(saved, menu, "en")).toBeNull();
  });

  it("shows the words the guest reads under the number box", () => {
    const card = cardOf(saved, freeChoices(catalog()), {});
    expect(lineUnder(card, "en")).toBe("Collect 8 stamps, get a free coffee");
    expect(lineUnder({ ...card, lineMode: "off" }, "en")).toBe("");
    expect(lineUnder({ ...card, lineMode: "custom", lineEn: "Stamps for regulars" }, "en")).toBe("Stamps for regulars");
  });
});
