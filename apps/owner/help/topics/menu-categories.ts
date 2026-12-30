// Category lessons (add, rename, move, delete) and publishing the product changes.
import type { Step, Topic } from "../types";
import { change, changed, done, goProducts, noCategory, onlyYou, publishProducts, published, step, w } from "./steps";

const hidden = w("Published. A category shows once it has an item", "تم النشر. تظهر الفئة عندما يكون فيها صنف");
const categoryDone: NonNullable<Topic["done"]> = {
  ...published,
  published: { title: hidden, plain: hidden },
  sent: { title: hidden, plain: hidden },
};

const save: Step = done("catalog.categories.save", "catalog", w("Save the category", "احفظ الفئة"),
  w("Tap Save category.", "اضغط «احفظ الفئة»."), {
    ...onlyYou,
    line: w("Nothing is kept until you save.", "لا يُحفظ شيء حتى تضغط الحفظ."),
  });

const none = noCategory(w("Add one first.", "أضف فئة أولًا."));

const open = step("see", "catalog.category.edit", w("Open the category", "افتح الفئة"), w("Tap Edit beside the category.", "اضغط «تعديل» بجانب الفئة."),
  { screen: "catalog", light: "catalog.categories", shot: { ring: "catalog.category.edit" }, appears: "catalog.category.sheet" });

export const addCategory: Topic = {
  id: "add-category", title: w("Add a category", "إضافة فئة"), done: categoryDone,
  steps: [
    goProducts("catalog.category.add"),
    step("see", "catalog.category.add", w("Tap New category", "اضغط «فئة جديدة»"), w("Tap New category, under the list.", "اضغط «فئة جديدة» تحت القائمة."),
      { screen: "catalog", appears: "catalog.category.sheet", short: w("New category", "فئة جديدة") }),
    change("catalog.category.names", w("Type the name", "اكتب الاسم"),
      w("Type the category name in the boxes.", "اكتب اسم الفئة في الخانتين."),
      w("Fill both languages if you can, then tap Next.", "املأ اللغتين إن أمكن، ثم اضغط «التالي»."),
      { short: w("Name", "الاسم"), shot: { value: w("Juices", "عصائر") } }),
    save,
    publishProducts({ fine: w("Customers see a category once it has an item.", "يرى العملاء الفئة عندما يكون فيها صنف.") }),
  ],
};

export const renameCategory: Topic = {
  id: "rename-category", title: w("Rename a category", "تغيير اسم فئة"), done: changed, missing: none,
  steps: [
    goProducts("catalog.categories"),
    open,
    change("catalog.category.names", w("Change the name", "غيّر الاسم"),
      w("Tap the name you want to change.", "اضغط على الاسم الذي تريد تغييره."),
      w("Changed it? Tap Next.", "غيّرته؟ اضغط «التالي»."),
      { line: w("Change both languages.", "غيّره بالعربية والإنجليزية.") }),
    save, publishProducts(),
  ],
};

export const moveCategory: Topic = {
  id: "move-category", title: w("Change the order of categories", "ترتيب الفئات"), done: changed,
  missing: [none, {
    when: "catalog.category.alone", offer: "add-category",
    title: w("You have only one category", "لديك فئة واحدة فقط"),
    body: w("Add another one, then you can change their order.", "أضف فئة أخرى لتغيّر ترتيبها."),
    action: w("Add a category first", "أضف فئة أولًا"),
  }],
  steps: [
    goProducts("catalog.categories"),
    open,
    change("catalog.category.place", w("Move it", "حرّكها"),
      w("Tap Up or Down.", "اضغط «لأعلى» أو «لأسفل»."),
      w("Move it as you like. Then tap Next.", "رتّبها كما تريد، ثم اضغط «التالي»."),
      { line: w("Each tap moves the category one place.", "كل ضغطة تحرك الفئة مكانًا واحدًا.") }),
    save, publishProducts(),
  ],
};

export const deleteCategory: Topic = {
  id: "delete-category", title: w("Delete a category", "حذف فئة"), done: changed,
  missing: [none, {
    when: "catalog.category.delete.nowhere", title: w("Its items need another category", "أصنافها تحتاج إلى فئة أخرى"),
    body: w("Close this window, add another category, then delete this one.", "أغلق النافذة، وأضف فئة أخرى، ثم احذف هذه."),
  }],
  steps: [
    goProducts("catalog.categories"),
    open,
    step("see", "catalog.category.delete", w("Tap Delete category", "اضغط «احذف الفئة»"), w("Tap Delete category.", "اضغط «احذف الفئة»."),
      { screen: "catalog", appears: "catalog.category.delete.dialog", short: w("Delete", "حذف") }),
    done("catalog.category.delete.yes", "catalog", w("Confirm", "أكّد"),
      w("Asked where items go? Pick, then Move and delete. If not, tap Delete.", "سُئلت أين تنقل الأصناف؟ اختر ثم «انقل واحذف». وإلا اضغط «حذف»."), {
        ...onlyYou,
        // The whole question: where the items go is chosen in it too.
        light: "catalog.category.delete.dialog",
        risky: {
          title: w("Delete this category?", "حذف هذه الفئة؟"),
          lose: w("It goes for good, with its photo.", "تُحذف مع صورتها ولا يمكن استرجاعها."),
          keep: w("Your items stay. Tap Cancel to keep it.", "تبقى أصنافك. اضغط «إلغاء» للاحتفاظ بها."),
        },
      }),
    publishProducts(),
  ],
};

export const publishMenu: Topic = {
  id: "publish-products", title: w("Publish products", "نشر المنتجات"),
  missing: {
    when: "catalog.nothing-waiting",
    title: w("Nothing is waiting", "لا يوجد ما ينتظر النشر"),
    body: w("Change something first. Publish changes then shows at the bottom.", "غيّر شيئًا أولًا، ثم يظهر «نشر التغييرات» بالأسفل."),
  },
  done: {
    ...published,
    published: { title: w("Customers see your products now", "يرى العملاء منتجاتك الآن"), plain: w("Customers see your products now", "يرى العملاء منتجاتك الآن") },
  },
  steps: [
    goProducts(),
    publishProducts({
      say: w("Tap Publish changes, at the bottom.", "اضغط «نشر التغييرات» بالأسفل."),
      // Something typed and not saved stands where Publish will be.
      via: { anchor: "catalog.product.save", say: w("Tap Save changes first.", "اضغط «حفظ التغييرات» أولًا.") },
      line: w("Now customers see your saved changes.", "الآن يرى العملاء تعديلاتك المحفوظة."),
      careful: w("Changes you did not save are not sent.", "التعديلات غير المحفوظة لا تُنشر."),
    }),
  ],
};
