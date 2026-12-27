// Offer lessons: make, change and end a bundle offer on Pages, and plan a discount for later in Planned changes.
import type { Lack, Step, Topic } from "../types";
import { changed, closeWindow, done, goPages, goPlanned, publishPage, publishSchedule, published, saveSchedule, saveWindow, scheduled, w } from "./steps";

/** The offers window is opened from its row under Everything else on Pages. */
const offersPart = { anchor: "part.catalog-offers" as const, say: w("Tap Top picks and offers.", "اضغط «الأكثر طلبًا والعروض».") };
const starts = w("Customers see it after you publish. It ends by itself 7 days from now.", "يراه العملاء بعد النشر، وينتهي وحده بعد 7 أيام.");

const saveOffer = (line: Step["say"]): Step => ({ ...saveWindow, say: w("Tap Save offer.", "اضغط «احفظ العرض»."), fine: line, line,
  failed: w("Not saved. Read why, fix it, then tap Save offer.", "لم يُحفظ. اقرأ السبب وأصلحه، ثم اضغط «احفظ العرض».") });

// The offers window stays open over the Publish button, so it is closed first.
const publishOffer = publishPage({
  via: { anchor: "editor.close", over: true, say: closeWindow.say },
  line: w("Now customers see the offer.", "الآن يرى العملاء العرض."),
});

export const makeOffer: Topic = {
  id: "make-offer", title: w("Make an offer", "عمل عرض"), done: published,
  missing: {
    when: "offers.no-products", offer: "add-product",
    title: w("You have no products yet", "لا توجد منتجات بعد"),
    body: w("An offer is made of your products. Close this window, then add one.", "العرض يُصنع من منتجاتك. أغلق هذه النافذة ثم أضف منتجًا."),
    action: w("Add a product first", "أضف منتجًا أولًا"),
  },
  steps: [
    goPages(),
    {
      kind: "see", anchor: "offers.add", appears: "offers.products", screen: "pages", via: offersPart,
      title: w("Add an offer", "أضف عرضًا"), short: w("Add offer", "إضافة عرض"),
      say: w("Tap Add offer.", "اضغط «إضافة عرض»."),
    },
    {
      kind: "tap", anchor: "offers.products", screen: "pages",
      title: w("Pick the items", "اختر الأصناف"), short: w("Items", "الأصناف"),
      say: w("Tap each item in the offer.", "اضغط على كل صنف في العرض."),
      next: w("Picked them all? Tap Next.", "اخترتها كلها؟ اضغط «التالي»."),
      line: w("Customers buy these together for one price.", "يشتري العملاء هذه الأصناف معًا بسعر واحد."),
    },
    {
      kind: "see", anchor: "offers.use", appears: "field.bundle-price", screen: "pages",
      title: w("Take these items", "استخدم هذه الأصناف"), short: w("Use them", "استخدمها"),
      say: w("Tap the button under the list.", "اضغط الزر الذي تحت القائمة."),
      line: w("The offer card opens, with its name and photo filled in.", "تفتح بطاقة العرض واسمها وصورتها جاهزان."),
    },
    {
      kind: "fill", anchor: "field.bundle-price", screen: "pages", shot: { value: "9" },
      title: w("Type the offer price", "اكتب سعر العرض"), short: w("Price", "السعر"),
      say: w("Type one price for them all, then tap Done.", "اكتب سعرًا واحدًا لها كلها، ثم اضغط «تم» في لوحة المفاتيح."),
      fine: w("Only one item? Type less than its price now.", "صنف واحد فقط؟ اكتب أقل من سعره الحالي."),
      line: w("With only one item, type less than its price now.", "إذا كان صنفًا واحدًا، فاكتب أقل من سعره الحالي."),
    },
    saveOffer(starts),
    publishOffer,
  ],
};

const noOffer = (action: Topic["title"]): Lack => ({
  when: "offers.none", offer: "make-offer",
  title: w("You have no offer yet", "لا توجد عروض بعد"),
  body: w("There is nothing here to change or end.", "لا يوجد عرض لتعديله أو إنهائه."),
  action,
});

export const changeOffer: Topic = {
  id: "change-offer", title: w("Change an offer", "تعديل عرض"), done: changed,
  // Only a bundle has Edit in this list; an offer on one item is changed on the item.
  missing: [noOffer(w("Make an offer first", "اعمل عرضًا أولًا")), {
    when: "offers.none-editable", offer: "product-offer",
    title: w("Change it on the item", "غيّره من الصنف"),
    body: w("An offer on one item has no Edit here. Change it on Products.", "العرض على صنف واحد لا يُعدّل من هنا. عدّله من «المنتجات»."),
    action: w("Show me how", "أرني الطريقة"),
  }],
  steps: [
    goPages(),
    {
      kind: "see", anchor: "offers.list", appears: "offers.form", screen: "pages", via: offersPart,
      title: w("Open the offer", "افتح العرض"), short: w("Edit", "تعديل"),
      say: w("Tap Edit on the offer.", "اضغط «تعديل» على العرض."),
      careful: w("An offer on a single item has no Edit here: change it on the item.", "العرض على صنف واحد ليس له «تعديل» هنا. عدّله من الصنف."),
    },
    {
      kind: "tap", anchor: "offers.form", screen: "pages",
      title: w("Change it", "غيّر العرض"), short: w("Change it", "غيّر"),
      say: w("Tap what you want to change.", "اضغط على ما تريد تغييره."),
      next: w("Changed it all? Tap Next.", "انتهيت من التغيير؟ اضغط «التالي»."),
      line: w("The price, the sticker, or Edit for the name and items.", "السعر أو الملصق، أو «تعديل» للاسم والأصناف."),
    },
    saveOffer(w("Customers see the change after you publish. Its end date stays.", "يرى العملاء التعديل بعد النشر، وموعد نهايته كما هو.")),
    publishOffer,
  ],
};

export const endOffer: Topic = {
  id: "end-offer", title: w("End an offer", "إنهاء عرض"),
  missing: noOffer(w("Make an offer instead", "اعمل عرضًا بدلًا منه")),
  done: {
    published: { title: w("The offer has ended", "انتهى العرض"), plain: w("The offer has ended", "انتهى العرض") },
    sent: { title: w("The offer has ended", "انتهى العرض"), plain: w("The offer has ended", "انتهى العرض") },
    saved: { title: w("The offer has ended", "انتهى العرض"), plain: w("The offer has ended", "انتهى العرض") },
  },
  steps: [
    goPages(),
    {
      kind: "see", anchor: "offers.list", appears: "offers.end.confirm", screen: "pages", via: offersPart,
      title: w("Tap End offer", "اضغط «إنهاء العرض»"), short: w("End offer", "إنهاء العرض"),
      say: w("Tap End offer. The app asks you first.", "اضغط «إنهاء العرض». سيسألك التطبيق أولًا."),
    },
    done("offers.end.confirm", "pages", w("Confirm", "أكّد"), w("Tap End offer to end it.", "اضغط «إنهاء العرض» لإنهائه."), {
      risky: {
        title: w("End this offer? Tap End offer.", "إنهاء هذا العرض؟ اضغط «إنهاء العرض»."),
        lose: w("It ends at once. You can't turn it back on.", "ينتهي فورًا ولا يمكنك إعادته."),
        keep: w("Your products stay. Tap Keep to keep the offer.", "تبقى منتجاتك. اضغط «إبقاء» للاحتفاظ بالعرض."),
      },
      busy: { say: w("Wait a moment.", "انتظر لحظة."), note: w("Ending the offer", "جارٍ إنهاء العرض"), short: w("Ending…", "جارٍ الإنهاء…") },
      failed: w("Not ended. Read why, then try again.", "لم ينته. اقرأ السبب ثم حاول مرة أخرى."),
      careful: w("An ended offer cannot be turned back on. Make a new one instead.", "العرض المنتهي لا يعود. اعمل عرضًا جديدًا."),
    }),
  ],
};

export const planOffer: Topic = {
  id: "plan-offer", title: w("Plan an offer for later", "جهّز عرضًا لوقت لاحق"),
  done: scheduled,
  steps: [
    goPlanned(),
    {
      kind: "see", anchor: "schedules.new", appears: "schedules.kind", screen: "schedules",
      title: w("Start a new one", "ابدأ جدولًا جديدًا"), short: w("New schedule", "جدول جديد"),
      say: w("Tap New schedule.", "اضغط «جدول جديد»."),
    },
    {
      kind: "see", anchor: "schedules.kind", appears: "schedules.offer", screen: "schedules",
      title: w("Choose Offer", "اختر «عرض»"), short: w("Type: Offer", "النوع: عرض"),
      say: w("Tap Schedule type, then choose Offer.", "اضغط «نوع الجدول»، ثم اختر «عرض»."),
    },
    {
      kind: "tap", anchor: "schedules.offer", screen: "schedules",
      title: w("Products and discount", "المنتجات والخصم"), short: w("Discount", "الخصم"),
      say: w("Tick the products for the offer.", "علّم على منتجات العرض."),
      next: w("Type the discount value too. Then tap Next.", "اكتب قيمة الخصم أيضًا، ثم اضغط «التالي»."),
      line: w("The discount comes off each ticked product.", "يُخصم من كل منتج معلَّم عليه."),
    },
    {
      kind: "tap", anchor: "schedules.times", screen: "schedules",
      title: w("Set the times", "حدد المواعيد"), short: w("Times", "المواعيد"),
      say: w("Tap Starts and choose the date.", "اضغط «يبدأ» واختر التاريخ."),
      until: "schedules.starts-set",
      next: w("Set Ends too. Then tap Next.", "حدد «ينتهي» أيضًا، ثم اضغط «التالي»."),
      line: w("Choose when it ends too.", "واختر أيضًا متى ينتهي."),
    },
    saveSchedule,
    publishSchedule({
      fine: w("It starts at its time. Customers see it on a published page.", "يبدأ في موعده، ويراه العملاء إذا كانت صفحتك منشورة."),
      line: w("It starts and ends by itself at the times you set.", "يبدأ وينتهي وحده في المواعيد التي حددتها."),
    }),
  ],
};
