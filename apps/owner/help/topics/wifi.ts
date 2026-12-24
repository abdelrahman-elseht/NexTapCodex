// Guest Wi-Fi lessons: the network, the details visitors are asked for (they end in Pages, where Publish is), and the
// sign-ups. NexTap turns visitor Wi-Fi on; where the screen says it is not, the lesson says so and stops.
import type { Step, Topic } from "../types";
import { busy, done, goPages, goTo, publishPage, published, saveWindow, w, worksNow } from "./steps";

const openWifi = goTo("wifi", "wifi.network", w("Wi-Fi setup", "إعداد Wi-Fi"));
/** The Wi-Fi screen's Done saves a draft, as a window on Pages does. */
const saveWifi: Step = { ...saveWindow, screen: "wifi" };
const locked: NonNullable<Topic["missing"]> = {
  when: "wifi.locked", offer: "",
  title: { en: "Visitor Wi-Fi is not open here", ar: "واي فاي العملاء مش متاح هنا" },
  body: { en: "Read the reason on the screen. NexTap turns visitor Wi-Fi on.", ar: "اقرا السبب في الشاشة. NexTap هي اللي بتشغل واي فاي العملاء." },
  action: { en: "Contact NexTap", ar: "تواصل مع NexTap" },
};

export const wifiNetwork: Topic = {
  id: "wifi",
  title: { en: "Set up guest Wi-Fi", ar: "ظبط واي فاي العملاء" },
  steps: [
    openWifi,
    {
      kind: "read", anchor: "wifi.section", screen: "wifi",
      title: { en: "Type the network", ar: "اكتب الشبكة" }, short: { en: "Network", ar: "الشبكة" },
      say: { en: "Type the network name and password, then tap Next.", ar: "اكتب «اسم الشبكة» و«كلمة المرور»، وبعدين دوس «التالي»." },
      fine: { en: "No password? Turn on Open network (no password).", ar: "من غير باسورد؟ شغّل «شبكة مفتوحة (بلا كلمة مرور)»." },
    },
    saveWifi,
    goPages(),
    publishPage(),
  ],
  done: published,
  missing: locked,
};

export const wifiDetails: Topic = {
  id: "wifi-details",
  title: { en: "Ask visitors for details", ar: "اطلب بيانات من العملاء" },
  steps: [
    openWifi,
    {
      kind: "read", anchor: "wifi.ask", screen: "wifi",
      title: { en: "Turn it on", ar: "شغّلها" }, short: { en: "Turn it on", ar: "شغّل" },
      say: { en: "Turn on Ask visitors for details, then tap Next.", ar: "شغّل «طلب بيانات الزوار»، وبعدين دوس «التالي»." },
    },
    {
      kind: "read", anchor: "wifi.form", screen: "wifi",
      title: { en: "Add what you ask for", ar: "ضيف اللي هتطلبه" }, short: { en: "Add fields", ar: "الحقول" },
      say: { en: "Tap Add field and name it, then tap Next.", ar: "دوس «إضافة حقل» وسمّيه، وبعدين دوس «التالي»." },
      careful: { en: "Visitor details are deleted after the days in Keep visitor data, from 1 to 7.", ar: "بيانات العملاء بتتمسح بعد الأيام اللي في «الاحتفاظ ببيانات الزوار»، من ١ لـ ٧." },
    },
    saveWifi,
    goPages(),
    publishPage(),
  ],
  done: published,
  missing: locked,
};

const openSignups = goTo("leads", "leads.export", w("Wi-Fi sign-ups", "تسجيلات الواي فاي"));
const DAYS = { en: "Only the days in From and Through are listed, seven at most.", ar: "بيظهر بس الأيام اللي في «من» و«إلى»، وأكترها ٧." };

export const signups: Topic = {
  id: "signups",
  title: { en: "See and download Wi-Fi sign-ups", ar: "شوف ونزّل تسجيلات الواي فاي" },
  steps: [
    openSignups,
    {
      kind: "read", anchor: "leads.list", screen: "leads",
      title: { en: "Look at the sign-ups", ar: "شوف التسجيلات" }, short: { en: "Look", ar: "شوف" },
      say: { en: "Look at the sign-ups, then tap Next.", ar: "بص على التسجيلات، وبعدين دوس «التالي»." },
      fine: DAYS,
    },
    {
      kind: "tap", anchor: "leads.export", screen: "leads",
      title: { en: "Download the file", ar: "نزّل الملف" }, short: { en: "Download", ar: "نزّل" },
      say: { en: "Tap Export CSV.", ar: "دوس «تصدير CSV»." },
      next: { en: "Look in your downloads, then tap Next.", ar: "بص في التنزيلات، وبعدين دوس «التالي»." },
      line: { en: "The file opens in Excel or Google Sheets.", ar: "الملف بيفتح في Excel أو Google Sheets." },
    },
  ],
};

export const signupDelete: Topic = {
  id: "signup-delete",
  title: { en: "Delete a Wi-Fi sign-up", ar: "امسح تسجيل واي فاي" },
  steps: [
    openSignups,
    {
      kind: "see", anchor: "leads.list", appears: "leads.confirm", screen: "leads",
      title: { en: "Pick the sign-up", ar: "اختار التسجيل" }, short: { en: "Pick it", ar: "اختار" },
      say: { en: "Tap Delete next to the sign-up.", ar: "دوس «حذف» جنب التسجيل." },
      fine: { en: "On a phone, swipe the list sideways to see Delete.", ar: "على الموبايل، اسحب القايمة بالجنب عشان تشوف «حذف»." },
    },
    done("leads.confirm", "leads", w("Confirm", "أكّد"), w("Tap Confirm delete.", "دوس «تأكيد الحذف»."), {
      careful: w("A deleted sign-up cannot be brought back. Download the file first if you need it.", "التسجيل الممسوح مش بيرجع. لو محتاجه، نزّل الملف الأول."),
      risky: {
        title: w("Tap Confirm delete.", "دوس «تأكيد الحذف»."),
        lose: w("This sign-up is deleted for good.", "التسجيل ده هيتمسح نهائي."),
        keep: w("To keep it, tap Cancel.", "لو عايز تسيبه، دوس «إلغاء»."),
      },
      busy: busy(w("Deleting it", "بيتمسح"), w("Deleting…", "بيتمسح…")),
      failed: w("Not deleted. Read why, then try again.", "متمسحش. اقرا السبب وحاول تاني."),
    }),
  ],
  done: worksNow(w("The sign-up is deleted", "التسجيل اتمسح")),
  missing: {
    when: "leads.empty", offer: "",
    title: { en: "No sign-ups to delete", ar: "مفيش تسجيلات تتمسح" },
    body: { en: "None are listed for these days. Change From and Through to look further.", ar: "مفيش حاجة في الأيام دي. غيّر «من» و«إلى» لو عايز تدور." },
    action: { en: "Done", ar: "تمام" },
  },
};
