// Guest page lessons that add to a list on the page: gallery photos on their own screen, then one card for a service, a
// question or a branch in its window.
import type { Step, Topic, Words } from "../types";
import { closeWindow, goPages, look, openPart, published, publishPage, saveWindow, step, w } from "./steps";

const add: Step = {
  kind: "see", anchor: "editor.add", appears: "editor.fields", screen: "pages",
  title: { en: "Add a new one", ar: "ضيف واحد جديد" }, short: { en: "Add", ar: "إضافة" }, say: { en: "Tap Add.", ar: "دوس «إضافة»." },
};

const addCard = (id: string, title: Words, section: Parameters<typeof openPart>[0], open: { name: Words; say: Words }, fill: Words): Topic => ({
  id, title, done: published,
  steps: [goPages(), openPart(section, "editor.add", open.name, open.say), add,
    look("editor.fields", { en: "Fill it in", ar: "املا البيانات" }, fill,
      { fine: { en: "Next shows when nothing is missing.", ar: "«التالي» بيظهر لما مفيش حاجة ناقصة." } }),
    saveWindow, closeWindow, publishPage()],
});

export const pageGallery: Topic = {
  id: "page-gallery", title: { en: "Add gallery photos", ar: "ضيف صور للمعرض" }, done: published,
  steps: [goPages(),
    step("see", "part.photos", w("Open your photos", "افتح الصور"), w("Tap Photos.", "دوس «الصور»."), { appears: "photos.add", screen: "pages" }),
    look("photos.add", w("Add your photos", "ضيف صورك"), w("Tap Add photos, pick one or more, wait for them to show, then tap Next.", "دوس «إضافة صور»، اختار صورة أو أكتر، استنى لحد ما يظهروا، وبعدين دوس «التالي»."),
      { line: w("They save by themselves. Undo takes them back.", "بيتحفظوا لوحدهم. «تراجع» بيشيلهم.") }),
    publishPage()],
};

export const pageService = addCard("page-service", { en: "Add a service", ar: "ضيف خدمة" }, "services",
  { name: { en: "Open your services", ar: "افتح الخدمات" }, say: { en: "Tap Services.", ar: "دوس «الخدمات»." } },
  { en: "Add a photo and a name, then tap Next.", ar: "ضيف صورة واسم، وبعدين دوس «التالي»." });

export const pageQuestion = addCard("page-question", { en: "Add a common question", ar: "ضيف سؤال شائع" }, "faq",
  { name: { en: "Open the questions", ar: "افتح الأسئلة" }, say: { en: "Tap Questions.", ar: "دوس «الأسئلة»." } },
  { en: "Type the question and the answer, then tap Next.", ar: "اكتب السؤال والجواب، وبعدين دوس «التالي»." });

export const pageBranch = addCard("page-branch", { en: "Add a branch", ar: "ضيف فرع" }, "branches",
  { name: { en: "Open your branches", ar: "افتح الفروع" }, say: { en: "Tap Locations.", ar: "دوس «الفروع»." } },
  { en: "Type the branch name and address, then tap Next.", ar: "اكتب اسم الفرع والعنوان، وبعدين دوس «التالي»." });
