// Guest page lessons that add to a list on the page, each on its own screen: gallery photos, then one card for a service, a
// review, a question or a location.
import type { Topic, Words } from "../types";
import { fillAndSave, goPages, openPart, published, publishPage, step, w } from "./steps";

type Section = Parameters<typeof openPart>[0];

const addCard = (id: string, title: Words, section: Section, name: Words, say: Words, button: Words, fill: Words): Topic => ({
  id, title, done: published,
  steps: [
    goPages(),
    openPart(section, "editor.add", name, say),
    step("see", "editor.add", w("Add a new one", "أضف واحدًا"), w(`Tap ${button.en}.`, `اضغط «${button.ar}».`), { appears: "editor.fields", screen: "pages" }),
    fillAndSave("list.screen", w("Fill it in and save", "املأ البيانات واحفظ"), fill,
      { fine: w("The line by Done says what is missing.", "السطر فوق «تم» يوضح ما ينقص.") }),
    publishPage(),
  ],
});

export const pageGallery: Topic = {
  id: "page-gallery", title: w("Add gallery photos", "أضف صورًا للمعرض"), done: published,
  steps: [
    goPages(),
    step("see", "part.photos", w("Open your photos", "افتح الصور"), w("Tap Photos.", "اضغط «الصور»."), { appears: "photos.add", screen: "pages" }),
    step("see", "photos.add", w("Add your photos", "أضف صورك"), w("Tap Add photos, then pick one or more.", "اضغط «إضافة صور»، ثم اختر صورة أو أكثر."),
      { appears: "identity.undo", screen: "pages", line: w("They save by themselves. Undo takes them back.", "تُحفظ وحدها. «تراجع» يزيلها.") }),
    publishPage(),
  ],
  missing: {
    when: "photos.full", offer: "",
    title: w("Your gallery is full", "المعرض ممتلئ"),
    body: w("Remove a photo first, then add the new one.", "احذف صورة أولًا، ثم أضف الجديدة."),
    action: w("Done", "تم"),
  },
};

export const pageService = addCard("page-service", w("Add a service", "أضف خدمة"), "services",
  w("Open your services", "افتح الخدمات"), w("Tap Services.", "اضغط «الخدمات»."),
  w("Add a service", "إضافة خدمة"), w("Add a photo and a name, then tap Done.", "أضف صورة واسمًا، ثم اضغط «تم»."));

export const pageReview = addCard("page-review", w("Add a customer review", "أضف تقييم عميل"), "reviews",
  w("Open your reviews", "افتح التقييمات"), w("Tap Reviews.", "اضغط «التقييمات»."),
  w("Add a review", "إضافة تقييم"), w("Type what they said and their name, then tap Done.", "اكتب ما قاله العميل واسمه، ثم اضغط «تم»."));

export const pageQuestion = addCard("page-question", w("Add a common question", "أضف سؤالًا شائعًا"), "faq",
  w("Open the questions", "افتح الأسئلة"), w("Tap Questions.", "اضغط «الأسئلة»."),
  w("Add a question", "إضافة سؤال"), w("Type the question and the answer, then tap Done.", "اكتب السؤال والإجابة، ثم اضغط «تم»."));

export const pageBranch = addCard("page-branch", w("Add a location", "أضف فرعًا"), "branches",
  w("Open your locations", "افتح الفروع"), w("Tap Locations.", "اضغط «الفروع»."),
  w("Add a location", "إضافة فرع"), w("Type the name and the address, then tap Done.", "اكتب اسم الفرع والعنوان، ثم اضغط «تم»."));
