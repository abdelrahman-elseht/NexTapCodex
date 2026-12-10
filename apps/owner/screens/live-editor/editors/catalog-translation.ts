// Owns local EN/AR catalog name suggestions. It has no network or server dependencies.
import type { Locale } from "@/apps/owner/screens/catalog/catalog-model";

const pairs = `Small|صغير;Medium|وسط;Large|كبير;Regular|عادي;Hot|ساخن;Iced|مثلج;Cold|بارد;Full cream|كامل الدسم;Skimmed|خالي الدسم;Oat|شوفان;Almond|لوز;Soy|صويا;Lactose-free|خالي من اللاكتوز;Extra shot|شوت إضافي;Sugar|سكر;No sugar|بدون سكر;Whipped cream|كريمة مخفوقة;Vanilla syrup|سيروب فانيليا;Caramel syrup|سيروب كراميل;Hazelnut syrup|سيروب بندق;Milk|حليب;Size|الحجم;Temperature|الحرارة;Extras|إضافات;Add-ons|الإضافات;Espresso|إسبريسو;Coffee|قهوة;Tea|شاي;Chocolate|شوكولاتة;Mocha|موكا;Latte|لاتيه;Cappuccino|كابتشينو;Americano|أمريكانو;Flat white|فلات وايت;Matcha|ماتشا;Decaf|منزوع الكافيين;Single|مفرد;Double|مزدوج;Shot|جرعة;Water|ماء;Sparkling|مياه فوارة;Still|مياه عادية;Lemon|ليمون;Mint|نعناع;Honey|عسل;Cinnamon|قرفة;Ginger|زنجبيل;Cardamom|هيل;Pistachio|فستق;Caramel|كراميل;Vanilla|فانيليا;Hazelnut|بندق;Strawberry|فراولة;Mango|مانجو;Blueberry|توت أزرق;Raspberry|توت العليق;Peach|خوخ;Apple|تفاح;Orange|برتقال;Banana|موز;Avocado|أفوكادو;Coconut|جوز الهند;Dates|تمر;Fresh|طازج;Baked|مخبوز;Grilled|مشوي;Fried|مقلي;Roasted|محمص;Boiled|مسلوق;Spicy|حار;Mild|خفيف;Extra spicy|حار جدًا;Cheese|جبنة;Cheddar|شيدر;Mozzarella|موتزاريلا;Feta|فيتا;Chicken|دجاج;Beef|لحم بقري;Turkey|ديك رومي;Tuna|تونة;Salmon|سلمون;Egg|بيض;Bacon|لحم مقدد;Bread|خبز;White bread|خبز أبيض;Whole wheat|قمح كامل;Gluten-free|خالٍ من الغلوتين;Vegan|نباتي صرف;Vegetarian|نباتي;Salad|سلطة;Fries|بطاطس مقلية;Rice|أرز;Sauce|صلصة;Ketchup|كاتشب;Mayonnaise|مايونيز;Mustard|خردل;BBQ sauce|صلصة باربيكيو;Garlic|ثوم;Onion|بصل;Tomato|طماطم;Lettuce|خس;Pickles|مخلل;Small portion|حصة صغيرة;Large portion|حصة كبيرة;For here|للتناول هنا;Takeaway|سفري;Delivery|توصيل;Pickup|استلام;No ice|بدون ثلج;Light ice|ثلج قليل;Extra ice|ثلج إضافي;No whipped cream|بدون كريمة مخفوقة;Extra cheese|جبنة إضافية;No onion|بدون بصل;No tomato|بدون طماطم;Well done|ناضج جيدًا;Medium rare|متوسط النضج;Rare|قليل النضج`;
export const CATALOG_GLOSSARY: ReadonlyMap<string, string> = new Map(pairs.split(";").flatMap((pair) => {
  const [en, ar] = pair.split("|");
  return en && ar ? [[en.toLocaleLowerCase(), ar], [ar, en]] : [];
}));

export function glossaryTranslation(value: string, from: Locale): string | null {
  const normalized = value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  const direct = CATALOG_GLOSSARY.get(normalized);
  if (direct) return direct;
  if (from === "en" && normalized.endsWith(" syrup")) {
    const flavour = CATALOG_GLOSSARY.get(normalized.slice(0, -6));
    if (flavour) return `سيروب ${flavour}`;
  }
  return null;
}

type LocalTranslator = {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(options: { sourceLanguage: string; targetLanguage: string }): Promise<{ translate(value: string): Promise<string> }>;
};

export async function suggestCatalogTranslation(value: string, from: Locale, translator: LocalTranslator | undefined = (globalThis as typeof globalThis & { Translator?: LocalTranslator }).Translator): Promise<string | null> {
  const known = glossaryTranslation(value, from);
  if (known) return known;
  if (!translator || typeof translator.availability !== "function" || typeof translator.create !== "function") return null;
  const to = from === "en" ? "ar" : "en";
  try {
    if (await translator.availability({ sourceLanguage: from, targetLanguage: to }) !== "available") return null;
    const instance = await translator.create({ sourceLanguage: from, targetLanguage: to });
    return await instance.translate(value);
  } catch { return null; }
}
