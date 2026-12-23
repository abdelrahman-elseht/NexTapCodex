// Owns the shared list of common Egyptian café names in both languages (cost plan 2026-12-21): a menu name or section heading printed in one language
// only whose whole text is on this list gets its other language from here, with no model call, spelled the way Egyptian cafés print it. Only exact
// whole names match (after folding: case, diacritics, alef and ya forms, `& / -` marks), never a part of a longer name, so "Spanish Latte" matches but
// "Pistachio Spanish Latte" goes to the writer as before. The first Arabic spelling is the one written; the others are only read. Pure, no I/O.
// Excludes everything else about the other language (menu-translate.ts) and any name the owner typed.
import { foldWords } from "./section-names";

type Entry = { en: string; ar: readonly string[] };

const ITEMS: readonly Entry[] = [
  { en: "Espresso", ar: ["إسبريسو", "اسبريسو", "إسبرسو"] }, { en: "Double Espresso", ar: ["دبل إسبريسو", "دبل اسبريسو"] },
  { en: "Americano", ar: ["أمريكانو", "امريكانو"] }, { en: "Cappuccino", ar: ["كابتشينو", "كابوتشينو"] },
  { en: "Latte", ar: ["لاتيه", "لاتي"] }, { en: "Spanish Latte", ar: ["سبانش لاتيه", "سبانيش لاتيه"] },
  { en: "Flat White", ar: ["فلات وايت"] }, { en: "Cortado", ar: ["كورتادو"] }, { en: "Macchiato", ar: ["ماكياتو", "ميكاتو"] },
  { en: "Mocha", ar: ["موكا"] }, { en: "Caramel Macchiato", ar: ["كراميل ماكياتو"] }, { en: "White Mocha", ar: ["وايت موكا"] },
  { en: "Turkish Coffee", ar: ["قهوة تركي", "قهوه تركي"] }, { en: "French Coffee", ar: ["قهوة فرنساوي", "قهوه فرنساوي"] },
  { en: "Hot Chocolate", ar: ["هوت شوكليت", "هوت شوكلت"] }, { en: "Tea", ar: ["شاي"] }, { en: "Green Tea", ar: ["شاي أخضر", "شاي اخضر"] },
  { en: "Tea with Milk", ar: ["شاي بلبن", "شاي باللبن"] }, { en: "Mint Tea", ar: ["شاي بالنعناع", "شاي نعناع"] },
  { en: "Hot Cider", ar: ["هوت سايدر"] }, { en: "Sahlab", ar: ["سحلب"] }, { en: "Anise", ar: ["ينسون"] }, { en: "Hibiscus", ar: ["كركديه"] },
  { en: "Iced Latte", ar: ["آيس لاتيه", "ايس لاتيه"] }, { en: "Iced Americano", ar: ["آيس أمريكانو", "ايس امريكانو"] },
  { en: "Iced Mocha", ar: ["آيس موكا", "ايس موكا"] }, { en: "Iced Spanish Latte", ar: ["آيس سبانش لاتيه", "ايس سبانش لاتيه"] },
  { en: "Cold Brew", ar: ["كولد برو"] }, { en: "Frappuccino", ar: ["فرابتشينو"] }, { en: "Frappe", ar: ["فرابيه"] },
  { en: "Milkshake", ar: ["ميلك شيك"] }, { en: "Smoothie", ar: ["سموذي"] }, { en: "Mojito", ar: ["موهيتو"] },
  { en: "Lemonade", ar: ["ليمونادة", "ليموناده"] }, { en: "Lemon Mint", ar: ["ليمون نعناع"] }, { en: "Orange Juice", ar: ["عصير برتقال"] },
  { en: "Mango Juice", ar: ["عصير مانجو"] }, { en: "Strawberry Juice", ar: ["عصير فراولة", "عصير فراوله"] }, { en: "Guava Juice", ar: ["عصير جوافة", "عصير جوافه"] },
  { en: "Water", ar: ["مياه", "مية"] }, { en: "Soft Drinks", ar: ["مشروبات غازية", "مشروبات غازيه"] }, { en: "Red Bull", ar: ["ريد بول"] },
  { en: "Croissant", ar: ["كرواسون", "كرواسان"] }, { en: "Cheese Croissant", ar: ["كرواسون جبنة", "كرواسون جبنه"] },
  { en: "Chocolate Croissant", ar: ["كرواسون شوكولاتة", "كرواسون شوكولاته"] }, { en: "Club Sandwich", ar: ["كلوب ساندوتش", "كلوب سندوتش"] },
  { en: "Pancakes", ar: ["بان كيك"] }, { en: "Waffle", ar: ["وافل"] }, { en: "Crepe", ar: ["كريب"] }, { en: "Brownies", ar: ["براونيز"] },
  { en: "Cheesecake", ar: ["تشيز كيك"] }, { en: "Chocolate Cake", ar: ["كيكة شوكولاتة", "كيكه شوكولاته"] }, { en: "Cookies", ar: ["كوكيز"] },
  { en: "Fries", ar: ["بطاطس محمرة", "بطاطس محمره"] }, { en: "French Fries", ar: ["بطاطس فرنساوي"] },
  { en: "Caesar Salad", ar: ["سلطة سيزر", "سلطه سيزر"] }, { en: "Greek Salad", ar: ["سلطة يوناني", "سلطه يوناني"] },
  { en: "Omelette", ar: ["أومليت", "اومليت"] }, { en: "Foul", ar: ["فول"] }, { en: "Falafel", ar: ["طعمية", "طعميه"] },
];

const SECTIONS: readonly Entry[] = [
  { en: "Hot Drinks", ar: ["مشروبات ساخنة", "مشروبات ساخنه"] }, { en: "Cold Drinks", ar: ["مشروبات باردة", "مشروبات بارده"] },
  { en: "Coffee", ar: ["قهوة", "قهوه"] }, { en: "Iced Coffee", ar: ["قهوة مثلجة", "قهوه مثلجه"] }, { en: "Tea", ar: ["شاي"] },
  { en: "Fresh Juices", ar: ["عصائر فريش", "عصاير فريش"] }, { en: "Juices", ar: ["عصائر", "عصاير"] }, { en: "Smoothies", ar: ["سموذي"] },
  { en: "Milkshakes", ar: ["ميلك شيك"] }, { en: "Breakfast", ar: ["فطار", "إفطار"] }, { en: "Sandwiches", ar: ["سندوتشات", "ساندوتشات"] },
  { en: "Salads", ar: ["سلطات"] }, { en: "Desserts", ar: ["حلويات"] }, { en: "Pastries", ar: ["مخبوزات"] }, { en: "Appetizers", ar: ["مقبلات"] },
  { en: "Main Dishes", ar: ["أطباق رئيسية", "اطباق رئيسيه"] }, { en: "Pasta", ar: ["باستا"] }, { en: "Pizza", ar: ["بيتزا"] },
  { en: "Burgers", ar: ["برجر"] }, { en: "Waffles", ar: ["وافل"] }, { en: "Crepes", ar: ["كريب"] }, { en: "Extras", ar: ["إضافات", "اضافات"] },
  { en: "Kids Menu", ar: ["منيو الأطفال", "منيو الاطفال"] }, { en: "Soft Drinks", ar: ["مشروبات غازية", "مشروبات غازيه"] },
];

/** Common add-on and size choices and option titles (plan item 4, 2026-12-21): written per language with no model call. */
const CHOICES: readonly Entry[] = [
  { en: "Small", ar: ["صغير"] }, { en: "Medium", ar: ["وسط", "متوسط"] }, { en: "Large", ar: ["كبير"] }, { en: "Regular", ar: ["عادي"] },
  { en: "Single", ar: ["سنجل"] }, { en: "Double", ar: ["دبل"] }, { en: "Hot", ar: ["ساخن"] }, { en: "Iced", ar: ["مثلج", "آيس"] },
  { en: "Extra shot", ar: ["شوت إسبريسو زيادة", "شوت زيادة"] }, { en: "Oat milk", ar: ["لبن شوفان"] }, { en: "Almond milk", ar: ["لبن لوز"] },
  { en: "Coconut milk", ar: ["لبن جوز هند"] }, { en: "Skimmed milk", ar: ["لبن خالي الدسم"] }, { en: "Whipped cream", ar: ["كريمة", "كريمة شانتيه"] },
  { en: "Caramel syrup", ar: ["صوص كراميل"] }, { en: "Vanilla syrup", ar: ["صوص فانيليا"] }, { en: "Hazelnut syrup", ar: ["صوص بندق"] },
  { en: "Extra cheese", ar: ["جبنة زيادة"] }, { en: "Extra egg", ar: ["بيضة زيادة"] }, { en: "Fries", ar: ["بطاطس"] }, { en: "Coleslaw", ar: ["كول سلو"] },
  { en: "Mushrooms", ar: ["مشروم"] }, { en: "Grilled chicken", ar: ["فراخ مشوية"] }, { en: "Avocado", ar: ["أفوكادو"] }, { en: "Nutella", ar: ["نوتيلا"] },
  { en: "Lotus", ar: ["لوتس"] }, { en: "Ice cream scoop", ar: ["بولة آيس كريم"] }, { en: "Toast", ar: ["توست"] }, { en: "Honey", ar: ["عسل"] },
  { en: "Sugar free", ar: ["بدون سكر"] }, { en: "No sugar", ar: ["بدون سكر"] },
  { en: "Extras", ar: ["إضافات", "اضافات"] }, { en: "Add-ons", ar: ["إضافات"] }, { en: "Toppings", ar: ["إضافات"] }, { en: "Sides", ar: ["إضافات جانبية"] },
  { en: "Size", ar: ["الحجم"] }, { en: "Cup size", ar: ["حجم الكوب", "حجم الكوباية"] }, { en: "Sugar", ar: ["السكر", "سكر"] },
  { en: "Sauces", ar: ["الصوصات", "صوصات"] }, { en: "Flavour", ar: ["النكهة", "الطعم"] }, { en: "Bread", ar: ["العيش", "عيش"] }, { en: "Milk", ar: ["اللبن", "لبن"] }, { en: "Sauce", ar: ["الصوص", "صوص"] }, { en: "Choice", ar: ["اختيار"] },
];

const key = (text: string) => foldWords(text).join(" ");
function index(entries: readonly Entry[]) {
  const toAr = new Map<string, string>(), toEn = new Map<string, string>();
  for (const entry of entries) {
    toAr.set(key(entry.en), entry.ar[0]!);
    for (const spelling of entry.ar) if (!toEn.has(key(spelling))) toEn.set(key(spelling), entry.en); // the first entry wins ("إضافات" is Extras)
  }
  return { toAr, toEn };
}
const items = index(ITEMS), sections = index(SECTIONS), choices = index(CHOICES);

/** The other language of a whole common name or heading, or undefined when the list does not hold it exactly. */
export function knownOtherLanguage(kind: "item" | "section" | "choice", text: string, from: "ar" | "en"): string | undefined {
  // a choice may also be a whole item's name ("Espresso" as an add-on)
  const lists = kind === "item" ? [items] : kind === "section" ? [sections] : [choices, items];
  for (const list of lists) { const found = (from === "en" ? list.toAr : list.toEn).get(key(text)); if (found) return found; }
  return undefined;
}

/** For the tests: how many names each list holds. */
export const dictionarySize = { items: ITEMS.length, sections: SECTIONS.length, choices: CHOICES.length };
