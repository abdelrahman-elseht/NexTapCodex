// The Products and category jobs as documents. Each shows its lesson's own steps.
import type { HelpDoc, Topic } from "../types";
import { addCategory, deleteCategory, moveCategory, publishMenu, renameCategory } from "./menu-categories";
import { productChoices, productDetails, soldOutChoice } from "./menu-details";
import { addProduct, copyProduct, deleteProduct, hideProduct, moveProduct, orderProducts, productPhoto, productWords } from "./menu-items";
import { stepsFrom } from "./steps-from";

const job = (lesson: Topic, en: string, ar: string, more: Partial<HelpDoc> = {}): HelpDoc => ({
  id: lesson.id, screen: "catalog", need: { feature: "catalog" }, lesson: lesson.id, title: lesson.title, words: { en, ar }, steps: stepsFrom(lesson), ...more,
});

export const menuJobDocs: HelpDoc[] = [
  job(addProduct, "add new product item dish drink create insert menu",
    "اضافة اضيف ضيف منتج صنف جديد اكلة مشروب المنيو انزل", { related: "missing-item" }),
  job(productWords, "change edit rename name title description text spelling wrong product item",
    "تغيير تعديل اغير اعدل اسم الصنف المنتج وصف كلام غلط املا"),
  job(productPhoto, "photo picture image pic upload camera change add product item",
    "صورة صوره صور ارفع رفع كاميرا تغيير صورة المنتج الصنف"),
  job(hideProduct, "hide show remove from menu temporarily invisible unhide item product",
    "اخفي اخفاء خبي اظهر شيل من المنيو مؤقت صنف منتج", { related: "missing-item" }),
  job(deleteProduct, "delete remove erase trash product item permanently",
    "امسح مسح احذف حذف شيل الغي صنف منتج نهائي"),
  job(moveProduct, "move item product another category section transfer",
    "انقل نقل صنف منتج فئة تانية قسم"),
  job(copyProduct, "copy duplicate clone same similar item product",
    "تكرار كرر انسخ نسخ نسخة صنف منتج زيه"),
  job(orderProducts, "order sort arrange reorder up down first top items",
    "ترتيب رتب ارتب فوق تحت الاول صنف منتج"),
  job(productChoices, "size sizes extras add-ons choices options variants small large toppings",
    "مقاس مقاسات حجم احجام اضافات اختيارات صغير كبير وسط"),
  job(soldOutChoice, "size choice option extra sold out finished not available one",
    "مقاس اختيار اضافة خلص خلصت نفد مش موجود"),
  job(productDetails, "facts tags badges calories allergy spicy vegan new popular details",
    "معلومات وسوم علامة سعرات حساسية حار نباتي جديد تفاصيل"),
  job(addCategory, "add new category section group menu",
    "اضافة ضيف فئة قسم تصنيف مجموعة جديدة المنيو"),
  job(renameCategory, "rename change name category section",
    "تغيير اسم اغير الفئة القسم التصنيف"),
  job(moveCategory, "order sort arrange reorder move up down categories sections",
    "ترتيب رتب الفئات الاقسام فوق تحت"),
  job(deleteCategory, "delete remove category section empty",
    "امسح مسح احذف حذف فئة قسم"),
  job(publishMenu, "publish products menu show changes live update guests",
    "نشر انشر المنتجات المنيو التعديلات تظهر للعملاء"),
];
