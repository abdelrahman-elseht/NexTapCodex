// Guest page lessons about the whole page: move or hide a part, the one time style, the guest's view, publishing, and
// deleting a photo nothing uses.
import type { Topic } from "../types";
import { busy, done, goMedia, goPages, onlyYou, published, publishPage, savingDraft, step, w, worksNow } from "./steps";

export const pageMoveSection: Topic = {
  id: "page-move-section",
  title: w("Move or hide a part of your page", "انقل جزءًا من صفحتك أو أخفِه"),
  steps: [
    goPages(),
    step("see", "part.move", w("Open your page", "افتح صفحتك"), w("Tap Move, hide or edit on the page.", "اضغط «حرّك أو أخفِ أو عدّل من الصفحة»."),
      { appears: "pages.preview", screen: "pages" }),
    step("see", "pages.preview", w("Pick the part", "اختر الجزء"), w("Tap the part you want to move or hide.", "اضغط على الجزء الذي تريد نقله أو إخفاءه."),
      { appears: "page.toolbar", screen: "pages", fine: w("Scroll down to a part such as Services or Reviews.", "مرّر لأسفل إلى جزء مثل «الخدمات» أو «التقييمات».") }),
    done("page.toolbar", "pages", w("Move it or hide it", "انقله أو أخفِه"),
      w("Tap Move up, Move down or Hide.", "اضغط «تحريك لأعلى» أو «تحريك لأسفل» أو «إخفاء»."),
      { ...onlyYou, line: w("A hidden part keeps its words. Show brings it back.", "الجزء المخفي يحتفظ بكلامه. «إظهار» يعيده."), ...savingDraft }),
    step("tap", "part.back", w("Go back", "ارجع"), w("Tap Back, the arrow.", "اضغط «رجوع»، السهم."), { screen: "pages" }),
    publishPage(),
  ],
  done: published,
};

export const pageStyle: Topic = {
  id: "page-style",
  title: w("Choose your page style", "اختيار شكل صفحتك"),
  steps: [
    goPages(),
    step("see", "part.style", w("Open the styles", "افتح الأشكال"), w("Tap Choose your page style.", "اضغط «اختر شكل صفحتك»."),
      { appears: "template.choices", screen: "pages" }),
    step("see", "template.choices", w("Look at the styles", "شاهد الأشكال"),
      w("Pick a style you like, then tap Use this style.", "اختر شكلًا يعجبك، ثم اضغط «استخدم هذا الشكل»."), { appears: "template.use", screen: "pages", room: true }),
    done("template.use", "pages", w("Choose it, once only", "اختره، مرة واحدة فقط"),
      w("If you are sure, tap Use this style.", "إذا كنت متأكدًا، اضغط «استخدم هذا الشكل»."), {
        careful: w("You can choose once. After that, only NexTap can change it.", "يمكنك الاختيار مرة واحدة فقط. بعدها يغيّره NexTap فقط."),
        risky: {
          title: w("If you are sure, tap Use this style.", "إذا كنت متأكدًا، اضغط «استخدم هذا الشكل»."),
          lose: w("After this, only NexTap can change your style.", "بعد هذا، يغيّر NexTap وحده شكل صفحتك."),
          keep: w("Not sure? Tap Look at others. Your page stays as it is.", "لست متأكدًا؟ اضغط «شاهد أشكالًا أخرى». تبقى صفحتك كما هي."),
        },
      }),
    publishPage(),
  ],
  done: published,
  missing: {
    when: "template.set", offer: "",
    title: w("Your style is already chosen", "شكل صفحتك محدد بالفعل"),
    body: w("To change it, contact NexTap.", "لتغييره، تواصل مع NexTap."),
    action: w("Contact NexTap", "تواصل مع NexTap"),
  },
};

export const pageGuestView: Topic = {
  id: "page-guest-view",
  title: w("See your page as a guest", "رؤية صفحتك كما يراها العميل"),
  steps: [
    goPages(),
    step("tap", "part.see", w("Look as a guest", "شاهدها كالعميل"), w("Tap See my page.", "اضغط «عرض صفحتي»."), {
      screen: "pages",
      next: w("Look around, then tap Next.", "تصفّح الصفحة، ثم اضغط «التالي»."),
      line: w("It shows your saved changes, even before you publish.", "تعرض تعديلاتك المحفوظة، حتى قبل النشر."),
    }),
    step("tap", "part.back", w("Go back", "ارجع"), w("Tap Back, the arrow.", "اضغط «رجوع»، السهم."), { screen: "pages" }),
  ],
};

export const pagePublish: Topic = {
  id: "page-publish",
  title: w("Publish your page", "انشر صفحتك"),
  steps: [goPages(), publishPage({ say: w("Tap Publish.", "اضغط «نشر».") })],
  done: published,
  missing: {
    when: "pages.live", offer: "",
    title: w("Nothing new to publish", "لا يوجد جديد للنشر"),
    body: w("Your page already shows your latest changes. Publish comes back after your next change.", "صفحتك تعرض آخر تعديلاتك. يعود زر «نشر» بعد أي تعديل جديد."),
    action: w("Done", "تم"),
  },
};

export const pageDeletePhoto: Topic = {
  id: "page-delete-photo",
  title: w("Delete a photo you do not use", "حذف صورة غير مستخدمة"),
  steps: [
    goMedia(),
    done("tour.media.delete", "media", w("Delete it", "احذف"), w("Tap Delete under a photo, then confirm.", "اضغط «حذف» تحت صورة، ثم أكّد."), {
      light: "media.screen",
      busy: busy(w("Deleting it", "جارٍ الحذف"), w("Deleting…", "جارٍ الحذف…")),
      failed: w("Not deleted. Read why, then try again.", "لم تُحذف. اقرأ السبب ثم حاول مرة أخرى."),
      fine: w("Only photos your page does not use have Delete.", "يظهر «حذف» للصور غير المستخدمة فقط."),
      risky: {
        title: w("Tap Delete under a photo, then confirm.", "اضغط «حذف» تحت صورة، ثم أكّد."),
        lose: w("A deleted photo cannot be brought back.", "الصورة المحذوفة لا يمكن استرجاعها."),
        keep: w("To keep it, tap Cancel when the app asks.", "للاحتفاظ بها، اضغط «إلغاء» عند السؤال."),
      },
    }),
  ],
  done: worksNow(w("The photo is deleted", "تم حذف الصورة")),
  missing: {
    when: "media.none", offer: "",
    title: w("No photo to delete", "لا توجد صورة للحذف"),
    body: w("Every photo here is used on your page.", "كل الصور هنا مستخدمة في صفحتك."),
    action: w("Done", "تم"),
  },
};
