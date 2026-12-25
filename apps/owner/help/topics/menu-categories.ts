// Category lessons (add, rename, move, delete) and publishing the product changes.
import type { Step, Topic } from "../types";
import { change, changed, done, goProducts, noCategory, onlyYou, publishProducts, published, step, w } from "./steps";

const hidden = w("Published. A category shows once it has an item", "اتنشر. الفئة بتظهر لما يبقى فيها صنف");
const categoryDone: NonNullable<Topic["done"]> = {
  ...published,
  published: { title: hidden, plain: hidden },
  sent: { title: hidden, plain: hidden },
};

const save: Step = done("catalog.categories.save", "catalog", w("Save the category", "احفظ الفئة"),
  w("Tap Save category.", "دوس «احفظ الفئة»."), {
    ...onlyYou,
    line: w("Nothing is kept until you save.", "مفيش حاجة بتتحفظ غير لما تحفظ."),
  });

const none = noCategory(w("Add one first.", "ضيف فئة الأول."));

const open = step("see", "catalog.category.edit", w("Open the category", "افتح الفئة"), w("Tap Edit beside the category.", "دوس «تعديل» جنب الفئة."),
  { screen: "catalog", appears: "catalog.category.sheet" });

export const addCategory: Topic = {
  id: "add-category", title: w("Add a category", "إضافة فئة"), done: categoryDone,
  steps: [
    goProducts("catalog.category.add"),
    step("see", "catalog.category.add", w("Tap New category", "دوس «فئة جديدة»"), w("Tap New category, under the list.", "دوس «فئة جديدة» تحت القايمة."),
      { screen: "catalog", appears: "catalog.category.sheet", short: w("New category", "فئة جديدة") }),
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
    save,
    publishProducts({ fine: w("Guests see a category once it has an item.", "العملاء بيشوفوا الفئة لما يبقى فيها صنف.") }),
  ],
};

export const renameCategory: Topic = {
  id: "rename-category", title: w("Rename a category", "تغيير اسم فئة"), done: changed, missing: none,
  steps: [
    goProducts("catalog.categories"),
    open,
    change("catalog.category.sheet", w("Change the name", "غيّر الاسم"),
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
    open,
    change("catalog.category.place", w("Move it", "حرّكها"),
      w("Tap Up or Down.", "دوس «لأعلى» أو «لأسفل»."),
      w("Move it as you like. Then tap Next.", "رتّبها زي ما تحب. وبعدين دوس «التالي»."),
      { line: w("Each tap moves the category one place.", "كل دوسة بتحرك الفئة مكان واحد.") }),
    save, publishProducts(),
  ],
};

export const deleteCategory: Topic = {
  id: "delete-category", title: w("Delete a category", "حذف فئة"), done: changed, missing: none,
  steps: [
    goProducts("catalog.categories"),
    open,
    step("see", "catalog.category.delete", w("Tap Delete category", "دوس «احذف الفئة»"), w("Tap Delete category.", "دوس «احذف الفئة»."),
      { screen: "catalog", appears: "catalog.category.delete.dialog", short: w("Delete", "حذف") }),
    done("catalog.category.delete.yes", "catalog", w("Confirm", "أكّد"),
      w("Has items? Pick where they go, then tap Move and delete. Empty? Tap Delete.", "فيها أصناف؟ اختار تروح فين ودوس «انقل واحذف». فاضية؟ دوس «حذف»."), {
        ...onlyYou,
        risky: {
          title: w("Delete this category?", "تمسح الفئة دي؟"),
          lose: w("It goes for good, with its photo.", "هتتمسح بصورتها ومش هترجع."),
          keep: w("Your items stay. Tap Cancel to keep it.", "أصنافك زي ما هي. دوس «إلغاء» لو عايز تسيبها."),
        },
        fine: w("Greyed out? Choose where the items go first.", "الزرار باهت؟ اختار الأصناف تروح فين الأول."),
      }),
    publishProducts(),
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
