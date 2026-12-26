// Guest page lessons that change one thing on the page: today's news, About, name, logo, cover, hours, contact, payments and
// words. Screens that save by themselves end their step when Undo appears, so only a change made now counts.
import type { Step, Topic, Words } from "../types";
import { done, fillAndSave, goPages, look, onlyYou, openPart, published, publishPage, saveHours, saveWindow, step, w } from "./steps";

/** A row of the first screen or of "Phone and links" that is not a part of the page's own list. */
const row = (anchor: "part.contact" | "pages.labels" | "pages.messages", appears: Step["anchor"], name: Words, say: Words): Step =>
  step("see", anchor, name, say, { appears, screen: "pages" });

export const pageNews: Topic = {
  id: "page-news",
  title: w("Write today's news", "اكتب خبر اليوم"),
  steps: [
    goPages(),
    openPart("update", "question.screen", w("Open Today's news", "افتح خبر اليوم"), w("Tap Today's news.", "اضغط «خبر اليوم».")),
    step("see", "question.screen", w("Write it and show it", "اكتبه وأظهره"),
      w("Type your news, choose how long, then tap the bottom button.", "اكتب خبرك، واختر المدة، ثم اضغط الزر في الأسفل."), {
        appears: "news.live", or: "pages.ask-publisher", screen: "pages", room: true, shot: { ring: "editor.done" },
        line: w("Until I remove it: tap Publish. With an end: tap Show it to guests.", "«إلى أن أحذفه»: اضغط «نشر». وله نهاية: اضغط «إظهاره للعملاء»."),
        careful: w("Publish also sends your other saved page changes.", "«نشر» ينشر أيضًا تعديلات صفحتك المحفوظة الأخرى."),
      }),
  ],
  done: { published: { title: w("Your news is set", "تم إعداد خبرك"), plain: w("Your news is set", "تم إعداد خبرك") },
    sent: { title: w("Your news is set", "تم إعداد خبرك"), plain: w("Your news is set", "تم إعداد خبرك") },
    saved: { title: w("Your news is set", "تم إعداد خبرك"), plain: w("Your news is set", "تم إعداد خبرك") } },
};

export const pageAbout: Topic = {
  id: "page-about",
  title: w("Write about your business", "اكتب نبذة عن نشاطك"),
  steps: [
    goPages(),
    openPart("about", "question.screen", w("Open About", "افتح «نبذة عنا»"), w("Tap About.", "اضغط «نبذة عنا».")),
    fillAndSave("question.screen", w("Write and save", "اكتب واحفظ"), w("Write your words, then tap Done.", "اكتب كلامك، ثم اضغط «تم».")),
    publishPage(),
  ],
  done: published,
};

/** Name, logo and cover save by themselves on their own screen, then Publish. */
const identity = (id: string, title: Words, name: Words, say: Words, ring: "identity.name" | "identity.logo" | "identity.cover", line: Words): Topic => ({
  id, title, done: published,
  steps: [
    goPages(),
    openPart("profile-hero", "identity.fields", w("Open the top of your page", "افتح أعلى صفحتك"), w("Tap Name, logo and cover.", "اضغط «الاسم والشعار والغلاف».")),
    step("see", "identity.fields", name, say, { appears: "identity.undo", screen: "pages", shot: { ring }, line }),
    publishPage(),
  ],
});

export const pageName = identity("page-name", w("Change your business name or location", "تغيير اسم النشاط أو الموقع"),
  w("Change the words", "غيّر الكلام"),
  w("Tap Name or Location, type, then press Done on your keyboard.", "اضغط «الاسم» أو «الموقع»، واكتب، ثم اضغط «تم» في لوحة المفاتيح."),
  "identity.name", w("It saves by itself. Undo brings the old words back.", "يُحفظ وحده. «تراجع» يعيد الكلام القديم."));

export const pageLogo = identity("page-logo", w("Change your logo", "تغيير الشعار"), w("Change the logo", "غيّر الشعار"),
  w("Tap Logo, then take, upload or pick a photo.", "اضغط «الشعار»، ثم التقط صورة أو ارفعها أو اخترها."),
  "identity.logo", w("It saves by itself. Undo brings the old photo back.", "يُحفظ وحده. «تراجع» يعيد الصورة القديمة."));

export const pageCover = identity("page-cover", w("Change your cover photo", "تغيير صورة الغلاف"), w("Change the cover", "غيّر الغلاف"),
  w("Tap Cover photo, then take, upload or pick a photo.", "اضغط «صورة الغلاف»، ثم التقط صورة أو ارفعها أو اخترها."),
  "identity.cover", w("It saves by itself. Undo brings the old photo back.", "يُحفظ وحده. «تراجع» يعيد الصورة القديمة."));

const hours = openPart("opening-hours", "editor.fields", w("Open your hours", "افتح المواعيد"), w("Tap Opening hours.", "اضغط «ساعات العمل»."));

export const pageHours: Topic = {
  id: "page-hours",
  title: w("Change your opening hours", "تغيير ساعات العمل"),
  steps: [
    goPages(), hours,
    look("editor.fields", w("Set the times", "حدد المواعيد"), w("Press the days, set the times, then tap Next.", "اضغط على الأيام، وحدد المواعيد، ثم اضغط «التالي»."),
      { line: w("Days you press together get the same times.", "الأيام التي تضغطها معًا تأخذ المواعيد نفسها.") }),
    saveHours,
    publishPage(),
  ],
  done: published,
};

export const pageSpecialDay: Topic = {
  id: "page-special-day",
  title: w("Close today or set special hours", "الإغلاق اليوم أو مواعيد خاصة"),
  steps: [
    goPages(), hours,
    look("hours.special", w("Set the special day", "حدد اليوم الخاص"),
      w("Tap Holiday or special day, set it, then tap Next.", "اضغط «إجازة أو يوم خاص»، وحدد اليوم، ثم اضغط «التالي»."),
      { line: w("Closed today or Different hours today sets today at once.", "«مغلق اليوم» أو «مواعيد مختلفة اليوم» يضبط اليوم مباشرة.") }),
    saveWindow,
    publishPage(),
  ],
  done: published,
};

/** Nothing typed yet on "Phone and links": the lesson says how to add the first one. */
const noNumber: NonNullable<Topic["missing"]> = {
  when: "contact.none", offer: "",
  title: w("You have no number yet", "لا يوجد رقم بعد"),
  body: w("Tap Add, type your number, then tap Add.", "اضغط «إضافة»، واكتب رقمك، ثم اضغط «إضافة»."),
  action: w("Done", "تم"),
};
const contacts = row("part.contact", "part.contact-actions", w("Open Phone and links", "افتح الأرقام والروابط"), w("Tap Phone and links.", "اضغط «الأرقام والروابط»."));

export const pageContact: Topic = {
  id: "page-contact",
  title: w("Change your phone or WhatsApp number", "تغيير رقم الهاتف أو واتساب"),
  steps: [
    goPages(), contacts,
    step("see", "part.contact-actions", w("Open the number", "افتح الرقم"), w("Tap the number you want to change.", "اضغط على الرقم الذي تريد تغييره."),
      { appears: "contact.entry", screen: "pages", line: w("Phone and WhatsApp have a line each.", "لكل من الهاتف وواتساب سطر خاص.") }),
    fillAndSave("contact.entry", w("Change and save", "غيّر واحفظ"), w("Change the number, then tap Save.", "غيّر الرقم، ثم اضغط «حفظ»."),
      { fine: w("Save shows after you change something.", "يظهر «حفظ» بعد أن تغيّر شيئًا.") }),
    publishPage(),
  ],
  done: published,
  missing: noNumber,
};

/** Add one number or link on "Phone and links" or one way to pay on "How customers pay". */
const addOne = (open: Step, add: "part.social-links" | "editor.add", say: Words): Step[] => [
  open,
  step("see", add, w("Add a new one", "أضف واحدًا"), w("Tap Add.", "اضغط «إضافة»."), { appears: "contact.add", screen: "pages" }),
  fillAndSave("contact.add", w("Type it and add", "اكتبه وأضفه"), say),
];

export const pageLinks: Topic = {
  id: "page-links",
  title: w("Add a link: map, reviews or social", "أضف رابطًا: خريطة أو تقييمات أو تواصل"),
  steps: [
    goPages(),
    ...addOne(contacts, "part.social-links", w("Paste your link, then tap Add at the bottom.", "الصق رابطك، ثم اضغط «إضافة» في الأسفل.")),
    publishPage(),
  ],
  done: published,
};

export const pagePayments: Topic = {
  id: "page-payments",
  title: w("Add a way to pay", "أضف طريقة دفع"),
  steps: [
    goPages(),
    ...addOne(openPart("payment-options", "editor.add", w("Open Payment options", "افتح طرق الدفع"), w("Tap Payment options.", "اضغط «طرق الدفع».")),
      "editor.add", w("Type the wallet number or link, then tap Add.", "اكتب رقم المحفظة أو الرابط، ثم اضغط «إضافة».")),
    publishPage(),
  ],
  done: published,
};

/** "Words on your page" and "WhatsApp messages" are under Page style and words; each line is typed, then Done. `screen` is
 *  the whole of that screen: its marker is nowhere else, so its row is never taken as already tapped. */
const lines = (id: string, title: Words, open: Step, screen: "look.words" | "look.messages", say: Words, more: Partial<Step> = {}): Topic => ({
  id, title, done: published,
  steps: [
    goPages(), open,
    done("editor.done", "pages", w("Change and save", "غيّر واحفظ"), say,
      { light: screen, room: true, shot: { ring: "editor.done" }, ...onlyYou, ...more }),
    publishPage(),
  ],
});

export const pageButtonTexts = lines("page-button-texts", w("Change button and title words", "تغيير كلمات الأزرار والعناوين"),
  row("pages.labels", "look.words", w("Open the words", "افتح الكلمات"), w("Tap Words on your page.", "اضغط «الكلمات على صفحتك».")),
  "look.words",
  w("Tap a word, type yours, then tap Done.", "اضغط على كلمة، واكتب كلمتك، ثم اضغط «تم»."));

export const pageButtonMessages = lines("page-button-messages", w("Change the WhatsApp messages", "تغيير رسائل واتساب"),
  row("pages.messages", "look.messages", w("Open the messages", "افتح الرسائل"), w("Tap WhatsApp messages.", "اضغط «رسائل واتساب».")),
  "look.messages",
  w("Tap a line, change its words, then tap Done.", "اضغط على سطر، وغيّر كلماته، ثم اضغط «تم»."),
  { careful: w("Guests see the message before they press send.", "يرى العميل الرسالة قبل أن يرسلها.") });
