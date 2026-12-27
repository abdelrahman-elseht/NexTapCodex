// Owns the ready sections of a café and their common items, in both languages and with no prices (the owner types every
// price). Offered on "Add your menu" (sections-add.tsx) and used to write a known section's other name (menu-model.ts).
import type { Localized } from "@/apps/owner/screens/catalog/catalog-model";

const names = (list: ReadonlyArray<readonly [string, string]>): Localized[] => list.map(([en, ar]) => ({ en, ar }));

export type ReadySection = { id: string; title: Localized; items: Localized[] };

export const READY_SECTIONS: readonly ReadySection[] = [
  { id: "coffee", title: { en: "Coffee", ar: "قهوة" }, items: names([["Espresso", "إسبريسو"], ["Double espresso", "دبل إسبريسو"], ["Turkish coffee", "قهوة تركي"], ["French coffee", "قهوة فرنساوي"], ["Americano", "أمريكانو"], ["Cappuccino", "كابتشينو"], ["Latte", "لاتيه"], ["Spanish latte", "سبانش لاتيه"], ["Flat white", "فلات وايت"], ["Cortado", "كورتادو"], ["Macchiato", "ماكياتو"], ["Mocha", "موكا"]]) },
  { id: "cold", title: { en: "Cold drinks", ar: "مشروبات باردة" }, items: names([["Iced latte", "آيس لاتيه"], ["Iced Americano", "آيس أمريكانو"], ["Iced mocha", "آيس موكا"], ["Cold brew", "كولد برو"], ["Frappe", "فرابيه"], ["Lemon mint", "ليمون نعناع"], ["Orange juice", "عصير برتقال"], ["Mango juice", "عصير مانجو"]]) },
  { id: "bakery", title: { en: "Bakery", ar: "مخبوزات" }, items: names([["Butter croissant", "كرواسون بالزبدة"], ["Cheese croissant", "كرواسون جبنة"], ["Chocolate croissant", "كرواسون شوكولاتة"], ["Almond croissant", "كرواسون لوز"], ["Cinnamon roll", "سينامون رول"], ["Muffin", "مافن"], ["Pain au chocolat", "بان أو شوكولا"], ["Cheese pate", "باتيه جبنة"], ["Bagel", "بيجل"]]) },
  { id: "breakfast", title: { en: "Breakfast", ar: "فطار" }, items: names([["Omelette", "أومليت"], ["Cheese omelette", "أومليت بالجبنة"], ["Foul", "فول"], ["Falafel", "طعمية"], ["Shakshuka", "شكشوكة"], ["Eggs and toast", "بيض وتوست"], ["Pancakes", "بان كيك"], ["Cheese plate", "طبق جبن"], ["Granola and yogurt", "جرانولا وزبادي"], ["Breakfast plate", "طبق فطار"]]) },
  { id: "sweets", title: { en: "Sweets", ar: "حلويات" }, items: names([["Cheesecake", "تشيز كيك"], ["Chocolate cake", "كيكة شوكولاتة"], ["Brownies", "براونيز"], ["Cookies", "كوكيز"], ["Tiramisu", "تيراميسو"], ["Waffle", "وافل"]]) },
  { id: "sandwiches", title: { en: "Sandwiches", ar: "ساندوتشات" }, items: names([["Club sandwich", "كلوب ساندوتش"], ["Chicken sandwich", "ساندوتش فراخ"], ["Turkey and cheese sandwich", "ساندوتش تركي وجبنة"], ["Halloumi sandwich", "ساندوتش حلومي"], ["Tuna sandwich", "ساندوتش تونة"], ["Cheese toast", "توست جبنة"], ["Chicken wrap", "راب فراخ"]]) },
];
