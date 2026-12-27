// Sharing lessons: send the page's link, print or save its QR code, ask for a new link. A page that is not live has no
// code and its link opens nothing, so the first two say that and stop.
import type { Step, Topic } from "../types";
import { busy, done, goTo, step, w, worksNow } from "./steps";

const open = goTo("share", "share.actions", w("Share & QR code", "المشاركة ورمز QR"));
const branches = w("Each branch has its own link and QR code. Pick the right branch.", "لكل فرع رابط ورمز خاص. اختر الفرع الصحيح.");
const notLive: NonNullable<Topic["missing"]> = [
  {
    when: "share.locked", offer: "page-publish",
    title: w("Your page is not published yet", "صفحتك لم تُنشر بعد"),
    body: w("The link and QR code work after you publish.", "يعمل الرابط ورمز QR بعد النشر."),
    action: w("Publish first", "انشر أولًا"),
  },
  {
    when: "share.off", offer: "",
    title: w("Your page is turned off", "صفحتك متوقفة"),
    body: w("To turn it on again, contact NexTap.", "لتشغيلها مرة أخرى، تواصل مع NexTap."),
    action: w("Contact NexTap", "تواصل مع NexTap"),
  },
];

export const shareLink: Topic = {
  id: "share-link",
  title: w("Share your page link", "مشاركة رابط صفحتك"),
  steps: [
    open,
    step("tap", "share.share", w("Send the link", "أرسل الرابط"), w("Tap Share.", "اضغط «مشاركة»."), {
      screen: "share",
      next: w("Pick where to send it, then tap Next.", "اختر أين ترسله، ثم اضغط «التالي»."),
      line: w("Or tap Copy link and paste it where you want.", "أو اضغط «نسخ الرابط» والصقه حيث تشاء."),
      fine: w("If your phone cannot share, this copies the link.", "إذا كان هاتفك لا يدعم المشاركة، ينسخ الزر الرابط."),
      careful: branches,
    }),
  ],
  missing: notLive,
};

export const shareQr: Topic = {
  id: "share",
  title: w("Print or download your QR code", "طباعة رمز QR أو تنزيله"),
  steps: [
    open,
    step("read", "share.actions", w("Print it or save it", "اطبعه أو احفظه"), w("Tap Print QR, then tap Next.", "اضغط «طباعة QR»، ثم «التالي»."), {
      screen: "share",
      fine: w("PNG or SVG saves the code as a file instead.", "PNG أو SVG يحفظ الرمز في ملف."),
      careful: branches,
    }),
  ],
  missing: notLive,
};

const WHY = w("Your current link keeps working until NexTap approves the new one.", "يظل رابطك الحالي يعمل حتى توافق NexTap على الجديد.");
const field = (anchor: "requests.slug" | "requests.reason", value: NonNullable<NonNullable<Step["shot"]>["value"]>, name: Step["title"], say: Step["say"]): Step =>
  step("fill", anchor, name, say, { screen: "requests", shot: { value } });

export const pageLink: Topic = {
  id: "page-link",
  title: w("Ask for a new page link", "طلب رابط جديد لصفحتك"),
  steps: [
    goTo("requests", "requests.send", w("Change page link", "تغيير رابط الصفحة")),
    field("requests.slug", "northside-cairo", w("New link name", "اسم الرابط الجديد"), w("Type the new link name, then close the keyboard.", "اكتب اسم الرابط الجديد، ثم أغلق لوحة المفاتيح.")),
    field("requests.reason", w("We moved to a new name", "تغيّر اسم المكان"), w("The reason", "السبب"), w("Type the reason, then close the keyboard.", "اكتب السبب، ثم أغلق لوحة المفاتيح.")),
    done("requests.send", "requests", w("Send the request", "أرسل الطلب"), w("Tap Send request.", "اضغط «إرسال الطلب»."), {
      short: w("Send", "أرسل"),
      fine: WHY,
      careful: w("After the link changes, print your QR codes again.", "بعد تغيير الرابط، اطبع رموز QR من جديد."),
      busy: busy(w("Sending it", "جارٍ الإرسال"), w("Sending…", "جارٍ الإرسال…")),
      failed: w("Not sent. Read why, then try again.", "لم يُرسل. اقرأ السبب ثم حاول مرة أخرى."),
    }),
  ],
  done: worksNow(w("Sent. Your current link still works", "تم الإرسال. رابطك الحالي يعمل")),
};
