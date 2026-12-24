// Category lessons (add, rename, move, delete) and publishing the product changes.
import type { Step, Topic } from "../types";
import { change, changed, done, goProducts, noCategory, onlyYou, publishProducts, published, w } from "./steps";

const hidden = w("Published. A category shows once it has an item", "اتنشر. الفئة بتظهر لما يبقى فيها صنف");
const categoryDone: NonNullable<Topic["done"]> = {
  ...published,
  published: { title: hidden, plain: hidden },
  sent: { title: hidden, plain: hidden },
};

const save: Step = done("catalog.categories.save", "catalog", w("Save categories", "احفظ الفئات"),
  w("Tap Save categories.", "دوس «حفظ الفئات»."), {
    ...onlyYou,
    line: w("Nothing is kept until you save.", "مفيش حاجة بتتحفظ غير لما تحفظ."),
  });

const none = noCategory(w("Add one first.", "ضيف فئة الأول."));

export const addCategory: Topic = {
  id: "add-category", title: w("Add a category", "إضافة فئة"), done: categoryDone,
  steps: [
    goProducts("catalog.categories"),
    {
      kind: "fill", anchor: "catalog.category.new.en", screen: "catalog", shot: { value: "Juices" },
      title: w("Type the English name", "اكتب الاسم بالإنجليزي"), short: w("English name", "الاسم بالإنجليزي"),
      say: w("Type the category name in English, then tap Done.", "اكتب اسم الفئة بالإنجليزي، وبعدين دوس «تم» في الكيبورد."),
    },
    {
      kind: "fill", anchor: "catalog.category.new.ar", screen: "catalog", shot: { value: "عصاير" },
      title: w("Type the Arabic name", "اكتب الاسم بالعربي"), short: w("Arabic name", "الاسم بالعربي"),
      say: w("Type the category name in Arabic, then tap Done.", "اكتب اسم الفئة بالعربي، وبعدين دوس «تم» في الكيبورد."),
    },
    {
      kind: "see", anchor: "catalog.category.new.add", appears: "catalog.category", fresh: true, screen: "catalog",
      title: w("Add it to the list", "ضيفها للقايمة"), short: w("Add category", "إضافة فئة"),
      say: w("Tap Add category.", "دوس «إضافة فئة»."),
    },
    save,
    publishProducts({ fine: w("Guests see a category once it has an item.", "العملاء بيشوفوا الفئة لما يبقى فيها صنف.") }),
  ],
};

export const renameCategory: Topic = {
  id: "rename-category", title: w("Rename a category", "تغيير اسم فئة"), done: changed, missing: none,
  steps: [
    goProducts("catalog.categories"),
    change("catalog.categories", w("Change the name", "غيّر الاسم"),
      w("Tap the name you want to change.", "دوس على الاسم اللي عايز تغيّره."),
      w("Change it in both languages. Then tap Next.", "غيّره بالعربي والإنجليزي. وبعدين دوس «التالي»."),
      { line: w("Change it in both languages.", "غيّره بالعربي والإنجليزي.") }),
    save, publishProducts(),
  ],
};

export const moveCategory: Topic = {
  id: "move-category", title: w("Change the order of categories", "ترتيب الفئات"), done: changed, missing: none,
  steps: [
    goProducts("catalog.categories"),
    change("catalog.categories", w("Move it", "حرّكها"),
      w("Tap Up or Down beside a category.", "دوس «لأعلى» أو «لأسفل» جنب الفئة."),
      w("Move them as you like. Then tap Next.", "رتّبهم زي ما تحب. وبعدين دوس «التالي»."),
      { line: w("Each tap moves a category one place.", "كل دوسة بتحرك الفئة مكان واحد.") }),
    save, publishProducts(),
  ],
};

export const deleteCategory: Topic = {
  id: "delete-category", title: w("Delete a category", "حذف فئة"), done: changed, missing: none,
  steps: [
    goProducts("catalog.categories"),
    {
      kind: "see", anchor: "catalog.categories", appears: "catalog.category.delete.dialog", screen: "catalog",
      title: w("Tap Delete", "دوس حذف"), short: w("Delete", "حذف"),
      say: w("Tap Delete on an empty category.", "دوس «حذف» على فئة فاضية."),
      fine: w("A category with items cannot be deleted. Move its items first.", "الفئة اللي فيها أصناف مش بتتمسح. انقل أصنافها الأول."),
      careful: w("A category with items cannot be deleted. Move its items first.", "الفئة اللي فيها أصناف مش بتتمسح. انقل أصنافها الأول."),
    },
    {
      kind: "tap", anchor: "catalog.category.delete.dialog", on: "catalog.category.delete.yes", screen: "catalog",
      title: w("Confirm", "أكّد"), short: w("Confirm", "أكّد"),
      say: w("Tap Delete to remove it.", "دوس «حذف» عشان تتمسح."),
      risky: {
        title: w("Delete this category? Tap Delete.", "تمسح الفئة دي؟ دوس «حذف»."),
        lose: w("It goes for good, with its photo, when you save categories.", "هتتمسح بصورتها ومش هترجع، لما تحفظ الفئات."),
        keep: w("Your items stay. Tap Cancel to keep it.", "أصنافك زي ما هي. دوس «إلغاء» لو عايز تسيبها."),
      },
    },
    save, publishProducts(),
  ],
};

export const publishMenu: Topic = {
  id: "publish-products", title: w("Publish products", "نشر المنتجات"),
  missing: {
    when: "catalog.nothing-waiting",
    title: w("Nothing is waiting", "مفيش حاجة مستنية"),
    body: w("Change something first. Publish changes then shows at the bottom.", "غيّر حاجة الأول. بعدها «نشر التغييرات» هيظهر تحت."),
  },
  done: {
    ...published,
    published: { title: w("Guests see your products now", "العملاء شايفين منتجاتك دلوقتي"), plain: w("Guests see your products now", "العملاء شايفين منتجاتك دلوقتي") },
  },
  steps: [
    goProducts(),
    publishProducts({
      say: w("Tap Publish changes, at the bottom.", "دوس «نشر التغييرات» تحت."),
      line: w("Now guests see your saved changes.", "دلوقتي العملاء بيشوفوا تعديلاتك المحفوظة."),
      careful: w("Changes you did not save are not sent.", "التعديلات اللي ما حفظتهاش مش هتتنشر."),
    }),
  ],
};
