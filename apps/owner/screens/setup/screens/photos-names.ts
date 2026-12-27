// Owns cutting a big section into two parts and naming each from its own items, on the phone and with no model call: by the
// dish, else by what is in them (chicken and meat, cheese and veg, iced and hot), else in menu order after their first item.
// A part is never named after the section, two parts never share a name, and every part has one. Pure.
import type { CatalogProduct, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { wordsOf } from "@/workers/phase1-foundation/src/onboarding/menu-words";

/** A section with more items than this is filled in parts. */
export const BIG_SECTION = 25;
const SMALLEST = 5;

type Kind = { title: Localized; words: string };
const kind = (en: string, ar: string, words: string): Kind => ({ title: { en, ar }, words });

// Dishes. An item counts for the first that matches.
const DISHES: readonly Kind[] = [
  kind("Sandwiches", "ساندوتشات", "sandwich wrap toast ساندوتش سندوتش ساندويتش توست راب"),
  kind("Salads", "سلطات", "salad سلطة"),
  kind("Eggs", "بيض", "egg eggs omelette omelet shakshuka بيض أومليت شكشوكة"),
  kind("Pizza", "بيتزا", "pizza بيتزا"),
  kind("Pasta", "مكرونة", "pasta مكرونة باستا"),
  kind("Burgers", "برجر", "burger برجر برغر"),
  kind("Crepes", "كريب", "crepe كريب"),
  kind("Sweets", "حلويات", "cake cheesecake waffle pancake pancakes brownie cookie dessert desserts كيك وافل حلو"),
  kind("Juices", "عصائر", "juice عصير"),
  kind("Iced drinks", "مشروبات مثلجة", "iced ice آيس"),
  kind("Coffee", "قهوة", "coffee latte espresso cappuccino mocha قهوة لاتيه إسبريسو كابتشينو موكا"),
  kind("Tea", "شاي", "tea شاي"),
  kind("Plates", "أطباق", "plate platter طبق"),
];
// What is in them, for a section that is all one dish.
const FILLINGS: readonly Kind[] = [
  kind("Iced drinks", "مشروبات باردة", "iced ice cold frappe frappuccino آيس ايس ساقع بارد فرابيه"),
  kind("Smoothies", "سموذي", "smoothie smoothies سموذي"),
  kind("Hot drinks", "مشروبات ساخنة", "hot latte espresso cappuccino mocha americano macchiato cortado coffee tea white turkish french ساخن سخن لاتيه إسبريسو كابتشينو موكا أمريكانو ماكياتو كورتادو قهوة شاي"),
  kind("Chicken", "فراخ", "chicken tawook فراخ دجاج طاووق"),
  kind("Meat", "لحوم", "beef meat kofta sausage pastrami pepperoni salami steak hawawshi liver shawarma لحم لحمة turkey رومي تركي كفتة سجق بسطرمة كبدة سلامي بيبروني ستيك حواوشي شاورما"),
  kind("Seafood", "مأكولات بحرية", "tuna salmon shrimp fish seafood تونة سلمون جمبري سمك"),
  kind("Cheese", "أجبان", "cheese halloumi labneh mozzarella feta ricotta جبن جبنة حلومي لبنة موتزاريلا"),
  kind("Veg", "خضار", "veg veggie vegetable vegetables vegetarian falafel avocado mushroom margherita spinach olive foul خضار خضروات طعمية فلافل أفوكادو مشروم مارجريتا فول"),
  kind("Chocolate", "شوكولاتة", "chocolate nutella kitkat oreo شوكولاتة شيكولاتة نوتيلا أوريو"),
  kind("Fruit", "فواكه", "strawberry mango banana berry lemon orange apple guava pomegranate kiwi peach watermelon melon pineapple فراولة مانجو موز توت ليمون برتقال تفاح جوافة رمان كيوي خوخ بطيخ شمام أناناس"),
];

const keys = (text: string | undefined) => wordsOf(text).map((word) => word.key);
const says = (title: Partial<Localized>, words: string) => {
  const own = [...keys(title.en), ...keys(title.ar)];
  return keys(words).some((word) => own.includes(word));
};
/** The dishes the section is not already named for: "Coffee" is never cut into "Coffee" and the rest. */
const otherDishes = (title: Partial<Localized> | null) => DISHES.filter((each) => !title || !says(title, `${each.title.en} ${each.title.ar} ${each.words}`));
/** A filling is left out only when the section's name says its whole name ("Chicken"): a "Coffee" section still has hot drinks. */
const otherFillings = (title: Partial<Localized> | null) => FILLINGS.filter((each) => !title || ![each.title.en, each.title.ar].some((name) => {
  const own = [...keys(title.en), ...keys(title.ar)];
  return keys(name).every((word) => own.includes(word));
}));
const kindOf = (item: CatalogProduct, kinds: readonly Kind[]) => kinds.find((each) => says(item.title, each.words));

/** What most of these items are: one kind when it is nearly all of them, else the two biggest ("Eggs and plates"); null when
 *  they cover less than two thirds. */
function nameFrom(items: readonly CatalogProduct[], kinds: readonly Kind[]): Localized | null {
  const counts = new Map<Kind, number>();
  for (const item of items) {
    const found = kindOf(item, kinds);
    if (found) counts.set(found, (counts.get(found) ?? 0) + 1);
  }
  const [first, second] = [...counts].sort((a, b) => b[1] - a[1]);
  if (!first) return null;
  const enough = Math.ceil((items.length * 2) / 3);
  if (first[1] >= items.length * 0.8 || !second || second[1] < 2 || first[1] + second[1] < enough) return first[1] >= enough ? first[0].title : null;
  return { en: `${first[0].title.en} and ${second[0].title.en.toLowerCase()}`, ar: `${first[0].title.ar} و${second[0].title.ar}` };
}

/** A part its kinds cannot name, after its first item: "Koshary and more". */
function nameAfter(items: readonly CatalogProduct[]): Localized {
  const title = items[0]!.title;
  const en = (title.en || title.ar || "").slice(0, 180), ar = (title.ar || title.en || "").slice(0, 180);
  return { en: `${en} and more`, ar: `${ar} وغيرها` };
}

type Cut = { parts: CatalogProduct[][]; names: Array<Localized | null> };
const fits = (part: readonly CatalogProduct[]) => part.length >= SMALLEST && part.length <= BIG_SECTION;
const named = (cut: Cut) => cut.names.filter(Boolean).length;
/** More parts named wins, then the more even cut. */
const better = (cut: Cut, than: Cut | null) => !than || named(cut) > named(than)
  || (named(cut) === named(than) && Math.min(...cut.parts.map((part) => part.length)) > Math.min(...than.parts.map((part) => part.length)));

/** The best two-way cut with one side holding the kinds of one of `sides`; both sides must take a name of their own. */
function cutBy(items: readonly CatalogProduct[], kinds: readonly Kind[], sides: ReadonlyArray<readonly Kind[]>, naming: readonly Kind[]): Cut | null {
  let best: Cut | null = null;
  for (const side of sides) {
    const inside = items.filter((item) => { const found = kindOf(item, kinds); return found && side.includes(found); });
    const rest = items.filter((item) => !inside.includes(item));
    if (!fits(inside) || !fits(rest)) continue;
    const one = nameFrom(rest, naming), two = nameFrom(inside, naming);
    const cut = { parts: [rest, inside], names: [one && one.en !== two?.en ? one : null, two] };
    if (two && better(cut, best)) best = cut;
  }
  return best;
}

// The ways a menu is usually divided, tried before any other: iced or hot, with meat or without, and so on (by English name).
const DIVISIONS: ReadonlyArray<readonly string[]> = [["Iced drinks"], ["Chicken", "Meat", "Seafood"], ["Chicken", "Meat"], ["Chicken"], ["Chocolate"], ["Fruit"], ["Smoothies"]];
function cutByFilling(items: readonly CatalogProduct[], fillings: readonly Kind[]): Cut | null {
  for (const division of DIVISIONS) {
    const side = fillings.filter((each) => division.includes(each.title.en));
    const cut = cutBy(items, fillings, [side], fillings);
    if (cut && named(cut) === 2) return cut;
  }
  return cutBy(items, fillings, groupsOf(fillings), fillings);
}

/** Every one, two or three of these together. */
const groupsOf = (kinds: readonly Kind[]) => kinds.flatMap((a, i) => [[a], ...kinds.slice(i + 1).flatMap((b, j) => [[a, b], ...kinds.slice(i + j + 2).map((c) => [a, b, c])])]);

export type Part = { title: Localized; items: CatalogProduct[] };

/** A big section (more than 25 items) in its parts. */
export function partsOf(title: Partial<Localized> | null, items: readonly CatalogProduct[]): Part[] {
  const dishes = otherDishes(title), fillings = otherFillings(title);
  const byDish = cutBy(items, dishes, dishes.map((each) => [each]), dishes);
  const byFilling = byDish && named(byDish) === 2 ? null : cutByFilling(items, fillings);
  let cut = byFilling && better(byFilling, byDish) ? byFilling : byDish;
  if (!cut) {
    const size = Math.ceil(items.length / Math.ceil(items.length / BIG_SECTION));
    const parts = Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
    cut = { parts, names: parts.map((part) => nameFrom(part, dishes)) };
  }
  const { parts, names } = cut;
  return parts.map((part, index) => {
    const name = names[index];
    return { items: part, title: name && names.filter((other) => other?.en === name.en).length === 1 ? name : nameAfter(part) };
  });
}
