// Offer lessons: make, change and end a bundle offer on Pages, and plan a discount for later in Planned changes.
import type { Step, Topic } from "../types";
import { changed, done, goPages, goPlanned, published, unseen, words } from "./menu-steps";

/** The offers window is opened from the offers part of the page preview. */
const window = { anchor: "page.catalog-offers" as const, say: words("Tap the offers part of your page.", "دوس على جزء العروض في صفحتك.") };
const starts = words("Guests see it after you publish. It ends by itself 7 days from now.", "العملاء هيشوفوه بعد ما تنشر. وبيخلص لوحده بعد ٧ أيام من دلوقتي.");

const saveOffer = (say: Step["say"], line: Step["say"]): Step => done("editor.done", "pages", words("Save it", "احفظ"), say, {
  note: words("Only you will see it", "انت بس اللي هتشوفه"), fine: line, line,
  failed: words("Not saved. Read why, fix it, then tap Done.", "متحفظش. اقرا السبب، صلّحه، ودوس «تم»."),
});

const publishPage: Step = done("pages.publish", "pages", words("Publish", "انشر"), words("Publish now? Tap Publish.", "تنشر دلوقتي؟ دوس «نشر»."), {
  // The offers window stays open over the button, so it is closed first.
  via: { anchor: "editor.close", over: true, say: words("Tap the X to close this window.", "دوس على علامة X عشان تقفل الشباك.") },
  note: words("Only you see it so far", "لسه انت بس اللي شايفه"),
  fine: words("This publishes your whole page, with your other changes.", "ده بينشر صفحتك كلها، بكل تعديلاتك."),
  line: words("Now guests see the offer.", "دلوقتي العملاء بيشوفوا العرض."),
  busy: { say: words("Wait a moment.", "استنى لحظة."), note: unseen, short: words("Publishing…", "بيتنشر…") },
  failed: words("Not published. Read why, then try again.", "متنشرش. اقرا السبب وحاول تاني."),
  later: words("When you’re ready, tap Publish on Pages.", "لما تخلص، دوس «نشر» في «الصفحات»."),
});

export const makeOffer: Topic = {
  id: "make-offer", title: words("Make an offer", "عمل عرض"), done: published,
  missing: {
    when: "offers.no-products", offer: "add-product",
    title: words("You have no products yet", "لسه ما عندكش منتجات"),
    body: words("An offer is made of your products. Add one, closing this window first.", "العرض بيتعمل من منتجاتك. ضيف منتج، واقفل الشباك ده الأول."),
    action: words("Add a product first", "ضيف منتج الأول"),
  },
  steps: [
    goPages(),
    {
      kind: "see", anchor: "offers.add", appears: "field.bundle-title", screen: "pages", via: window,
      title: words("Add an offer", "ضيف عرض"), short: words("Add offer", "إضافة عرض"),
      say: words("Tap Add offer.", "دوس «إضافة عرض»."),
    },
    {
      kind: "fill", anchor: "field.bundle-title", screen: "pages", shot: { ring: "field.bundle-title" },
      title: words("Name the offer", "سمّي العرض"), short: words("Title", "العنوان"),
      say: words("Type a title for the offer, then tap Done.", "اكتب عنوان للعرض، وبعدين دوس «تم» في الكيبورد."),
    },
    {
      kind: "tap", anchor: "offers.products", screen: "pages",
      title: words("Pick the products", "اختار المنتجات"), short: words("Products", "المنتجات"),
      say: words("Tap each product in the offer.", "دوس على كل منتج في العرض."),
      next: words("Picked them all? Tap Next.", "اخترتهم كلهم؟ دوس «التالي»."),
      line: words("Guests buy these together for one price.", "العملاء بيشتروا دول مع بعض بسعر واحد."),
    },
    {
      kind: "fill", anchor: "field.bundle-price", screen: "pages",
      title: words("Type the offer price", "اكتب سعر العرض"), short: words("Price", "السعر"),
      say: words("Type one price for them all, then tap Done.", "اكتب سعر واحد ليهم كلهم، وبعدين دوس «تم» في الكيبورد."),
    },
    saveOffer(words("Tap Done.", "دوس «تم»."), starts),
    publishPage,
  ],
};

const noOffer = (action: Topic["title"]): NonNullable<Topic["missing"]> => ({
  when: "offers.none", offer: "make-offer",
  title: words("You have no offer yet", "لسه ما عندكش عرض"),
  body: words("There is nothing here to change or end.", "مفيش هنا عرض تعدّله أو تنهيه."),
  action,
});

export const changeOffer: Topic = {
  id: "change-offer", title: words("Change an offer", "تعديل عرض"), done: changed,
  missing: noOffer(words("Make an offer first", "اعمل عرض الأول")),
  steps: [
    goPages(),
    {
      kind: "see", anchor: "offers.list", appears: "field.bundle-title", screen: "pages", via: window,
      title: words("Open the offer", "افتح العرض"), short: words("Edit", "تعديل"),
      say: words("Tap Edit on the offer.", "دوس «تعديل» على العرض."),
      careful: words("An offer on a single item has no Edit here: change it on the item.", "العرض اللي على صنف واحد مالوش «تعديل» هنا: غيّره من الصنف."),
    },
    {
      kind: "tap", anchor: "offers.form", screen: "pages",
      title: words("Change it", "غيّر"), short: words("Change it", "غيّر"),
      say: words("Tap what you want to change.", "دوس على اللي عايز تغيّره."),
      next: words("Changed it all? Tap Next.", "خلصت التغيير؟ دوس «التالي»."),
      line: words("The title, the products or the offer price.", "العنوان أو المنتجات أو سعر العرض."),
    },
    saveOffer(words("Tap Done.", "دوس «تم»."), words("Guests see the change after you publish. Its end date stays.", "العملاء هيشوفوا التعديل بعد ما تنشر. ميعاد نهايته زي ما هو.")),
    publishPage,
  ],
};

export const endOffer: Topic = {
  id: "end-offer", title: words("End an offer", "إنهاء عرض"),
  missing: noOffer(words("Make an offer instead", "اعمل عرض بداله")),
  done: {
    published: { title: words("The offer has ended", "العرض انتهى"), plain: words("The offer has ended", "العرض انتهى") },
    sent: { title: words("The offer has ended", "العرض انتهى"), plain: words("The offer has ended", "العرض انتهى") },
    saved: { title: words("The offer has ended", "العرض انتهى"), plain: words("The offer has ended", "العرض انتهى") },
  },
  steps: [
    goPages(),
    {
      kind: "see", anchor: "offers.list", appears: "offers.end.confirm", screen: "pages", via: window,
      title: words("Tap End offer", "دوس إنهاء العرض"), short: words("End offer", "إنهاء العرض"),
      say: words("Tap End offer. The app asks you first.", "دوس «إنهاء العرض». التطبيق هيسألك الأول."),
    },
    done("offers.end.confirm", "pages", words("Confirm", "أكّد"), words("Tap End offer to end it.", "دوس «إنهاء العرض» عشان ينتهي."), {
      risky: {
        title: words("End this offer? Tap End offer.", "تنهي العرض ده؟ دوس «إنهاء العرض»."),
        lose: words("It ends at once. You can't turn it back on.", "بينتهي على طول، ومش هتقدر ترجّعه."),
        keep: words("Your products stay. Tap Keep to keep the offer.", "منتجاتك زي ما هي. دوس «إبقاء» لو عايز العرض."),
      },
      busy: { say: words("Wait a moment.", "استنى لحظة."), note: words("Ending the offer", "بننهي العرض"), short: words("Ending…", "بينتهي…") },
      failed: words("Not ended. Read why, then try again.", "متنهاش. اقرا السبب وحاول تاني."),
      careful: words("An ended offer cannot be turned back on. Make a new one instead.", "العرض اللي انتهى مش بيرجع. اعمل واحد جديد."),
    }),
  ],
};

export const planOffer: Topic = {
  id: "plan-offer", title: words("Plan an offer for later", "جهّز عرض لبعدين"),
  done: {
    ...published,
    published: { title: words("Planned. It starts by itself", "اتجدول. هيبدأ لوحده"), plain: words("Planned. It starts by itself", "اتجدول. هيبدأ لوحده") },
    sent: { title: words("Planned. It starts by itself", "اتجدول. هيبدأ لوحده"), plain: words("Planned. It starts by itself", "اتجدول. هيبدأ لوحده") },
  },
  steps: [
    goPlanned(),
    {
      kind: "see", anchor: "schedules.new", appears: "schedules.kind", screen: "schedules",
      title: words("Start a new one", "ابدأ جدول جديد"), short: words("New schedule", "جدول جديد"),
      say: words("Tap New schedule.", "دوس «جدول جديد»."),
    },
    {
      kind: "see", anchor: "schedules.kind", appears: "schedules.offer", screen: "schedules",
      title: words("Choose Offer", "اختار عرض"), short: words("Type: Offer", "النوع: عرض"),
      say: words("Tap the type, then choose Offer.", "دوس على النوع، واختار «عرض»."),
    },
    {
      kind: "tap", anchor: "schedules.offer", screen: "schedules",
      title: words("Products and discount", "المنتجات والخصم"), short: words("Discount", "الخصم"),
      say: words("Tick the products for the offer.", "علّم على منتجات العرض."),
      next: words("Type the discount value too. Then tap Next.", "اكتب قيمة الخصم كمان. وبعدين دوس «التالي»."),
      line: words("The discount comes off each ticked product.", "الخصم بيتشال من كل منتج متعلّم عليه."),
    },
    {
      kind: "tap", anchor: "schedules.times", screen: "schedules",
      title: words("Set the times", "حدد المواعيد"), short: words("Times", "المواعيد"),
      say: words("Tap Starts and choose the date.", "دوس «يبدأ» واختار التاريخ."),
      next: words("Set Ends too. Then tap Next.", "حدد «ينتهي» كمان. وبعدين دوس «التالي»."),
      line: words("Choose when it ends too.", "واختار كمان هينتهي إمتى."),
    },
    done("schedules.editor", "schedules", words("Save the draft", "احفظ المسودة"), words("Tap Save draft, at the bottom.", "دوس «حفظ المسودة» تحت."), {
      shot: { ring: "schedules.save" },
      note: words("Only you will see it", "انت بس اللي هتشوفه"),
      fine: words("Greyed out? Something above is missing.", "لو الزرار باهت، يبقى فيه حاجة ناقصة فوق."),
    }),
    done("schedules.publish", "schedules", words("Publish the schedule", "انشر الجدول"), words("Publish now? Tap Publish schedule.", "تنشر دلوقتي؟ دوس «نشر الجدول»."), {
      note: words("Only you see it so far", "لسه انت بس اللي شايفه"),
      fine: words("It starts at its time. Guests see it on a published page.", "بيبدأ في ميعاده. العملاء بيشوفوه لو صفحتك منشورة."),
      line: words("It starts and ends by itself at the times you set.", "بيبدأ ويخلص لوحده في المواعيد اللي حددتها."),
      busy: { say: words("Wait a moment.", "استنى لحظة."), note: unseen, short: words("Publishing…", "بيتنشر…") },
      failed: words("Not published. Read why, then try again.", "متنشرش. اقرا السبب وحاول تاني."),
      later: words("To publish it later, tap Edit on it, then Publish schedule.", "عشان تنشره بعدين، دوس «تحرير» عليه، وبعدين «نشر الجدول»."),
    }),
  ],
};
