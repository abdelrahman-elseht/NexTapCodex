// People, the Home Screen and turning things off (docs-owner.ts has sharing, Wi-Fi, planned changes and the page link).
import type { HelpDoc } from "../types";
import { teamDocs } from "./docs-team";
import { ORDERS } from "./needs";

export const businessDocs: HelpDoc[] = [
  {
    id: "install", screen: "overview", counter: {},
    title: { en: "Put the app on the Home Screen", ar: "حط التطبيق على الشاشة الرئيسية" },
    job: { en: "put the app on my Home Screen", ar: "أحط التطبيق على الشاشة الرئيسية" },
    words: { en: "install app home screen icon add download phone iphone android samsung computer", ar: "تثبيت تنزيل التطبيق الشاشة الرئيسية ايقونة موبايل ايفون اندرويد سامسونج كمبيوتر" },
    steps: [
      { title: { en: "Open the app link once in the phone's browser", ar: "افتح لينك التطبيق مرة في متصفح الموبايل" } },
      {
        title: { en: "Add it to the Home Screen", ar: "ضيفه على الشاشة الرئيسية" },
        platforms: [
          { device: "iphone", how: { en: "In Safari, tap Share, then Add to Home Screen, then Add.", ar: "في سفاري، دوس مشاركة، وبعدين إضافة إلى الشاشة الرئيسية، وبعدين إضافة." } },
          { device: "android", how: { en: "Tap the ⋮ menu, then Add to Home screen or Install app.", ar: "دوس على قايمة ⋮، وبعدين إضافة إلى الشاشة الرئيسية أو تثبيت التطبيق." } },
          { device: "samsung", how: { en: "Tap the ≡ menu, then Add page to, then Home screen.", ar: "دوس على قايمة ≡، وبعدين إضافة الصفحة إلى، وبعدين الشاشة الرئيسية." } },
          { device: "computer", how: { en: "Click the install icon at the right end of the address bar, or open the menu and choose Install.", ar: "دوس على علامة التثبيت في آخر شريط العنوان، أو افتح القايمة واختار تثبيت." } },
          { device: "mac", how: { en: "Choose File, then Add to Dock.", ar: "اختار ملف، وبعدين إضافة إلى Dock." } },
        ],
      },
      {
        title: { en: "From now on, always open the app from that icon", ar: "من دلوقتي افتح التطبيق دايمًا من الأيقونة دي" },
        careful: [{ en: "iPhone sends order notifications only to the app opened from the Home Screen, not to a Safari tab.", ar: "الآيفون بيبعت إشعارات الطلبات للتطبيق المفتوح من الشاشة الرئيسية بس، مش لتبويب سفاري.", need: ORDERS }],
        tips: [{ en: "To remove it later, see Turn things off or undo them.", ar: "عشان تشيله بعدين، بص على «إيقاف الحاجات أو الرجوع فيها»." }],
      },
    ],
  },
  {
    id: "allow-notifications", screen: "orders", need: ORDERS, counter: {},
    title: { en: "Allow notifications on a phone", ar: "اسمح بالإشعارات على موبايل" },
    words: { en: "notifications blocked allow permission settings alerts denied", ar: "اشعارات محظورة متقفلة سماح اذن اعدادات تنبيهات" },
    steps: [{
      title: { en: "Turn notifications on for this app in the settings", ar: "شغّل الإشعارات للتطبيق ده من الإعدادات" },
      line: { en: "Then open the app again and try once more.", ar: "وبعدين افتح التطبيق تاني وجرّب." },
      platforms: [
        { device: "iphone", how: { en: "Settings, then Notifications, then the app's name, then turn on Allow Notifications.", ar: "الإعدادات، وبعدين الإشعارات، وبعدين اسم التطبيق، وشغّل السماح بالإشعارات." } },
        { device: "android", how: { en: "Chrome ⋮ menu, then Settings, Site settings, Notifications, pick the site, then Allow.", ar: "قايمة كروم ⋮، وبعدين الإعدادات، إعدادات المواقع، الإشعارات، اختار الموقع، وبعدين سماح." } },
        { device: "samsung", how: { en: "≡ menu, then Settings, Sites and downloads, Notifications, then turn the site on.", ar: "قايمة ≡، وبعدين الإعدادات، المواقع والتنزيلات، الإشعارات، وشغّل الموقع." } },
        { device: "computer", how: { en: "Click the icon at the left end of the address bar, then set Notifications to Allow.", ar: "دوس على العلامة في أول شريط العنوان، وخلي الإشعارات سماح." } },
        { device: "mac", how: { en: "Safari, then Settings, Websites, Notifications, then Allow for the site.", ar: "سفاري، وبعدين الإعدادات، المواقع، الإشعارات، وسماح للموقع." } },
      ],
    }],
  },
  {
    id: "undo", screen: "overview",
    title: { en: "Turn things off or undo them", ar: "إيقاف الحاجات أو الرجوع فيها" },
    words: { en: "turn off undo remove delete stop notifications block uninstall ring cashier mode camera", ar: "ايقاف الغاء ازالة مسح وقف اشعارات حظر حذف التطبيق الرنة وضع الكاشير كاميرا" },
    steps: [
      {
        need: ORDERS,
        title: { en: "Stop orders ringing on a phone: in Pager devices tap Remove, then Remove device", ar: "عشان الطلبات متبقاش ترن على موبايل: من «أجهزة الاستدعاء» دوس «إزالة»، وبعدين «إزالة الجهاز»" },
      },
      {
        need: ORDERS,
        title: { en: "Stop the counter ring: in Pager devices tap Turn off under Counter mode", ar: "عشان توقف رنة الكاونتر: من «أجهزة الاستدعاء» دوس «إيقاف» تحت «وضع الكاونتر»" },
        line: { en: "The screen then sleeps as usual.", ar: "بعدها الشاشة بتطفي عادي." },
      },
      {
        need: ORDERS,
        title: { en: "Leave cashier mode: tap More, then Leave cashier mode, and type a manager PIN", ar: "عشان تخرج من وضع الكاشير: دوس «المزيد» وبعدين «الخروج من وضع الكاشير» واكتب رقم المدير" },
        line: { en: "The owner can also tap Turn off next to the phone, in Loyalty stamps.", ar: "والمالك يقدر كمان يدوس «إيقاف» جنب الموبايل من «أختام الولاء»." },
      },
      {
        title: { en: "To stop notifications, block them in the phone's settings", ar: "عشان توقف الإشعارات، احظرها من إعدادات الموبايل" },
        platforms: [
          { device: "iphone", how: { en: "Settings, then Notifications, then the app's name, then turn off Allow Notifications. To remove the app, press and hold its icon, then Remove App or Delete.", ar: "الإعدادات، وبعدين الإشعارات، وبعدين اسم التطبيق، ووقف السماح بالإشعارات. عشان تمسح التطبيق، دوس مطوّل على أيقونته، وبعدين إزالة التطبيق أو حذف." } },
          { device: "android", how: { en: "Chrome ⋮ menu, then Settings, Site settings, Notifications, pick the site, then Block. To remove the app, press and hold its icon, then Uninstall or Remove.", ar: "قايمة كروم ⋮، وبعدين الإعدادات، إعدادات المواقع، الإشعارات، اختار الموقع، وبعدين حظر. عشان تمسح التطبيق، دوس مطوّل على أيقونته، وبعدين إلغاء التثبيت أو إزالة." } },
          { device: "samsung", how: { en: "≡ menu, then Settings, Sites and downloads, Notifications, then turn the site off. Remove the app by pressing and holding its icon.", ar: "قايمة ≡، وبعدين الإعدادات، المواقع والتنزيلات، الإشعارات، ووقف الموقع. امسح التطبيق بالضغط المطوّل على أيقونته." } },
          { device: "computer", how: { en: "Click the icon at the left end of the address bar, then set Notifications to Block. To remove the installed app, open it, open its menu, then Uninstall.", ar: "دوس على العلامة في أول شريط العنوان، وخلي الإشعارات حظر. عشان تمسح التطبيق، افتحه، وافتح قايمته، وبعدين إلغاء التثبيت." } },
          { device: "mac", how: { en: "Safari, then Settings, Websites, Notifications, then Deny for the site. A Dock app is turned off in System Settings, then Notifications.", ar: "سفاري، وبعدين الإعدادات، المواقع، الإشعارات، ورفض للموقع. تطبيق Dock بيتوقف من إعدادات النظام، وبعدين الإشعارات." } },
        ],
        careful: [{ en: "Download the order CSV before you remove the app. Removing it can delete the order history kept on that phone.", ar: "نزّل ملف CSV للطلبات قبل ما تمسح التطبيق. مسحه ممكن يضيّع سجل الطلبات اللي على الموبايل.", need: ORDERS }],
        tips: [
          { en: "The app also asks the browser to keep the order history when the phone runs low on space. To undo it, clear this site's data in the browser's settings, which also deletes the order history on that phone.", ar: "التطبيق كمان بيطلب من المتصفح يحتفظ بسجل الطلبات لما مساحة الموبايل تقل. عشان ترجع فيها، امسح بيانات الموقع من إعدادات المتصفح، وده بيمسح سجل الطلبات كمان.", need: ORDERS },
          { en: "The camera is asked for only when you scan a code on a staff phone.", ar: "الكاميرا بتتطلب بس لما تمسح كود على موبايل موظف.", need: { feature: "waiterScan" } },
          { en: "Photos you add are picked by you each time and are not a lasting permission.", ar: "الصور اللي بتضيفها انت اللي بتختارها كل مرة ومش إذن دايم." },
        ],
      },
    ],
  },
  ...teamDocs,
];
