// Products lessons for what a guest can choose or read on an item: facts and tags, sizes and extras, one choice sold out.
import type { Topic } from "../types";
import { change, changed, goProducts, noProducts, openProduct, publishProducts, saveProduct, w } from "./steps";

export const productDetails: Topic = {
  id: "product-details", title: w("Add facts and tags", "إضافة معلومات ووسوم"), done: changed, missing: noProducts,
  steps: [
    goProducts(), openProduct,
    change("catalog.product.details", w("Tags and facts", "الوسوم والمعلومات"),
      w("Tap a tag, or Add fact.", "دوس على وسم أو «إضافة معلومة»."),
      w("Finish your tags and facts. Then tap Next.", "خلّص الوسوم والمعلومات. وبعدين دوس «التالي»."),
      { line: w("Write each fact in both languages.", "اكتب كل معلومة بالعربي والإنجليزي.") }),
    saveProduct, publishProducts(),
  ],
};

export const productChoices: Topic = {
  id: "product-choices", title: w("Sizes, extras and choices", "المقاسات والإضافات والاختيارات"), done: changed, missing: noProducts,
  steps: [
    goProducts(), openProduct,
    change("catalog.product.options", w("Add the choices", "ضيف الاختيارات"),
      w("Tap Add option group.", "دوس «إضافة مجموعة خيارات»."),
      w("Fill the names in both languages. Then tap Next.", "اكتب الأسماء بالعربي والإنجليزي. وبعدين دوس «التالي»."),
      { line: w("One group per question, like Size or Extras. Each choice can add to the price.", "مجموعة لكل سؤال، زي المقاس أو الإضافات. وكل اختيار ممكن يزوّد على السعر.") }),
    saveProduct, publishProducts(),
  ],
};

export const soldOutChoice: Topic = {
  id: "sold-out-choice", title: w("One choice is sold out", "اختيار واحد خلص"), done: changed,
  missing: {
    when: "catalog.product.options.none", offer: "product-choices",
    title: w("This item has no choices yet", "الصنف ده لسه مالوش اختيارات"),
    body: w("Add choices to it first, or start again with another item.", "ضيف له اختيارات الأول، أو ابدأ من جديد بصنف تاني."),
    action: w("Add choices first", "ضيف اختيارات الأول"),
  },
  steps: [
    goProducts(), openProduct,
    {
      kind: "tap", anchor: "catalog.product.options", on: "catalog.product.choice.sold-out", screen: "catalog", shot: { ring: "catalog.product.choice.sold-out" },
      title: w("Mark the choice", "علّم على الاختيار"), short: w("Sold out", "نفد"),
      say: w("Tap Sold out under that choice.", "دوس «نفد من المخزون» تحت الاختيار ده."),
      careful: w("It stays sold out until you untick it, save and publish.", "بيفضل خلصان لحد ما تشيل العلامة وتحفظ وتنشر."),
    },
    saveProduct, publishProducts(),
  ],
};
