// Owns the add-ons suggested by rule (cost plan 2026-12-21): a menu section whose name says its kind plainly (coffee, cold drinks, sandwiches, burgers,
// waffles and crêpes, breakfast, salads, pasta and pizza) gets one fixed group of the add-ons Egyptian cafés commonly offer for it, in both languages,
// with no model call; only sections no rule knows go to the writer (menu-suggest.ts). Names only, never a price, the same as the writer's suggestions,
// and the same checks follow (menu-suggest.ts: no repeat of a choice the items already have, the catalog validators, the options cap). Pure.
import type { RawAddOnGroup } from "./models";

type Rule = { words: readonly string[]; group: RawAddOnGroup };
const n = (en: string, ar: string) => ({ en, ar });

/** In order: the first rule whose words appear in the section's name wins (heavier kinds first, so "Breakfast Sandwiches" reads as breakfast). */
const RULES: readonly Rule[] = [
  { words: ["breakfast", "break fast", "فطار", "إفطار", "افطار"], group: { titleEn: "Extras", titleAr: "إضافات", names: [n("Extra egg", "بيضة زيادة"), n("Extra cheese", "جبنة زيادة"), n("Toast", "توست"), n("Fries", "بطاطس")] } },
  { words: ["burger", "برجر"], group: { titleEn: "Extras", titleAr: "إضافات", names: [n("Fries", "بطاطس"), n("Extra cheese", "جبنة زيادة"), n("Extra patty", "قطعة لحم زيادة"), n("Coleslaw", "كول سلو")] } },
  { words: ["sandwich", "sourdough", "club", "toast", "wrap", "ساندوتش", "سندوتش", "سور داو", "كلوب", "توست", "راب"], group: { titleEn: "Sides", titleAr: "إضافات جانبية", names: [n("Fries", "بطاطس"), n("Coleslaw", "كول سلو"), n("Extra cheese", "جبنة زيادة")] } },
  { words: ["pasta", "pizza", "باستا", "بيتزا"], group: { titleEn: "Extras", titleAr: "إضافات", names: [n("Extra cheese", "جبنة زيادة"), n("Mushrooms", "مشروم"), n("Grilled chicken", "فراخ مشوية")] } },
  { words: ["salad", "سلطة", "سلطات"], group: { titleEn: "Extras", titleAr: "إضافات", names: [n("Grilled chicken", "فراخ مشوية"), n("Extra dressing", "صوص زيادة"), n("Avocado", "أفوكادو")] } },
  { words: ["waffle", "crepe", "crêpe", "pancake", "وافل", "كريب", "بان كيك"], group: { titleEn: "Toppings", titleAr: "إضافات", names: [n("Nutella", "نوتيلا"), n("Ice cream scoop", "بولة آيس كريم"), n("Whipped cream", "كريمة"), n("Lotus", "لوتس")] } },
  { words: ["cold", "iced", "ice ", "frappe", "frappuccino", "milkshake", "shake", "بارد", "باردة", "آيس", "ايس", "فرابيه", "ميلك شيك"], group: { titleEn: "Extras", titleAr: "إضافات", names: [n("Extra shot", "شوت إسبريسو زيادة"), n("Whipped cream", "كريمة"), n("Caramel syrup", "صوص كراميل"), n("Oat milk", "لبن شوفان")] } },
  { words: ["coffee", "espresso", "latte", "hot drinks", "قهوة", "قهوه", "إسبريسو", "اسبريسو", "مشروبات ساخنة", "مشروبات ساخنه"], group: { titleEn: "Extras", titleAr: "إضافات", names: [n("Extra shot", "شوت إسبريسو زيادة"), n("Oat milk", "لبن شوفان"), n("Vanilla syrup", "صوص فانيليا"), n("Caramel syrup", "صوص كراميل")] } },
];

/** The fixed add-on group for a section whose name says its kind, or null when no rule knows the section. */
export function ruleAddOns(title: string): RawAddOnGroup[] | null {
  const name = ` ${title.toLowerCase()} `;
  const rule = RULES.find((entry) => entry.words.some((word) => name.includes(word)));
  return rule ? [rule.group] : null;
}
