// Products lessons for what a customer can choose or read on an item: facts and tags, sizes and extras, one choice sold out.
import type { Topic } from "../types";
import { change, changed, goProducts, noProducts, openProduct, publishProducts, saveAfter, step, w } from "./steps";

export const productDetails: Topic = {
  id: "product-details", title: w("Add tags and more info", "إضافة علامات ومعلومات"), done: changed, missing: noProducts,
  steps: [
    goProducts(), openProduct,
    change("catalog.product.details", w("Tags and more info", "العلامات والمعلومات"),
      w("Tap Tags, Comes with or More info.", "اضغط «العلامات» أو «يأتي معه» أو «معلومات أكثر»."),
      w("Finished filling them in? Tap Next.", "انتهيت من ملئها؟ اضغط «التالي»."),
      { line: w("Write each fact in both languages.", "اكتب كل معلومة بالعربية والإنجليزية.") }),
    saveAfter("catalog.product.details"), publishProducts(),
  ],
};

export const productChoices: Topic = {
  id: "product-choices", title: w("Sizes, extras and choices", "المقاسات والإضافات والاختيارات"), done: changed, missing: noProducts,
  steps: [
    goProducts(), openProduct,
    step("see", "catalog.product.options.add", w("Add to this item", "أضف إلى الصنف"), w("Tap Add to this item.", "اضغط «أضف إلى هذا الصنف»."),
      { screen: "catalog", appears: "catalog.option.ask",
        line: w("A size they must pick, extras they can skip, or other items from your menu.", "مقاس لا بد من اختياره، أو إضافات يمكن تخطيها، أو أصناف من قائمتك.") }),
    step("see", "catalog.option.ask", w("Choose what to add", "اختر ما تضيفه"), w("Tap what you are adding.", "اضغط على ما تريد إضافته."),
      { screen: "catalog", gone: true }),
    // Items from the menu have a window of their own: the lesson steps aside until it is closed.
    step("see", "catalog.option.done", w("Fill it in", "املأ البيانات"), w("Fill it in, then tap Done.", "املأ البيانات، ثم اضغط «تم»."),
      { screen: "catalog", gone: true, light: "catalog.option.group", shot: { ring: "catalog.option.done" } }),
    saveAfter("catalog.product.options.add", w("Add a choice first. Save then shows.", "أضف اختيارًا أولًا ليظهر زر الحفظ.")), publishProducts(),
  ],
};

export const soldOutChoice: Topic = {
  id: "sold-out-choice", title: w("One choice is sold out", "نفاد اختيار واحد"), done: changed,
  missing: [noProducts, {
    when: "catalog.product.options.none", offer: "product-choices",
    title: w("This item has no choices yet", "هذا الصنف بلا اختيارات"),
    body: w("Add choices to it first, or start again with another item.", "أضف له اختيارات أولًا، أو ابدأ من جديد بصنف آخر."),
    action: w("Add choices first", "أضف اختيارات أولًا"),
  }],
  steps: [
    goProducts(), openProduct,
    step("see", "catalog.product.group.edit", w("Open the group", "افتح المجموعة"), w("Tap Edit on the group with that choice.", "اضغط «تعديل» على المجموعة التي فيها الاختيار."),
      { screen: "catalog", light: "catalog.product.options", shot: { ring: "catalog.product.group.edit" }, appears: "catalog.option.group" }),
    change("catalog.option.group", w("Mark the choice", "علّم على الاختيار"),
      w("Tick Sold out under that choice.", "علّم «نفد» تحت هذا الاختيار."),
      w("Is it ticked? Tap Next.", "هل ظهرت العلامة؟ اضغط «التالي»."),
      { on: "catalog.option.sold-out", short: w("Sold out", "نفد"), shot: { ring: "catalog.option.sold-out" },
        careful: w("It stays sold out until you untick it, save and publish.", "يظل نافدًا حتى تزيل العلامة وتحفظ وتنشر."),
        line: w("An item from your menu is also sold out when the item is.", "الصنف المأخوذ من قائمتك ينفد أيضًا عندما ينفد الصنف نفسه.") }),
    step("see", "catalog.option.done", w("Close the group", "أغلق المجموعة"), w("Tap Done.", "اضغط «تم»."), { screen: "catalog", gone: true }),
    saveAfter("catalog.product.group.edit", w("Nothing changed. Tick Sold out first.", "لم يتغير شيء. علّم «نفد» أولًا.")), publishProducts(),
  ],
};
