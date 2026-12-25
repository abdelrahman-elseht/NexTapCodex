// Guest page lessons about the whole page: move or hide a part, the one time style, the guest's view, publishing, and
// deleting a photo nothing uses.
import type { Topic } from "../types";
import { goMedia, goPages, onlyYou, published, publishPage, savingDraft, w } from "./steps";

export const pageMoveSection: Topic = {
  id: "page-move-section",
  title: { en: "Move or hide a part of your page", ar: "حرّك أو اخفي جزء من صفحتك" },
  steps: [
    goPages(),
    {
      kind: "see", anchor: "part.move", appears: "pages.preview", screen: "pages",
      title: { en: "Open your page", ar: "افتح صفحتك" }, short: { en: "Open your page", ar: "افتح صفحتك" },
      say: { en: "Tap Move, hide or edit on the page.", ar: "دوس «حرّك أو أخفِ أو عدّل من الصفحة»." },
    },
    {
      kind: "see", anchor: "pages.preview", appears: "page.toolbar", screen: "pages",
      title: { en: "Pick the part", ar: "اختار الجزء" }, short: { en: "Pick the part", ar: "اختار الجزء" },
      say: { en: "Tap the part you want to move or hide.", ar: "دوس على الجزء اللي عايز تحركه أو تخفيه." },
      fine: { en: "Pick one below the contact buttons.", ar: "اختار جزء تحت أزرار التواصل." },
    },
    {
      kind: "done", anchor: "page.toolbar", screen: "pages",
      title: { en: "Move it or hide it", ar: "حركه أو اخفيه" }, short: { en: "Move or hide", ar: "حرك أو اخفي" },
      say: { en: "Tap Move up, Move down or Hide.", ar: "دوس «تحريك لأعلى» أو «تحريك لأسفل» أو «إخفاء»." },
      ...onlyYou,
      line: { en: "A hidden part keeps its words. Show brings it back.", ar: "الجزء المخفي بيفضل كلامه زي ما هو. «إظهار» بيرجعه." },
      ...savingDraft,
    },
    {
      kind: "tap", anchor: "part.back", screen: "pages",
      title: { en: "Go back", ar: "ارجع" }, short: { en: "Back", ar: "رجوع" },
      say: { en: "Tap Back, the arrow.", ar: "دوس «رجوع»، السهم." },
    },
    publishPage(),
  ],
  done: published,
};

export const pageStyle: Topic = {
  id: "page-style",
  title: { en: "Choose your page style", ar: "اختار شكل صفحتك" },
  steps: [
    goPages(),
    {
      kind: "see", anchor: "part.style", appears: "template.choices", screen: "pages",
      title: { en: "Open the styles", ar: "افتح الأشكال" }, short: { en: "Page style", ar: "شكل الصفحة" },
      say: { en: "Tap Choose your page style.", ar: "اضغط «اختر شكل صفحتك»." },
    },
    {
      kind: "see", anchor: "template.choices", appears: "template.use", screen: "pages",
      title: { en: "Look at the styles", ar: "شاهد الأشكال" }, short: { en: "Look at the styles", ar: "شاهد الأشكال" },
      say: { en: "Swipe to a style you like, then tap Use this style.", ar: "مرّر حتى تصل إلى شكل يعجبك، ثم اضغط «استخدم هذا الشكل»." },
    },
    {
      kind: "done", anchor: "template.use", screen: "pages",
      title: { en: "Choose it, once only", ar: "اختاره، مرة واحدة بس" }, short: { en: "Choose it", ar: "اختاره" },
      say: { en: "If you are sure, tap Use this style.", ar: "إذا كنت متأكدًا، اضغط «استخدم هذا الشكل»." },
      careful: { en: "You can choose once. After that, only NexTap can change it.", ar: "تقدر تختار مرة واحدة بس. بعدها NexTap بس يقدر يغيره." },
      risky: {
        title: { en: "If you are sure, tap Use this style.", ar: "إذا كنت متأكدًا، اضغط «استخدم هذا الشكل»." },
        lose: { en: "After this, only NexTap can change your style.", ar: "بعد كده NexTap بس يقدر يغير الشكل." },
        keep: { en: "Not sure? Tap Look at others. Your page stays as it is.", ar: "لست متأكدًا؟ اضغط «شاهد أشكالًا أخرى». صفحتك تبقى كما هي." },
      },
    },
    publishPage(),
  ],
  done: published,
  missing: {
    when: "template.set", offer: "",
    title: { en: "Your style is already chosen", ar: "شكل صفحتك متحدد خلاص" },
    body: { en: "To change it, contact NexTap.", ar: "لو عايز تغيره، تواصل مع NexTap." },
    action: { en: "Contact NexTap", ar: "تواصل مع NexTap" },
  },
};

export const pageGuestView: Topic = {
  id: "page-guest-view",
  title: { en: "See your page as a guest", ar: "شوف صفحتك زي العميل" },
  steps: [
    goPages(),
    {
      kind: "tap", anchor: "part.see", screen: "pages",
      title: { en: "Look as a guest", ar: "شوفها زي العميل" }, short: { en: "See my page", ar: "عرض صفحتي" },
      say: { en: "Tap See my page.", ar: "دوس «عرض صفحتي»." },
      next: { en: "Look around, then tap Next.", ar: "لف في الصفحة، وبعدين دوس «التالي»." },
      line: { en: "It shows your saved changes, even before you publish.", ar: "بيوريك تعديلاتك المحفوظة، حتى قبل النشر." },
    },
    {
      kind: "tap", anchor: "part.back", screen: "pages",
      title: { en: "Go back", ar: "ارجع" }, short: { en: "Back", ar: "رجوع" },
      say: { en: "Tap Back, the arrow.", ar: "دوس «رجوع»، السهم." },
    },
  ],
};

export const pagePublish: Topic = {
  id: "page-publish",
  title: { en: "Publish your page", ar: "انشر صفحتك" },
  steps: [goPages(), publishPage({ say: w("Tap Publish.", "دوس «نشر».") })],
  done: published,
  missing: {
    when: "pages.live",
    title: { en: "Nothing new to publish", ar: "مفيش جديد يتنشر" },
    body: { en: "Your page already shows your latest changes. The Publish button comes back after your next change.", ar: "صفحتك فيها آخر تعديلاتك. زرار «نشر» بيرجع بعد أي تعديل جديد." },
  },
};

export const pageDeletePhoto: Topic = {
  id: "page-delete-photo",
  title: { en: "Delete a photo you do not use", ar: "امسح صورة مش مستخدمة" },
  steps: [
    goMedia(),
    {
      kind: "read", anchor: "media.screen", screen: "media",
      title: { en: "Delete the photo", ar: "امسح الصورة" }, short: { en: "Delete it", ar: "امسح" },
      say: { en: "Tap Delete under the photo, then tap Next.", ar: "دوس «حذف» تحت الصورة، وبعدين دوس «التالي»." },
      fine: { en: "Only photos your page does not use have Delete.", ar: "«حذف» بيظهر بس للصور اللي مش مستخدمة." },
      risky: {
        title: { en: "Tap Delete under the photo, then tap Next.", ar: "دوس «حذف» تحت الصورة، وبعدين دوس «التالي»." },
        lose: { en: "A deleted photo cannot be brought back.", ar: "الصورة الممسوحة مش بترجع." },
        keep: { en: "To keep it, tap Cancel when the app asks.", ar: "لو عايز تسيبها، دوس «إلغاء» لما يسألك." },
      },
    },
  ],
};
