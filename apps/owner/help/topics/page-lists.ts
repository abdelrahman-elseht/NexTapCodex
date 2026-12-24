// Guest page lessons that add one card to a list on the page: a gallery photo, a service, a question or a branch.
import type { PageSection } from "../anchors";
import type { Step, Topic, Words } from "../types";
import { closeWindow, goPages, look, openPart, published, publishPage, saveWindow } from "./steps";

const add: Step = {
  kind: "see", anchor: "editor.add", appears: "editor.fields", screen: "pages",
  title: { en: "Add a new one", ar: "ضيف واحد جديد" }, short: { en: "Add", ar: "إضافة" }, say: { en: "Tap Add.", ar: "دوس «إضافة»." },
};

const addCard = (id: string, title: Words, section: PageSection, open: { name: Words; say: Words }, fill: Words): Topic => ({
  id, title, done: published,
  steps: [goPages(), openPart(section, "editor.add", open.name, open.say), add,
    look("editor.fields", { en: "Fill it in", ar: "املا البيانات" }, fill,
      { fine: { en: "Next shows when nothing is missing.", ar: "«التالي» بيظهر لما مفيش حاجة ناقصة." } }),
    saveWindow, closeWindow, publishPage()],
});

export const pageGallery = addCard("page-gallery", { en: "Add a gallery photo", ar: "ضيف صورة للمعرض" }, "gallery",
  { name: { en: "Open the gallery", ar: "افتح المعرض" }, say: { en: "Tap Edit at the corner of your gallery.", ar: "دوس «تعديل» في ركن المعرض." } },
  { en: "Pick or upload a photo, then tap Next.", ar: "اختار أو ارفع صورة، وبعدين دوس «التالي»." });

export const pageService = addCard("page-service", { en: "Add a service", ar: "ضيف خدمة" }, "services",
  { name: { en: "Open your services", ar: "افتح الخدمات" }, say: { en: "Tap Edit at the corner of your services.", ar: "دوس «تعديل» في ركن الخدمات." } },
  { en: "Add a photo and a name, then tap Next.", ar: "ضيف صورة واسم، وبعدين دوس «التالي»." });

export const pageQuestion = addCard("page-question", { en: "Add a common question", ar: "ضيف سؤال شائع" }, "faq",
  { name: { en: "Open the questions", ar: "افتح الأسئلة" }, say: { en: "Tap Edit at the corner of your questions.", ar: "دوس «تعديل» في ركن الأسئلة." } },
  { en: "Type the question and the answer, then tap Next.", ar: "اكتب السؤال والجواب، وبعدين دوس «التالي»." });

export const pageBranch = addCard("page-branch", { en: "Add a branch", ar: "ضيف فرع" }, "branches",
  { name: { en: "Open your branches", ar: "افتح الفروع" }, say: { en: "Tap Edit at the corner of your branches.", ar: "دوس «تعديل» في ركن الفروع." } },
  { en: "Type the branch name and address, then tap Next.", ar: "اكتب اسم الفرع والعنوان، وبعدين دوس «التالي»." });
