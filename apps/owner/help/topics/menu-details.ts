// Products lessons for what a guest can choose or read on an item: facts and tags, sizes and extras, one choice sold out.
import type { Topic } from "../types";
import { change, changed, goProducts, noProducts, openProduct, publishProducts, saveProduct, step, w } from "./steps";

export const productDetails: Topic = {
  id: "product-details", title: w("Add tags and more info", "إضافة علامات ومعلومات"), done: changed, missing: noProducts,
  steps: [
    goProducts(), openProduct,
    change("catalog.product.details", w("Tags and more info", "العلامات والمعلومات"),
      w("Tap Tags or More info, and fill them in.", "دوس «العلامات» أو «معلومات أكثر» واملاهم."),
      w("Finish your tags and info. Then tap Next.", "خلّص العلامات والمعلومات. وبعدين دوس «التالي»."),
      { line: w("Write each fact in both languages.", "اكتب كل معلومة بالعربي والإنجليزي.") }),
    saveProduct, publishProducts(),
  ],
};

export const productChoices: Topic = {
  id: "product-choices", title: w("Sizes, extras and choices", "المقاسات والإضافات والاختيارات"), done: changed, missing: noProducts,
  steps: [
    goProducts(), openProduct,
    change("catalog.product.options.add", w("Add the choices", "ضيف الاختيارات"),
      w("Tap Add to this item.", "دوس «أضف إلى هذا الصنف»."),
      w("Pick what you are adding, fill it in and tap Done. Then tap Next.", "اختار هتضيف إيه، املاه ودوس «تم». وبعدين دوس «التالي»."),
      { line: w("A size they must pick, extras they can skip, or other items from your menu.", "مقاس لازم يختاره، أو إضافات يقدر يتخطاها، أو أصناف تانية من قايمتك.") }),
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
    step("see", "catalog.product.group.edit", w("Open the group", "افتح المجموعة"), w("Tap Edit on the group with that choice.", "دوس «تعديل» على المجموعة اللي فيها الاختيار."),
      { screen: "catalog", appears: "catalog.option.group" }),
    {
      kind: "tap", anchor: "catalog.option.group", on: "catalog.option.sold-out", screen: "catalog", shot: { ring: "catalog.option.sold-out" },
      title: w("Mark the choice", "علّم على الاختيار"), short: w("Sold out", "نفد"),
      say: w("Tick Sold out under that choice.", "علّم «نفد» تحت الاختيار ده."),
      careful: w("It stays sold out until you untick it, save and publish.", "بيفضل خلصان لحد ما تشيل العلامة وتحفظ وتنشر."),
      line: w("An item taken from your menu is sold out when that item is.", "الصنف اللي من قايمتك بيخلص لما الصنف نفسه يخلص."),
    },
    step("see", "catalog.option.done", w("Close the group", "اقفل المجموعة"), w("Tap Done.", "دوس «تم»."), { screen: "catalog", gone: true }),
    saveProduct, publishProducts(),
  ],
};
