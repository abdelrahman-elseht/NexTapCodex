// Products lessons for one item: add, change, hide, sold out, delete, move, copy and order.
import type { Topic } from "../types";
import { change, changed, done, goProducts, noProducts, onlyYou, openProduct, publishProducts, published, saveProduct, step, w } from "./steps";

const lesson = (id: string, title: Topic["title"], steps: Topic["steps"], more: Partial<Topic> = {}): Topic =>
  ({ id, title, steps, done: changed, missing: noProducts, ...more });

export const addProduct = lesson("add-product", w("Add a product", "إضافة منتج"), [
  goProducts("catalog.add"),
  {
    kind: "see", anchor: "catalog.add", appears: "catalog.add-product", screen: "catalog",
    title: w("Tap Add", "دوس «إضافة»"), short: w("Add", "إضافة"),
    say: w("Tap Add, at the top.", "دوس «إضافة» فوق."),
  },
  {
    kind: "fill", anchor: "catalog.add-product.en", screen: "catalog", shot: { value: "Mango juice" },
    title: w("Type the English name", "اكتب الاسم بالإنجليزي"), short: w("English name", "الاسم بالإنجليزي"),
    say: w("Type the name in English, then tap Done.", "اكتب الاسم بالإنجليزي، وبعدين دوس «تم» في الكيبورد."),
  },
  {
    kind: "fill", anchor: "catalog.add-product.ar", screen: "catalog", shot: { value: "عصير مانجو" },
    title: w("Type the Arabic name", "اكتب الاسم بالعربي"), short: w("Arabic name", "الاسم بالعربي"),
    say: w("Type the name in Arabic, then tap Done.", "اكتب الاسم بالعربي، وبعدين دوس «تم» في الكيبورد."),
  },
  change("catalog.add-product.price", w("Type the price", "اكتب السعر"),
    w("Tap the price box.", "دوس على خانة السعر."),
    w("Type the price, or leave it empty. Then tap Next.", "اكتب السعر أو سيبه فاضي. وبعدين دوس «التالي»."),
    {
      line: w("Type the price, or leave it empty.", "اكتب السعر أو سيبه فاضي."),
      careful: w("If you leave the price empty, guests see no price.", "لو سبت السعر فاضي، مفيش سعر هيظهر."),
    }),
  change("catalog.add-product.category", w("Choose the category", "اختار الفئة"),
    w("Tap a category, or + New to make one.", "دوس على فئة، أو «+ جديدة» عشان تعمل واحدة."),
    w("Picked it? Tap Next.", "اخترتها؟ دوس «التالي»."),
    { line: w("Guests see only items that are in a category.", "العملاء بيشوفوا بس الأصناف اللي جوه فئة.") }),
  done("catalog.add-product.save", "catalog", w("Add it", "ضيفه"), w("Tap Add and close.", "دوس «إضافة وإغلاق»."), {
    ...onlyYou,
    fine: w("Adding many? Tap Add and next instead.", "هتضيف كتير؟ دوس «إضافة والتالي»."),
    line: w("It is saved for you only. Guests do not see it yet.", "بيتحفظ ليك انت بس. العملاء لسه مش شايفينه."),
    failed: w("Not added. Read why above the buttons, fix it, then try again.", "متضافش. اقرا السبب فوق الأزرار، صلّحه، وحاول تاني."),
  }),
  publishProducts(),
], {
  done: published, missing: [],
});

export const productWords = lesson("product-words", w("Change a name or description", "تغيير اسم أو وصف"), [
  goProducts(), openProduct,
  change("catalog.product.words", w("Change the words", "غيّر الكلام"),
    w("Tap Edit, under the name.", "دوس «تعديل» تحت الاسم."),
    w("Change it in both languages and tap Done. Then tap Next.", "غيّره بالعربي والإنجليزي ودوس «تم». وبعدين دوس «التالي»."),
    { line: w("Change it in both languages.", "غيّره بالعربي والإنجليزي.") }),
  saveProduct, publishProducts(),
]);

export const productPhoto = lesson("product-photo", w("Change a photo", "تغيير صورة"), [
  goProducts(), openProduct,
  change("photo.catalog", w("Choose the photo", "اختار الصورة"),
    w("Tap Choose photo, or Change photo.", "دوس «اختيار صورة» أو «تغيير الصورة»."),
    w("Upload or pick a photo. When it shows, tap Next.", "ارفع صورة أو اختارها. لما تظهر، دوس «التالي»."),
    {
      line: w("Upload a photo, or pick one you uploaded before.", "ارفع صورة، أو اختار واحدة رفعتها قبل كده."),
      careful: w("Wait for the upload to end before you save.", "استنى الرفع يخلص قبل ما تحفظ."),
    }),
  saveProduct, publishProducts(),
]);

export const hideProduct = lesson("hide-product", w("Hide an item", "إخفاء صنف"), [
  goProducts(), openProduct,
  {
    kind: "tap", anchor: "catalog.product.hidden", screen: "catalog",
    title: w("Hide it", "اخفيه"), short: w("Hide it", "اخفيه"),
    say: w("Turn on Hidden from customers.", "شغّل «مخفي عن العملاء»."),
    careful: w("If it is already on, tapping shows the item again.", "لو متشغّل أصلاً، الدوسة هتظهّر الصنف تاني."),
  },
  saveProduct, publishProducts(),
]);

export const soldOut = lesson("sold-out", w("Sold out today", "نفد اليوم"), [
  goProducts(),
  done("catalog.product.sold-out", "catalog", w("Turn on Sold out", "شغّل «نفد اليوم»"),
    w("Turn on Sold out today under the item.", "شغّل «نفد اليوم» تحت الصنف."), {
      busy: { say: w("Wait a moment.", "استنى لحظة."), note: w("Saving now", "بيتحفظ دلوقتي"), short: w("Saving…", "بيتحفظ…") },
      failed: w("Not saved. Read why, then try again.", "متحفظش. اقرا السبب وحاول تاني."),
      fine: w("It turns itself off at 4 in the morning.", "بيرجع لوحده الساعة ٤ الفجر."),
      line: w("On a published page, guests see it right away.", "لو صفحتك منشورة، العملاء بيشوفوه على طول."),
    }),
  step("see", "catalog.sold-out-today", w("Open the list", "افتح القايمة"), w("Tap Sold out today.", "دوس «نفد اليوم»."),
    { screen: "catalog", appears: "catalog.sold-out.sheet",
      fine: w("This line shows only while something is sold out.", "السطر ده بيظهر بس لما يكون فيه صنف خلص.") }),
  step("tap", "catalog.sold-out.again", w("Sell it again", "ارجعه للبيع"), w("Tap Sell again.", "دوس «إعادة البيع»."),
    { screen: "catalog", next: w("It is for sale again. Tap Next.", "رجع للبيع. دوس «التالي»."),
      line: w("With two or more sold out, the button at the bottom says Sell all 2 again, and sells them all at once.",
        "لو فيه صنفين أو أكتر خلصوا، الزرار اللي تحت بيرجعهم كلهم للبيع مرة واحدة.") }),
], {
  done: {
    ...published,
    saved: { title: w("Saved. Publish the page again so guests see it", "اتحفظ. انشر الصفحة تاني عشان العملاء يشوفوه"), plain: w("Saved. Publish the page again so guests see it", "اتحفظ. انشر الصفحة تاني عشان العملاء يشوفوه") },
  },
});

export const deleteProduct = lesson("delete-product", w("Delete an item", "حذف صنف"), [
  goProducts(), openProduct,
  {
    kind: "see", anchor: "catalog.product.delete", appears: "catalog.product.delete.confirm", screen: "catalog",
    title: w("Tap Delete", "دوس حذف"), short: w("Delete", "حذف"),
    say: w("Tap Delete. The app asks you first.", "دوس «حذف». التطبيق هيسألك الأول."),
  },
  done("catalog.product.delete.confirm", "catalog", w("Confirm", "أكّد"), w("Tap Delete to remove it.", "دوس «حذف» عشان يتمسح."), {
    risky: {
      title: w("Delete {item}? Tap Delete.", "تمسح {item}؟ دوس «حذف»."),
      lose: w("You can tap Undo for 10 seconds. If guests see it, they still do until you publish.", "تقدر تدوس «تراجع» خلال 10 ثواني. لو العملاء شايفينه، هيفضل عندهم لحد ما تنشر."),
      keep: w("Your other items stay. Tap Cancel to keep it.", "باقي الأصناف زي ما هي. دوس «إلغاء» لو عايز تسيبه."),
    },
    careful: w("After 10 seconds a deleted item cannot be brought back. To stop selling it for a while, hide it instead.", "بعد 10 ثواني الصنف الممسوح مش بيرجع. لو هتوقف بيعه فترة، اخفيه أحسن."),
    failed: w("Not deleted. Read why at the top, then try again.", "متمسحش. اقرا السبب فوق وحاول تاني."),
  }),
  publishProducts(),
]);

export const moveProduct = lesson("move-product", w("Move an item to another category", "نقل صنف لفئة تانية"), [
  goProducts(), openProduct,
  change("catalog.product.category", w("Choose the category", "اختار الفئة"),
    w("Tap Category, then the new one.", "دوس «الفئة»، وبعدين الفئة الجديدة."),
    w("Picked it? Tap Next.", "اخترتها؟ دوس «التالي»."),
    { line: w("The lit category is the one the item is in.", "الفئة المنورة هي اللي الصنف فيها.") }),
  saveProduct, publishProducts(),
]);

export const copyProduct = lesson("copy-product", w("Copy an item", "تكرار صنف"), [
  goProducts(), openProduct,
  done("catalog.product.duplicate", "catalog", w("Copy it", "كرّره"), w("Tap Duplicate.", "دوس «تكرار»."), {
    ...onlyYou,
    line: w("The copy is saved for you at once, with (copy) after its name.", "النسخة بتتحفظ ليك على طول، واسمها آخره (نسخة)."),
  }),
  publishProducts({
    fine: w("The copy’s name ends in (copy). Rename it first? Tap Not yet.", "اسم النسخة آخره (نسخة). عايز تغيّره الأول؟ دوس «لسه»."),
    careful: w("Rename the copy before you publish, or guests see (copy) in its name.", "غيّر اسم النسخة قبل النشر، وإلا العملاء هيشوفوا (نسخة) في اسمها."),
  }),
]);

export const orderProducts = lesson("order-products", w("Change the order of items", "ترتيب الأصناف"), [
  goProducts(), openProduct,
  step("see", "catalog.product.place", w("Open its place", "افتح ترتيبه"), w("Tap Place in the list.", "دوس «الترتيب في القائمة»."),
    { screen: "catalog", appears: "catalog.product.place.moves" }),
  done("catalog.product.place.moves", "catalog", w("Move it", "حرّكه"), w("Tap Up or Down.", "دوس «لأعلى» أو «لأسفل»."), {
    ...onlyYou,
    line: w("Each tap moves it one place and saves it for you.", "كل دوسة بتحركه مكان واحد وبتحفظه ليك."),
  }),
  publishProducts({ fine: w("To move it further, tap Not yet, then tap again.", "عايز تحركه كمان؟ دوس «لسه»، وبعدين دوس تاني.") }),
]);
