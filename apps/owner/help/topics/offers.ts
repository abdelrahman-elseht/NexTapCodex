// Offer lessons: make, change and end a bundle offer on Pages, and plan a discount for later in Planned changes.
import type { Step, Topic } from "../types";
import { changed, closeWindow, done, goPages, goPlanned, ONLY_YOU, publishing, publishPage, published, saveWindow, w } from "./steps";

/** The offers window is opened from the offers part of the page preview. */
const offersPart = { anchor: "page.catalog-offers" as const, say: w("Tap the offers part of your page.", "دوس على جزء العروض في صفحتك.") };
const starts = w("Guests see it after you publish. It ends by itself 7 days from now.", "العملاء هيشوفوه بعد ما تنشر. وبيخلص لوحده بعد ٧ أيام من دلوقتي.");

const saveOffer = (line: Step["say"]): Step => ({ ...saveWindow, fine: line, line,
  failed: w("Not saved. Read why, fix it, then tap Done.", "متحفظش. اقرا السبب، صلّحه، ودوس «تم».") });

// The offers window stays open over the Publish button, so it is closed first.
const publishOffer = publishPage({
  via: { anchor: "editor.close", over: true, say: closeWindow.say },
  line: w("Now guests see the offer.", "دلوقتي العملاء بيشوفوا العرض."),
});

export const makeOffer: Topic = {
  id: "make-offer", title: w("Make an offer", "عمل عرض"), done: published,
  missing: {
    when: "offers.no-products", offer: "add-product",
    title: w("You have no products yet", "لسه ما عندكش منتجات"),
    body: w("An offer is made of your products. Add one, closing this window first.", "العرض بيتعمل من منتجاتك. ضيف منتج، واقفل الشباك ده الأول."),
    action: w("Add a product first", "ضيف منتج الأول"),
  },
  steps: [
    goPages(),
    {
      kind: "see", anchor: "offers.add", appears: "field.bundle-title", screen: "pages", via: offersPart,
      title: w("Add an offer", "ضيف عرض"), short: w("Add offer", "إضافة عرض"),
      say: w("Tap Add offer.", "دوس «إضافة عرض»."),
    },
    {
      kind: "fill", anchor: "field.bundle-title", screen: "pages", shot: { ring: "field.bundle-title" },
      title: w("Name the offer", "سمّي العرض"), short: w("Title", "العنوان"),
      say: w("Type a title for the offer, then tap Done.", "اكتب عنوان للعرض، وبعدين دوس «تم» في الكيبورد."),
    },
    {
      kind: "tap", anchor: "offers.products", screen: "pages",
      title: w("Pick the products", "اختار المنتجات"), short: w("Products", "المنتجات"),
      say: w("Tap each product in the offer.", "دوس على كل منتج في العرض."),
      next: w("Picked them all? Tap Next.", "اخترتهم كلهم؟ دوس «التالي»."),
      line: w("Guests buy these together for one price.", "العملاء بيشتروا دول مع بعض بسعر واحد."),
    },
    {
      kind: "fill", anchor: "field.bundle-price", screen: "pages",
      title: w("Type the offer price", "اكتب سعر العرض"), short: w("Price", "السعر"),
      say: w("Type one price for them all, then tap Done.", "اكتب سعر واحد ليهم كلهم، وبعدين دوس «تم» في الكيبورد."),
    },
    saveOffer(starts),
    publishOffer,
  ],
};

const noOffer = (action: Topic["title"]): NonNullable<Topic["missing"]> => ({
  when: "offers.none", offer: "make-offer",
  title: w("You have no offer yet", "لسه ما عندكش عرض"),
  body: w("There is nothing here to change or end.", "مفيش هنا عرض تعدّله أو تنهيه."),
  action,
});

export const changeOffer: Topic = {
  id: "change-offer", title: w("Change an offer", "تعديل عرض"), done: changed,
  missing: noOffer(w("Make an offer first", "اعمل عرض الأول")),
  steps: [
    goPages(),
    {
      kind: "see", anchor: "offers.list", appears: "field.bundle-title", screen: "pages", via: offersPart,
      title: w("Open the offer", "افتح العرض"), short: w("Edit", "تعديل"),
      say: w("Tap Edit on the offer.", "دوس «تعديل» على العرض."),
      careful: w("An offer on a single item has no Edit here: change it on the item.", "العرض اللي على صنف واحد مالوش «تعديل» هنا: غيّره من الصنف."),
    },
    {
      kind: "tap", anchor: "offers.form", screen: "pages",
      title: w("Change it", "غيّر"), short: w("Change it", "غيّر"),
      say: w("Tap what you want to change.", "دوس على اللي عايز تغيّره."),
      next: w("Changed it all? Tap Next.", "خلصت التغيير؟ دوس «التالي»."),
      line: w("The title, the products or the offer price.", "العنوان أو المنتجات أو سعر العرض."),
    },
    saveOffer(w("Guests see the change after you publish. Its end date stays.", "العملاء هيشوفوا التعديل بعد ما تنشر. ميعاد نهايته زي ما هو.")),
    publishOffer,
  ],
};

export const endOffer: Topic = {
  id: "end-offer", title: w("End an offer", "إنهاء عرض"),
  missing: noOffer(w("Make an offer instead", "اعمل عرض بداله")),
  done: {
    published: { title: w("The offer has ended", "العرض انتهى"), plain: w("The offer has ended", "العرض انتهى") },
    sent: { title: w("The offer has ended", "العرض انتهى"), plain: w("The offer has ended", "العرض انتهى") },
    saved: { title: w("The offer has ended", "العرض انتهى"), plain: w("The offer has ended", "العرض انتهى") },
  },
  steps: [
    goPages(),
    {
      kind: "see", anchor: "offers.list", appears: "offers.end.confirm", screen: "pages", via: offersPart,
      title: w("Tap End offer", "دوس إنهاء العرض"), short: w("End offer", "إنهاء العرض"),
      say: w("Tap End offer. The app asks you first.", "دوس «إنهاء العرض». التطبيق هيسألك الأول."),
    },
    done("offers.end.confirm", "pages", w("Confirm", "أكّد"), w("Tap End offer to end it.", "دوس «إنهاء العرض» عشان ينتهي."), {
      risky: {
        title: w("End this offer? Tap End offer.", "تنهي العرض ده؟ دوس «إنهاء العرض»."),
        lose: w("It ends at once. You can't turn it back on.", "بينتهي على طول، ومش هتقدر ترجّعه."),
        keep: w("Your products stay. Tap Keep to keep the offer.", "منتجاتك زي ما هي. دوس «إبقاء» لو عايز العرض."),
      },
      busy: { say: w("Wait a moment.", "استنى لحظة."), note: w("Ending the offer", "بننهي العرض"), short: w("Ending…", "بينتهي…") },
      failed: w("Not ended. Read why, then try again.", "متنهاش. اقرا السبب وحاول تاني."),
      careful: w("An ended offer cannot be turned back on. Make a new one instead.", "العرض اللي انتهى مش بيرجع. اعمل واحد جديد."),
    }),
  ],
};

export const planOffer: Topic = {
  id: "plan-offer", title: w("Plan an offer for later", "جهّز عرض لبعدين"),
  done: {
    ...published,
    published: { title: w("Planned. It starts by itself", "اتجدول. هيبدأ لوحده"), plain: w("Planned. It starts by itself", "اتجدول. هيبدأ لوحده") },
    sent: { title: w("Planned. It starts by itself", "اتجدول. هيبدأ لوحده"), plain: w("Planned. It starts by itself", "اتجدول. هيبدأ لوحده") },
  },
  steps: [
    goPlanned(),
    {
      kind: "see", anchor: "schedules.new", appears: "schedules.kind", screen: "schedules",
      title: w("Start a new one", "ابدأ جدول جديد"), short: w("New schedule", "جدول جديد"),
      say: w("Tap New schedule.", "دوس «جدول جديد»."),
    },
    {
      kind: "see", anchor: "schedules.kind", appears: "schedules.offer", screen: "schedules",
      title: w("Choose Offer", "اختار عرض"), short: w("Type: Offer", "النوع: عرض"),
      say: w("Tap the type, then choose Offer.", "دوس على النوع، واختار «عرض»."),
    },
    {
      kind: "tap", anchor: "schedules.offer", screen: "schedules",
      title: w("Products and discount", "المنتجات والخصم"), short: w("Discount", "الخصم"),
      say: w("Tick the products for the offer.", "علّم على منتجات العرض."),
      next: w("Type the discount value too. Then tap Next.", "اكتب قيمة الخصم كمان. وبعدين دوس «التالي»."),
      line: w("The discount comes off each ticked product.", "الخصم بيتشال من كل منتج متعلّم عليه."),
    },
    {
      kind: "tap", anchor: "schedules.times", screen: "schedules",
      title: w("Set the times", "حدد المواعيد"), short: w("Times", "المواعيد"),
      say: w("Tap Starts and choose the date.", "دوس «يبدأ» واختار التاريخ."),
      next: w("Set Ends too. Then tap Next.", "حدد «ينتهي» كمان. وبعدين دوس «التالي»."),
      line: w("Choose when it ends too.", "واختار كمان هينتهي إمتى."),
    },
    done("schedules.editor", "schedules", w("Save the draft", "احفظ المسودة"), w("Tap Save draft, at the bottom.", "دوس «حفظ المسودة» تحت."), {
      shot: { ring: "schedules.save" },
      note: ONLY_YOU,
      fine: w("Greyed out? Something above is missing.", "لو الزرار باهت، يبقى فيه حاجة ناقصة فوق."),
    }),
    done("schedules.publish", "schedules", w("Publish the schedule", "انشر الجدول"), w("Publish now? Tap Publish schedule.", "تنشر دلوقتي؟ دوس «نشر الجدول»."), {
      note: w("Only you see it so far", "لسه انت بس اللي شايفه"),
      fine: w("It starts at its time. Guests see it on a published page.", "بيبدأ في ميعاده. العملاء بيشوفوه لو صفحتك منشورة."),
      line: w("It starts and ends by itself at the times you set.", "بيبدأ ويخلص لوحده في المواعيد اللي حددتها."),
      ...publishing,
      later: w("To publish it later, tap Edit on it, then Publish schedule.", "عشان تنشره بعدين، دوس «تحرير» عليه، وبعدين «نشر الجدول»."),
    }),
  ],
};
