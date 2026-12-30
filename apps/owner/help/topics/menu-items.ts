// Products lessons for one item: add, change, hide, sold out, delete, move, copy and order.
import type { Topic } from "../types";
import { change, changed, done, ending, goProducts, noProducts, onlyYou, openProduct, publishProducts, published, saveAfter, step, w } from "./steps";

const lesson = (id: string, title: Topic["title"], steps: Topic["steps"], more: Partial<Topic> = {}): Topic =>
  ({ id, title, steps, done: changed, missing: noProducts, ...more });

export const addProduct = lesson("add-product", w("Add a product", "إضافة منتج"), [
  goProducts("catalog.add"),
  {
    kind: "see", anchor: "catalog.add", appears: "catalog.add-product", screen: "catalog",
    title: w("Tap Add", "اضغط «إضافة»"), short: w("Add", "إضافة"),
    say: w("Tap Add, at the top.", "اضغط «إضافة» بالأعلى."),
  },
  change("catalog.add-product.names", w("Type the name", "اكتب الاسم"),
    w("Type the name in the boxes.", "اكتب اسم المنتج في الخانتين."),
    w("Fill both languages if you can, then tap Next.", "املأ اللغتين إن أمكن، ثم اضغط «التالي»."),
    { short: w("Name", "الاسم"), shot: { value: w("Mango juice", "عصير مانجو") } }),
  change("catalog.add-product.price", w("Type the price", "اكتب السعر"),
    w("Tap the price box.", "اضغط على خانة السعر."),
    w("Type the price, or leave it empty. Then tap Next.", "اكتب السعر أو اتركه فارغًا، ثم اضغط «التالي»."),
    {
      line: w("Type the price, or leave it empty.", "اكتب السعر أو اتركه فارغًا."),
      careful: w("If you leave the price empty, customers don’t see the item.", "إذا تركت الخانة فارغة فلن يرى العملاء هذا الصنف."),
    }),
  change("catalog.add-product.category", w("Choose the category", "اختر الفئة"),
    w("Tap a category, or + New to make one.", "اضغط على فئة، أو «+ جديدة» لعمل فئة."),
    w("Picked it? Tap Next.", "اخترتها؟ اضغط «التالي»."),
    { line: w("Customers see only items that are in a category.", "يرى العملاء الأصناف التي داخل فئة فقط.") }),
  done("catalog.add-product.save", "catalog", w("Add it", "أضفه"), w("Tap Add and close.", "اضغط «إضافة وإغلاق»."), {
    ...onlyYou,
    fine: w("Adding many? Tap Add and next instead.", "لديك منتجات كثيرة؟ اضغط «إضافة والتالي»."),
    line: w("It is saved for you only. Customers do not see it yet.", "يُحفظ لك أنت فقط. لا يراه العملاء بعد."),
    failed: w("Not added. Read why above the buttons, fix it, then try again.", "لم يُضف. اقرأ السبب أعلى الأزرار، وأصلحه، ثم حاول مرة أخرى."),
  }),
  publishProducts(),
], {
  done: published, missing: [],
});

export const productWords = lesson("product-words", w("Change a name or description", "تغيير اسم أو وصف"), [
  goProducts(), openProduct,
  step("see", "catalog.product.words", w("Tap Edit", "اضغط «تعديل»"), w("Tap Edit, under the name.", "اضغط «تعديل» تحت الاسم."),
    { screen: "catalog", appears: "catalog.product.words.sheet", short: w("Edit", "تعديل") }),
  step("see", "catalog.product.words.done", w("Change the words", "غيّر الكلام"), w("Change the words, then tap Done.", "غيّر الكلام، ثم اضغط «تم»."),
    { screen: "catalog", gone: true, light: "catalog.product.words.sheet", shot: { ring: "catalog.product.words.done" },
      line: w("Change both languages.", "غيّره بالعربية والإنجليزية.") }),
  saveAfter("catalog.product.words"), publishProducts(),
]);

export const productPhoto = lesson("product-photo", w("Change a photo", "تغيير صورة"), [
  goProducts(), openProduct,
  change("photo.catalog", w("Choose the photo", "اختر الصورة"),
    w("Tap Choose photo, or Change photo.", "اضغط «اختيار صورة» أو «تغيير الصورة»."),
    w("Upload or pick a photo. When it shows, tap Next.", "ارفع صورة أو اخترها. عندما تظهر اضغط «التالي»."),
    {
      line: w("Upload a new photo, or pick one you uploaded before.", "ارفع صورة جديدة، أو اختر صورة رفعتها من قبل."),
      careful: w("Wait for the upload to end before you save.", "انتظر حتى ينتهي الرفع قبل الحفظ."),
    }),
  saveAfter("photo.catalog", w("Choose a photo first. Save then shows.", "اختر صورة أولًا ليظهر زر الحفظ.")), publishProducts(),
]);

export const hideProduct = lesson("hide-product", w("Hide an item", "إخفاء صنف"), [
  goProducts(), openProduct,
  {
    kind: "tap", anchor: "catalog.product.hidden", screen: "catalog",
    title: w("Hide it", "أخفه"), short: w("Hide it", "أخفه"),
    say: w("Turn on Hidden from customers.", "فعّل «مخفي عن العملاء»."),
    line: w("Turn it off later to show the item again.", "أوقفه لاحقًا ليظهر الصنف من جديد."),
  },
  saveAfter("catalog.product.hidden", w("Turn it on first. Save then shows.", "فعّله أولًا ليظهر زر الحفظ.")), publishProducts(),
], {
  missing: [noProducts, {
    when: "catalog.product.was-hidden", title: w("This item is already hidden", "هذا الصنف مخفي بالفعل"),
    body: w("Customers don’t see it. To hide another item, start again.", "لا يراه العملاء. لإخفاء صنف آخر، ابدأ من جديد."),
  }],
});

/** Marks one item sold out on the Products list, any row of it, and ends there: selling it again is only pointed at. */
export const soldOut = lesson("sold-out", w("Sold out today", "نفد اليوم"), [
  goProducts(),
  done("catalog.product.sold-out", "catalog", w("Turn on Sold out", "تفعيل «نفد»"),
    w("Turn on Sold out for the item that ran out.", "فعّل «نفد» للصنف الذي انتهى."), {
      light: "catalog.list", shot: { ring: "catalog.product.sold-out" },
      busy: { say: w("Wait a moment.", "انتظر لحظة."), note: w("Saving now", "جارٍ الحفظ الآن"), short: w("Saving…", "جارٍ الحفظ…") },
      failed: w("Not saved. Read why, then try again.", "لم يُحفظ. اقرأ السبب ثم حاول مرة أخرى."),
      fine: w("It turns itself off at 4 AM.", "يعود للبيع تلقائيًا الساعة 4 صباحًا."),
      line: w("On a published page, customers see it at once.", "إذا كانت صفحتك منشورة، يظهر ذلك للعملاء فورًا."),
    }),
  step("read", "catalog.sold-out-today", w("Selling it again", "إعادة البيع"),
    w("To sell it again later, use Sold out today.", "لإعادة بيعه لاحقًا، استخدم «نفد اليوم»."),
    {
      screen: "catalog", fine: w("Open it, then tap Sell again.", "افتحه، ثم اضغط «إعادة البيع»."),
      // the row is on the list only: from an item's own page, lead back to it
      holds: true, via: { anchor: "catalog.back", say: w("Tap Products at the top to go back.", "اضغط «المنتجات» بالأعلى للرجوع.") },
    }),
], {
  done: {
    published: ending(w("Sold out. Customers can’t order it now", "تم. لا يمكن للعملاء طلبه الآن")),
    sent: ending(w("Sold out. Customers will see it in a few minutes", "تم. سيظهر للعملاء بعد دقائق")),
    saved: ending(w("Saved. Publish your page again so customers see it", "تم الحفظ. انشر صفحتك مرة أخرى ليظهر للعملاء")),
  },
});

export const deleteProduct = lesson("delete-product", w("Delete an item", "حذف صنف"), [
  goProducts(), openProduct,
  {
    kind: "see", anchor: "catalog.product.delete", appears: "catalog.product.delete.confirm", screen: "catalog",
    title: w("Tap Delete", "اضغط «حذف»"), short: w("Delete", "حذف"),
    say: w("Tap Delete. The app asks you first.", "اضغط «حذف». سيسألك التطبيق أولًا."),
  },
  done("catalog.product.delete.confirm", "catalog", w("Confirm", "أكّد"), w("Tap Delete to remove it.", "اضغط «حذف» لإزالته."), {
    risky: {
      title: w("Delete {item}? Tap Delete.", "حذف {item}؟ اضغط «حذف»."),
      lose: w("You can tap Undo for 10 seconds. Customers see it until you publish.", "يمكنك الضغط على «تراجع» خلال 10 ثوانٍ. يظل العملاء يرونه حتى تنشر."),
      keep: w("Your other items stay. Tap Cancel to keep it.", "تبقى أصنافك الأخرى. اضغط «إلغاء» للاحتفاظ به."),
    },
    careful: w("After 10 seconds it cannot be brought back. To stop selling it for a while, hide it instead.", "بعد 10 ثوانٍ لا يمكن استرجاعه. لإيقاف بيعه مؤقتًا، أخفه."),
    failed: w("Not deleted. Read why at the top, then try again.", "لم يُحذف. اقرأ السبب بالأعلى، ثم حاول مرة أخرى."),
  }),
  publishProducts({
    holds: true,
    // While Undo is up the delete is not sent yet, though Publish changes may show for earlier changes: light the Undo
    // line, so the bubble never covers it.
    ask: { anchor: "catalog.product.delete.held", say: w("Wait 10 seconds before publishing. Undo brings it back.", "انتظر 10 ثوانٍ قبل النشر. «تراجع» يعيد الصنف.") },
    // The delete is sent when its Undo ends, and only then does Publish changes show.
    via: { anchor: "catalog.list", say: w("Wait 10 seconds. Publish changes then shows.", "انتظر 10 ثوانٍ حتى يظهر «نشر التغييرات».") },
    lack: {
      when: "catalog.product.delete.undone", title: w("The item is back", "عاد الصنف"),
      body: w("You tapped Undo, so nothing was deleted. To delete an item, start again.", "ضغطت «تراجع»، فلم يُحذف شيء. لحذف صنف، ابدأ من جديد."),
    },
  }),
]);

export const moveProduct = lesson("move-product", w("Move an item to another category", "نقل صنف إلى فئة أخرى"), [
  goProducts(), openProduct,
  step("see", "catalog.product.category", w("Tap Category", "اضغط «الفئة»"), w("Tap Category.", "اضغط «الفئة»."),
    { screen: "catalog", appears: "catalog.product.category.list" }),
  change("catalog.product.category.list", w("Choose the category", "اختر الفئة"), w("Tap the new category, then the old one.", "اضغط على الفئة الجديدة ثم القديمة."),
    w("Picked it? Tap Next.", "اخترتها؟ اضغط «التالي»."),
    { line: w("The dark ones are where the item is now.", "الفئات الداكنة هي التي فيها الصنف الآن.") }),
  saveAfter("catalog.product.category.list"), publishProducts(),
], {
  missing: [noProducts, {
    when: "catalog.product.category.nowhere", offer: "add-category",
    title: w("There is no other category", "لا توجد فئة أخرى"),
    body: w("Add a category first, then move the item to it.", "أضف فئة أولًا، ثم انقل الصنف إليها."),
    action: w("Add a category first", "أضف فئة أولًا"),
  }],
});

export const copyProduct = lesson("copy-product", w("Copy an item", "تكرار صنف"), [
  goProducts(), openProduct,
  done("catalog.product.duplicate", "catalog", w("Copy it", "كرّره"), w("Tap Duplicate.", "اضغط «تكرار»."), {
    ...onlyYou,
    line: w("The copy is saved for you at once, with (copy) after its name.", "تُحفظ النسخة لك فورًا، وفي آخر اسمها (نسخة)."),
  }),
  publishProducts({
    fine: w("The copy’s name ends in (copy). Rename it first? Tap Not yet.", "اسم النسخة آخره (نسخة). لتغييره أولًا اضغط «ليس بعد»."),
    careful: w("Rename the copy before you publish, or customers see (copy) in its name.", "غيّر اسم النسخة قبل النشر، وإلا رأى العملاء كلمة (نسخة)."),
  }),
]);

export const orderProducts = lesson("order-products", w("Change the order of items", "ترتيب الأصناف"), [
  goProducts(), openProduct,
  step("see", "catalog.product.place", w("Open its place", "افتح ترتيبه"), w("Tap Place in the list.", "اضغط «الترتيب في القائمة»."),
    { screen: "catalog", appears: "catalog.product.place.moves" }),
  done("catalog.product.place.moves", "catalog", w("Move it", "حرّكه"), w("Tap Up or Down.", "اضغط «لأعلى» أو «لأسفل»."), {
    ...onlyYou,
    line: w("Each tap moves it one place and saves it for you.", "كل ضغطة تحركه مكانًا واحدًا وتحفظه."),
  }),
  publishProducts({ fine: w("To move it further, tap Not yet, then tap again.", "لتحريكه أكثر اضغط «ليس بعد»، ثم اضغط مرة أخرى.") }),
], {
  missing: [noProducts, {
    when: "catalog.product.place.alone", title: w("This item is alone here", "هذا الصنف وحده هنا"),
    body: w("There is nothing to move it past. Start again with another item.", "لا يوجد ما يتقدم عليه. ابدأ من جديد بصنف آخر."),
  }],
});
