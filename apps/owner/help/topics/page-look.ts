// Guest page lessons about the whole page: move or hide a part, the one time style, the guest's view, publishing, and
// deleting a photo nothing uses.
import type { Topic } from "../types";
import { closeWindow, endings, openMedia, openPages, publish } from "./page-steps";

export const pageMoveSection: Topic = {
  id: "page-move-section",
  title: { en: "Move or hide a part of your page", ar: "حرّك أو اخفي جزء من صفحتك" },
  steps: [
    openPages,
    {
      kind: "see", anchor: "pages.preview", appears: "editor.close", screen: "pages",
      title: { en: "Pick the part", ar: "اختار الجزء" }, short: { en: "Pick the part", ar: "اختار الجزء" },
      say: { en: "Tap the part you want to move or hide.", ar: "دوس على الجزء اللي عايز تحركه أو تخفيه." },
      fine: { en: "Pick one below your business name.", ar: "اختار جزء تحت اسم نشاطك." },
    },
    closeWindow,
    {
      kind: "done", anchor: "page.toolbar", answer: "editor.done", screen: "pages",
      title: { en: "Move it or hide it", ar: "حركه أو اخفيه" }, short: { en: "Move or hide", ar: "حرك أو اخفي" },
      say: { en: "Tap an arrow to move it, or Hide.", ar: "دوس على سهم عشان تحركه، أو «إخفاء»." },
      note: { en: "Only you will see it", ar: "انت بس اللي هتشوفه" },
      line: { en: "A hidden part keeps its words. Show brings it back.", ar: "الجزء المخفي بيفضل كلامه زي ما هو. «إظهار» بيرجعه." },
      busy: { say: { en: "Wait a moment.", ar: "استنى لحظة." }, note: { en: "Guests do not see it yet", ar: "العملاء لسه مش شايفينه" }, short: { en: "Saving…", ar: "بيتحفظ…" } },
      failed: { en: "Not saved. Read why, then try again.", ar: "متحفظش. اقرا السبب وحاول تاني." },
    },
    publish,
  ],
  done: endings,
};

export const pageStyle: Topic = {
  id: "page-style",
  title: { en: "Choose your page style", ar: "اختار شكل صفحتك" },
  steps: [
    openPages,
    {
      kind: "see", anchor: "template.choices", appears: "template.use", screen: "pages",
      title: { en: "Look at a style", ar: "شوف شكل" }, short: { en: "Look at a style", ar: "شوف شكل" },
      say: { en: "Tap a style to look at it.", ar: "دوس على أي شكل عشان تشوفه." },
    },
    {
      kind: "done", anchor: "template.use", answer: "template.chosen", screen: "pages",
      title: { en: "Choose it, once only", ar: "اختاره، مرة واحدة بس" }, short: { en: "Choose it", ar: "اختاره" },
      say: { en: "If you are sure, tap Use this template.", ar: "لو متأكد، دوس «استخدم هذا القالب»." },
      careful: { en: "You can choose once. After that, only NexTap can change it.", ar: "تقدر تختار مرة واحدة بس. بعدها NexTap بس يقدر يغيره." },
      risky: {
        title: { en: "If you are sure, tap Use this template.", ar: "لو متأكد، دوس «استخدم هذا القالب»." },
        lose: { en: "After this, only NexTap can change your style.", ar: "بعد كده NexTap بس يقدر يغير الشكل." },
        keep: { en: "Not sure? Close this window. Your page stays as it is.", ar: "مش متأكد؟ اقفل الشباك. صفحتك هتفضل زي ما هي." },
      },
    },
    publish,
  ],
  done: endings,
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
    openPages,
    {
      kind: "tap", anchor: "pages.view.customer", screen: "pages",
      title: { en: "Look as a guest", ar: "شوفها زي العميل" }, short: { en: "Guest view", ar: "عرض العميل" },
      say: { en: "Tap Customer view, the eye button.", ar: "دوس «عرض العميل»، زرار العين." },
      next: { en: "Look around, then tap Next.", ar: "لف في الصفحة، وبعدين دوس «التالي»." },
      line: { en: "It shows your saved changes, even before you publish.", ar: "بيوريك تعديلاتك المحفوظة، حتى قبل النشر." },
    },
    {
      kind: "tap", anchor: "pages.view.edit", screen: "pages",
      title: { en: "Go back to editing", ar: "ارجع للتعديل" }, short: { en: "Back to editing", ar: "ارجع للتعديل" },
      say: { en: "Tap Edit, the pencil button.", ar: "دوس «تعديل»، زرار القلم." },
    },
  ],
};

export const pagePublish: Topic = {
  id: "page-publish",
  title: { en: "Publish your page", ar: "انشر صفحتك" },
  steps: [openPages, { ...publish, say: { en: "Tap Publish.", ar: "دوس «نشر»." } }],
  done: endings,
};

export const pageDeletePhoto: Topic = {
  id: "page-delete-photo",
  title: { en: "Delete a photo you do not use", ar: "امسح صورة مش مستخدمة" },
  steps: [
    openMedia,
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
