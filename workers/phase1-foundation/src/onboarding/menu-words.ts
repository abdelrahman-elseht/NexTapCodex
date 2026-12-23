// Owns the words of menu item names as the photo tree (photo-groups.ts) and the flavour merge (flavour-families.ts) compare them: each word or two-word
// phrase as a key (lower case, Arabic marks and letter variants folded, "ال" and a plural "s" dropped) beside the surface the owner wrote, and the
// words that name a flavour, topping, size or temperature, never a dish. Pure; no imports, so the owner app can use it.

/** Words that name a flavour, topping, size or temperature, never a dish: a group is never headed by one ("Chocolate" holds a muffin and a brookie). */
export const NOT_A_DISH = new Set(["chocolate", "vanilla", "strawberry", "blueberry", "blubberry", "berry", "caramel", "salted", "plain", "mix", "mixed", "cheese", "chesse", "honey", "nutella", "nuttella", "kinder", "lotus", "pistachio", "oreo", "mango", "banana", "hazelnut", "small", "large", "medium", "big", "hot", "iced", "cold", "double", "single", "extra", "special", "classic", "original", "fresh", "new",
  "شوكولاته", "شيكولاته", "شوكولا", "فانيليا", "فراوله", "توت", "كراميل", "مملح", "سادهه", "ساده", "جبنه", "جبن", "عسل", "نوتيلا", "كيندر", "لوتس", "فستق", "اوريو", "مانجو", "موز", "بندق", "صغير", "كبير", "وسط", "ساخن", "بارد", "مثلج", "دبل", "سنجل", "اكسترا", "ميكس", "مشكل"]);
/** Colour words (a clothes item in red and blue is one item with a colour choice; a colour never heads a dish group either). */
export const COLOURS = new Set(["red", "blue", "green", "black", "white", "grey", "gray", "pink", "yellow", "orange", "purple", "brown", "beige", "navy", "olive",
  "احمر", "ازرق", "اخضر", "اسود", "ابيض", "رمادي", "وردي", "بمبي", "اصفر", "برتقالي", "بنفسجي", "بني", "بيج", "كحلي", "زيتي"]);
for (const colour of COLOURS) NOT_A_DISH.add(colour);
/** Words that say where a dish comes from or its style ("French Toast" and "French Coffee", "Turkish Coffee" and "Turkish Delight"): they never head a flavour
 *  family, since two dishes that share one are not one item with a choice (owner check 2026-12-21). The photo walk's grouping does not use this list. */
export const STYLE_WORDS = new Set(["french", "turkish", "spanish", "italian", "english", "american", "greek", "arabic", "egyptian", "lebanese", "syrian", "belgian", "swiss",
  "german", "mexican", "indian", "japanese", "thai", "moroccan", "oriental", "eastern", "western", "irish", "vietnamese", "korean", "chinese", "fried", "grilled", "baked",
  "فرنساوي", "فرنسي", "تركي", "اسباني", "سبانش", "ايطالي", "انجليزي", "امريكاني", "يوناني", "عربي", "مصري", "لبناني", "سوري", "بلجيكي", "شرقي", "غربي", "مقلي", "مشوي"]);
/** Dish words that name a kind of dish rather than one dish ("Cheese Cake" and "Honey Cake" are different cakes; "Turkish Coffee" and "French Coffee" different coffees):
 *  a flavour family under one of them takes only members named by a plain flavour (GENERIC_FLAVOURS), so "Chocolate Cake" and "Vanilla Cake" still merge. */
export const GENERIC_DISHES = new Set(["cake", "coffee", "tea", "juice", "drink", "salad", "dessert", "كيك", "كيكه", "قهوه", "شاي", "عصير", "سلطه", "مشروب", "حلو"]);
export const GENERIC_FLAVOURS = new Set(["chocolate", "vanilla", "strawberry", "blueberry", "blubberry", "berry", "caramel", "nutella", "nuttella", "kinder", "lotus", "pistachio", "oreo", "mango",
  "banana", "hazelnut", "lemon", "orange", "peach", "raspberry", "cherry", "coconut", "mint", "شوكولاته", "شيكولاته", "شوكولا", "فانيليا", "فراوله", "توت", "كراميل", "نوتيلا", "كيندر", "لوتس",
  "فستق", "اوريو", "مانجو", "موز", "بندق", "ليمون", "برتقال", "خوخ", "كرز", "جوز", "نعناع"]);
export const STOP = new Set(["with", "and", "the", "of", "من", "مع", "و", "في", "بال", "ب"]);
const MARKS = /[\u064B-\u065F\u0670\u0640]/g;
/** One word as a comparison key: lower case, Arabic marks and letter variants folded (أ إ آ ا; ى ي; ة ه), the Arabic "ال" and a plural "s" dropped. */
export function keyOf(word: string): string {
  let key = word.toLowerCase().replace(MARKS, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
  if (/^[a-z]+$/.test(key)) key = key.length > 4 && key.endsWith("ies") ? `${key.slice(0, -3)}y` : key.length > 3 && key.endsWith("s") && !key.endsWith("ss") ? key.slice(0, -1) : key;
  else if (key.length > 4 && key.startsWith("ال")) key = key.slice(2);
  return key;
}
export interface Gram { key: string; surface: string; words: string[] }
/** The words and adjacent two-word phrases of one name, each as a key (what is compared) and the surface the owner wrote (what is shown). */
export function gramsOf(text: string | undefined): Gram[] {
  const words = (text ?? "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().split(" ").filter((word) => word.length > 1 && !/^\d+$/.test(word))
    .map((surface) => ({ surface, key: keyOf(surface) })).filter((word) => !STOP.has(word.key));
  return [...words.map((word): Gram => ({ key: word.key, surface: word.surface, words: [word.key] })),
    ...words.slice(1).map((word, index): Gram => ({ key: `${words[index]!.key} ${word.key}`, surface: `${words[index]!.surface} ${word.surface}`, words: [words[index]!.key, word.key] }))];
}
/** Every word of one name in order, with its key, stop words kept (to rebuild what is left of a name once a dish word is taken out). */
export function wordsOf(text: string | undefined): Array<{ surface: string; key: string }> {
  return (text ?? "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean).map((surface) => ({ surface, key: keyOf(surface) }));
}
