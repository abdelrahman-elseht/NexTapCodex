// Category lessons (add, rename, move, delete) and publishing the product changes.
import type { Step, Topic } from "../types";
import { change, changed, done, goProducts, publishProducts, published, words } from "./menu-steps";

const hidden = words("Published. A category shows once it has an item", "اتنشر. الفئة بتظهر لما يبقى فيها صنف");
const categoryDone: NonNullable<Topic["done"]> = {
  ...published,
  published: { title: hidden, plain: hidden },
  sent: { title: hidden, plain: hidden },
};

const save: Step = done("catalog.categories.save", "catalog", words("Save categories", "احفظ الفئات"),
  words("Tap Save categories.", "دوس «حفظ الفئات»."), {
    note: words("Only you will see it", "انت بس اللي هتشوفه"),
    line: words("Nothing is kept until you save.", "مفيش حاجة بتتحفظ غير لما تحفظ."),
  });

const none: NonNullable<Topic["missing"]> = {
  when: "catalog.add-product.no-category", offer: "add-category",
  title: words("You have no category yet", "لسه ما عندكش فئة"),
  body: words("Add one first.", "ضيف فئة الأول."),
  action: words("Add a category first", "ضيف فئة الأول"),
};

export const addCategory: Topic = {
  id: "add-category", title: words("Add a category", "إضافة فئة"), done: categoryDone,
  steps: [
    goProducts("catalog.categories"),
    {
      kind: "fill", anchor: "catalog.category.new.en", screen: "catalog",
      title: words("Type the English name", "اكتب الاسم بالإنجليزي"), short: words("English name", "الاسم بالإنجليزي"),
      say: words("Type the category name in English, then tap Done.", "اكتب اسم الفئة بالإنجليزي، وبعدين دوس «تم» في الكيبورد."),
    },
    {
      kind: "fill", anchor: "catalog.category.new.ar", screen: "catalog",
      title: words("Type the Arabic name", "اكتب الاسم بالعربي"), short: words("Arabic name", "الاسم بالعربي"),
      say: words("Type the category name in Arabic, then tap Done.", "اكتب اسم الفئة بالعربي، وبعدين دوس «تم» في الكيبورد."),
    },
    {
      kind: "see", anchor: "catalog.category.new.add", appears: "catalog.category", fresh: true, screen: "catalog",
      title: words("Add it to the list", "ضيفها للقايمة"), short: words("Add category", "إضافة فئة"),
      say: words("Tap Add category.", "دوس «إضافة فئة»."),
    },
    save,
    publishProducts({ fine: words("Guests see a category once it has an item.", "العملاء بيشوفوا الفئة لما يبقى فيها صنف.") }),
  ],
};

export const renameCategory: Topic = {
  id: "rename-category", title: words("Rename a category", "تغيير اسم فئة"), done: changed, missing: none,
  steps: [
    goProducts("catalog.categories"),
    change("catalog.categories", words("Change the name", "غيّر الاسم"),
      words("Tap the name you want to change.", "دوس على الاسم اللي عايز تغيّره."),
      words("Change it in both languages. Then tap Next.", "غيّره بالعربي والإنجليزي. وبعدين دوس «التالي»."),
      { line: words("Change it in both languages.", "غيّره بالعربي والإنجليزي.") }),
    save, publishProducts(),
  ],
};

export const moveCategory: Topic = {
  id: "move-category", title: words("Change the order of categories", "ترتيب الفئات"), done: changed, missing: none,
  steps: [
    goProducts("catalog.categories"),
    change("catalog.categories", words("Move it", "حرّكها"),
      words("Tap Up or Down beside a category.", "دوس «لأعلى» أو «لأسفل» جنب الفئة."),
      words("Move them as you like. Then tap Next.", "رتّبهم زي ما تحب. وبعدين دوس «التالي»."),
      { line: words("Each tap moves a category one place.", "كل دوسة بتحرك الفئة مكان واحد.") }),
    save, publishProducts(),
  ],
};

export const deleteCategory: Topic = {
  id: "delete-category", title: words("Delete a category", "حذف فئة"), done: changed, missing: none,
  steps: [
    goProducts("catalog.categories"),
    {
      kind: "see", anchor: "catalog.categories", appears: "catalog.category.delete.dialog", screen: "catalog",
      title: words("Tap Delete", "دوس حذف"), short: words("Delete", "حذف"),
      say: words("Tap Delete on an empty category.", "دوس «حذف» على فئة فاضية."),
      fine: words("A category with items cannot be deleted. Move its items first.", "الفئة اللي فيها أصناف مش بتتمسح. انقل أصنافها الأول."),
      careful: words("A category with items cannot be deleted. Move its items first.", "الفئة اللي فيها أصناف مش بتتمسح. انقل أصنافها الأول."),
    },
    {
      kind: "tap", anchor: "catalog.category.delete.dialog", on: "catalog.category.delete.yes", screen: "catalog",
      title: words("Confirm", "أكّد"), short: words("Confirm", "أكّد"),
      say: words("Tap Delete to remove it.", "دوس «حذف» عشان تتمسح."),
      risky: {
        title: words("Delete this category? Tap Delete.", "تمسح الفئة دي؟ دوس «حذف»."),
        lose: words("It goes for good, with its photo, when you save categories.", "هتتمسح بصورتها ومش هترجع، لما تحفظ الفئات."),
        keep: words("Your items stay. Tap Cancel to keep it.", "أصنافك زي ما هي. دوس «إلغاء» لو عايز تسيبها."),
      },
    },
    save, publishProducts(),
  ],
};

export const publishMenu: Topic = {
  id: "publish-products", title: words("Publish products", "نشر المنتجات"),
  done: {
    ...published,
    published: { title: words("Guests see your products now", "العملاء شايفين منتجاتك دلوقتي"), plain: words("Guests see your products now", "العملاء شايفين منتجاتك دلوقتي") },
  },
  steps: [
    goProducts("catalog.publish"),
    publishProducts({
      say: words("Tap Publish products. Guests see your changes.", "دوس «نشر المنتجات». العملاء هيشوفوا تعديلاتك."),
      line: words("Now guests see your saved changes.", "دلوقتي العملاء بيشوفوا تعديلاتك المحفوظة."),
      careful: words("Changes you did not save are not sent.", "التعديلات اللي ما حفظتهاش مش هتتنشر."),
    }),
  ],
};
