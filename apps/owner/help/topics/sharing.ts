// Sharing lessons: send the page's link, print or save its QR code, ask for a new link.
import type { Step, Topic } from "../types";
import { busy, done, goTo, step, w, worksNow } from "./steps";

const open = goTo("share", "share.actions", w("Share & QR code", "المشاركة ورمز QR"));
const branches = { en: "Each branch has its own link and QR code. Pick the right branch.", ar: "كل فرع ليه لينك وكود. اختار الفرع الصح." };
const notLive = { en: "A page that is not published yet: the link opens it only after you publish.", ar: "لو الصفحة لسه ما اتنشرتش، اللينك مش هيفتحها غير بعد النشر." };

export const shareLink: Topic = {
  id: "share-link",
  title: { en: "Share your page link", ar: "شارك لينك صفحتك" },
  steps: [
    open,
    {
      kind: "tap", anchor: "share.share", screen: "share",
      title: { en: "Send the link", ar: "ابعت اللينك" }, short: { en: "Share", ar: "شارك" },
      say: { en: "Tap Share.", ar: "دوس «مشاركة»." },
      next: { en: "Pick where to send it, then tap Next.", ar: "اختار هتبعته فين، وبعدين دوس «التالي»." },
      line: { en: "Or tap Copy link and paste it where you want.", ar: "أو دوس «نسخ الرابط» والزقه في المكان اللي تحبه." },
      fine: { en: "Where the phone cannot share, this copies the link.", ar: "لو الموبايل مش بيشارك، الزرار بينسخ اللينك." },
      careful: notLive,
    },
  ],
};

export const shareQr: Topic = {
  id: "share",
  title: { en: "Print or download your QR code", ar: "اطبع أو نزّل كود QR" },
  steps: [
    open,
    {
      kind: "read", anchor: "share.actions", screen: "share",
      title: { en: "Print it or save it", ar: "اطبعه أو احفظه" }, short: { en: "Print QR", ar: "طباعة" },
      say: { en: "Tap Print QR, then tap Next.", ar: "دوس «طباعة QR»، وبعدين دوس «التالي»." },
      fine: { en: "PNG or SVG saves the code as a file instead.", ar: "PNG أو SVG بيحفظ الكود كملف." },
      careful: branches,
    },
  ],
};

const WHY = { en: "Your current link keeps working until NexTap approves the new one.", ar: "اللينك الحالي بيفضل شغال لحد ما NexTap توافق على الجديد." };
const field = (anchor: "requests.slug" | "requests.reason", value: NonNullable<NonNullable<Step["shot"]>["value"]>, name: Step["title"], say: Step["say"]): Step =>
  step("fill", anchor, name, say, { screen: "requests", shot: { value } });

export const pageLink: Topic = {
  id: "page-link",
  title: { en: "Ask for a new page link", ar: "اطلب لينك جديد لصفحتك" },
  steps: [
    goTo("requests", "requests.send", w("Change page link", "تغيير رابط الصفحة")),
    field("requests.slug", "northside-cairo", { en: "New link name", ar: "اسم الرابط الجديد" }, { en: "Type the new link name, then close the keyboard.", ar: "اكتب اسم الرابط الجديد، وبعدين اقفل الكيبورد." }),
    field("requests.reason", w("We moved to a new name", "غيرنا اسم المكان"), { en: "The reason", ar: "السبب" }, { en: "Type the reason, then close the keyboard.", ar: "اكتب السبب، وبعدين اقفل الكيبورد." }),
    done("requests.send", "requests", w("Send the request", "ابعت الطلب"), w("Tap Send request.", "دوس «إرسال الطلب»."), {
      short: w("Send", "ابعت"),
      fine: WHY,
      careful: w("After the link changes, print your QR codes again.", "بعد ما اللينك يتغير، اطبع أكواد QR من جديد."),
      busy: busy(w("Sending it", "بيتبعت"), w("Sending…", "بيتبعت…")),
      failed: w("Not sent. Read why, then try again.", "متبعتش. اقرا السبب وحاول تاني."),
    }),
  ],
  done: worksNow(w("Sent. Your current link still works", "اتبعت. اللينك الحالي لسه شغال")),
};
