// Products lessons for one item: add, change, hide, sold out, delete, move, copy and order.
import type { Topic } from "../types";
import { change, changed, done, goProducts, noProducts, openProduct, publishProducts, published, saveProduct, unseen, words } from "./menu-steps";

const lesson = (id: string, title: Topic["title"], steps: Topic["steps"], more: Partial<Topic> = {}): Topic =>
  ({ id, title, steps, done: changed, missing: noProducts, ...more });

export const addProduct = lesson("add-product", words("Add a product", "إضافة منتج"), [
  goProducts("catalog.add-product"),
  {
    kind: "fill", anchor: "catalog.add-product.code", screen: "catalog",
    title: words("Type a short code", "اكتب رمز قصير"), short: words("Product code", "رمز المنتج"),
    say: words("Type a short code, like T1, then tap Done.", "اكتب رمز قصير، زي T1، وبعدين دوس «تم» في الكيبورد."),
    line: words("It is your own code for the item. Each item needs a different one.", "ده رمزك انت للصنف. كل صنف ليه رمز مختلف."),
  },
  change("catalog.add-product.price", words("Type the price", "اكتب السعر"),
    words("Tap the price box.", "دوس على خانة السعر."),
    words("Type the price, or leave it empty. Then tap Next.", "اكتب السعر أو سيبه فاضي. وبعدين دوس «التالي»."),
    {
      line: words("Type the price, or leave it empty.", "اكتب السعر أو سيبه فاضي."),
      careful: words("If you leave the price empty, guests see no price.", "لو سبت السعر فاضي، مفيش سعر هيظهر."),
    }),
  {
    kind: "fill", anchor: "catalog.add-product.en", screen: "catalog",
    title: words("Type the English name", "اكتب الاسم بالإنجليزي"), short: words("English name", "الاسم بالإنجليزي"),
    say: words("Type the name in English, then tap Done.", "اكتب الاسم بالإنجليزي، وبعدين دوس «تم» في الكيبورد."),
  },
  {
    kind: "fill", anchor: "catalog.add-product.ar", screen: "catalog",
    title: words("Type the Arabic name", "اكتب الاسم بالعربي"), short: words("Arabic name", "الاسم بالعربي"),
    say: words("Type the name in Arabic, then tap Done.", "اكتب الاسم بالعربي، وبعدين دوس «تم» في الكيبورد."),
  },
  done("catalog.add-product.save", "catalog", words("Add it", "ضيفه"), words("Tap Add product.", "دوس «إضافة منتج»."), {
    note: words("Only you will see it", "انت بس اللي هتشوفه"),
    fine: words("It goes into the category shown. Change it above if you need.", "هيتحط في الفئة اللي ظاهرة. غيّرها من فوق لو حبيت."),
    line: words("It is saved for you only. Guests do not see it yet.", "بيتحفظ ليك انت بس. العملاء لسه مش شايفينه."),
    failed: words("Not added. Read why above, fix it, then tap Add product.", "متضافش. اقرا السبب فوق، صلّحه، ودوس «إضافة منتج»."),
  }),
  publishProducts(),
], {
  done: published,
  missing: {
    when: "catalog.add-product.no-category", offer: "add-category",
    title: words("You have no category yet", "لسه ما عندكش فئة"),
    body: words("Guests see only items inside a category. Add one first.", "العملاء بيشوفوا بس الأصناف اللي جوه فئة. ضيف فئة الأول."),
    action: words("Add a category first", "ضيف فئة الأول"),
  },
});

export const productWords = lesson("product-words", words("Change a name or description", "تغيير اسم أو وصف"), [
  goProducts(), openProduct,
  change("catalog.product.words", words("Change the words", "غيّر الكلام"),
    words("Tap the name or description to change it.", "دوس على الاسم أو الوصف عشان تغيّره."),
    words("Change it in both languages. Then tap Next.", "غيّره بالعربي والإنجليزي. وبعدين دوس «التالي»."),
    { line: words("Change it in both languages.", "غيّره بالعربي والإنجليزي.") }),
  saveProduct, publishProducts(),
]);

export const productPhoto = lesson("product-photo", words("Change a photo", "تغيير صورة"), [
  goProducts(), openProduct,
  change("photo.catalog", words("Choose the photo", "اختار الصورة"),
    words("Tap Choose photo, or Change photo.", "دوس «اختيار صورة» أو «تغيير الصورة»."),
    words("Upload or pick a photo. When it shows, tap Next.", "ارفع صورة أو اختارها. لما تظهر، دوس «التالي»."),
    {
      line: words("Upload a photo, or pick one you uploaded before.", "ارفع صورة، أو اختار واحدة رفعتها قبل كده."),
      careful: words("Wait for the upload to end before you save.", "استنى الرفع يخلص قبل ما تحفظ."),
    }),
  saveProduct, publishProducts(),
]);

export const hideProduct = lesson("hide-product", words("Hide an item", "إخفاء صنف"), [
  goProducts(), openProduct,
  {
    kind: "tap", anchor: "catalog.product.hidden", screen: "catalog",
    title: words("Hide it", "اخفيه"), short: words("Hide it", "اخفيه"),
    say: words("Tap Hidden from customers.", "دوس «مخفي عن العملاء»."),
    careful: words("If it is already ticked, tapping shows the item again.", "لو متعلّم عليه أصلاً، الدوسة هتظهّر الصنف تاني."),
  },
  saveProduct, publishProducts(),
]);

export const soldOut = lesson("sold-out", words("An item runs out", "صنف خلص"), [
  goProducts(), openProduct,
  done("catalog.product.sold-out", "catalog", words("Sold out today", "نفد اليوم"),
    words("Tap Sold out today. Guests see it at once.", "دوس «نفد اليوم». العملاء هيشوفوه على طول."), {
      fine: words("It turns itself off at 4 in the morning.", "بيرجع لوحده الساعة ٤ الفجر."),
      line: words("Guests see it right away. You can also do this from the item on your page.", "العملاء بيشوفوه على طول. وممكن تعملها كمان من الصنف في صفحتك."),
    }),
], {
  done: {
    ...published,
    saved: { title: words("Saved. Publish the page again so guests see it", "اتحفظ. انشر الصفحة تاني عشان العملاء يشوفوه"), plain: words("Saved. Publish the page again so guests see it", "اتحفظ. انشر الصفحة تاني عشان العملاء يشوفوه") },
  },
});

export const deleteProduct = lesson("delete-product", words("Delete an item", "حذف صنف"), [
  goProducts(), openProduct,
  {
    kind: "see", anchor: "catalog.product.delete", appears: "catalog.product.delete.confirm", screen: "catalog",
    title: words("Tap Delete", "دوس حذف"), short: words("Delete", "حذف"),
    say: words("Tap Delete. The app asks you first.", "دوس «حذف». التطبيق هيسألك الأول."),
  },
  done("catalog.product.delete.confirm", "catalog", words("Confirm", "أكّد"), words("Tap Delete to remove it.", "دوس «حذف» عشان يتمسح."), {
    risky: {
      title: words("Delete {item}? Tap Delete.", "تمسح {item}؟ دوس «حذف»."),
      lose: words("It is gone for good. If guests see it, they still do until you publish.", "هيتمسح على طول ومش هيرجع. لو العملاء شايفينه، هيفضل عندهم لحد ما تنشر."),
      keep: words("Your other items stay. Tap Cancel to keep it.", "باقي الأصناف زي ما هي. دوس «إلغاء» لو عايز تسيبه."),
    },
    careful: words("A deleted item cannot be brought back. To stop selling it for a while, hide it instead.", "الصنف الممسوح مش بيرجع. لو هتوقف بيعه فترة، اخفيه أحسن."),
    failed: words("Not deleted. Read why at the top, then try again.", "متمسحش. اقرا السبب فوق وحاول تاني."),
  }),
  publishProducts(),
]);

export const moveProduct = lesson("move-product", words("Move an item to another category", "نقل صنف لفئة تانية"), [
  goProducts(), openProduct,
  change("catalog.product.category", words("Choose the category", "اختار الفئة"),
    words("Tap the Category box.", "دوس على خانة «الفئة»."),
    words("Picked it? Tap Next.", "اخترتها؟ دوس «التالي»."),
    { line: words("Pick the category in the list.", "اختار الفئة من القايمة.") }),
  saveProduct, publishProducts(),
]);

export const copyProduct = lesson("copy-product", words("Copy an item", "تكرار صنف"), [
  goProducts(), openProduct,
  done("catalog.product.duplicate", "catalog", words("Copy it", "كرّره"), words("Tap Duplicate.", "دوس «تكرار»."), {
    note: words("Only you will see it", "انت بس اللي هتشوفه"),
    line: words("The copy is saved for you at once, with (copy) after its name.", "النسخة بتتحفظ ليك على طول، واسمها آخره (نسخة)."),
  }),
  publishProducts({
    fine: words("The copy’s name ends in (copy). Rename it first? Tap Not yet.", "اسم النسخة آخره (نسخة). عايز تغيّره الأول؟ دوس «لسه»."),
    careful: words("Rename the copy before you publish, or guests see (copy) in its name.", "غيّر اسم النسخة قبل النشر، وإلا العملاء هيشوفوا (نسخة) في اسمها."),
  }),
]);

export const orderProducts = lesson("order-products", words("Change the order of items", "ترتيب الأصناف"), [
  goProducts(), openProduct,
  done("catalog.product.actions", "catalog", words("Move it", "حرّكه"), words("Tap Up or Down.", "دوس «لأعلى» أو «لأسفل»."), {
    note: words("Only you will see it", "انت بس اللي هتشوفه"),
    busy: { say: words("Wait a moment.", "استنى لحظة."), note: unseen, short: words("Saving…", "بيتحفظ…") },
    line: words("Each tap moves it one place and saves it for you.", "كل دوسة بتحركه مكان واحد وبتحفظه ليك."),
  }),
  publishProducts({ fine: words("To move it further, tap Not yet, then tap again.", "عايز تحركه كمان؟ دوس «لسه»، وبعدين دوس تاني.") }),
]);
