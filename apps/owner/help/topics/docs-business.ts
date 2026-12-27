// People, the Home Screen and turning things off (docs-owner.ts has sharing, Wi-Fi, planned changes and the page link).
import type { HelpDoc } from "../types";
import { teamDocs } from "./docs-team";
import { ORDERS } from "./needs";

export const businessDocs: HelpDoc[] = [
  {
    id: "install", screen: "overview", counter: {},
    title: { en: "Put the app on the Home Screen", ar: "وضع التطبيق على الشاشة الرئيسية" },
    job: { en: "put the app on my Home Screen", ar: "أضع التطبيق على الشاشة الرئيسية" },
    words: { en: "install app home screen icon add download phone iphone android samsung computer", ar: "تثبيت تنزيل التطبيق الشاشة الرئيسية ايقونة موبايل ايفون اندرويد سامسونج كمبيوتر" },
    steps: [
      { title: { en: "Open the app link once in the phone's browser", ar: "افتح رابط التطبيق مرة في متصفح الهاتف" } },
      {
        title: { en: "Add it to the Home Screen", ar: "أضفه إلى الشاشة الرئيسية" },
        platforms: [
          { device: "iphone", how: { en: "In Safari, tap Share, then Add to Home Screen, then Add.", ar: "في Safari، اضغط «مشاركة»، ثم «إضافة إلى الشاشة الرئيسية»، ثم «إضافة»." } },
          { device: "android", how: { en: "Tap the ⋮ menu, then Add to Home screen or Install app.", ar: "اضغط قائمة ⋮، ثم «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق»." } },
          { device: "samsung", how: { en: "Tap the ≡ menu, then Add page to, then Home screen.", ar: "اضغط قائمة ≡، ثم «إضافة الصفحة إلى»، ثم «الشاشة الرئيسية»." } },
          { device: "computer", how: { en: "Click the install icon at the right end of the address bar, or open the menu and choose Install.", ar: "اضغط أيقونة التثبيت في آخر شريط العنوان، أو افتح القائمة واختر «تثبيت»." } },
          { device: "mac", how: { en: "Choose File, then Add to Dock.", ar: "اختر «ملف»، ثم «إضافة إلى Dock»." } },
        ],
      },
      {
        title: { en: "From now on, always open the app from that icon", ar: "من الآن، افتح التطبيق دائمًا من هذه الأيقونة" },
        careful: [{ en: "iPhone sends order notifications only to the app opened from the Home Screen, not to a Safari tab.", ar: "يرسل آيفون إشعارات الطلبات للتطبيق المفتوح من الشاشة الرئيسية فقط، لا لتبويب Safari.", need: ORDERS }],
        tips: [{ en: "To remove it later, see Turn things off or undo them.", ar: "لإزالته لاحقًا، انظر «إيقاف الأشياء أو التراجع عنها»." }],
      },
    ],
  },
  {
    id: "allow-notifications", screen: "orders", need: ORDERS, counter: {},
    title: { en: "Allow notifications on a phone", ar: "السماح بالإشعارات على الهاتف" },
    words: { en: "notifications blocked allow permission settings alerts denied", ar: "اشعارات محظورة متقفلة سماح اذن اعدادات تنبيهات" },
    steps: [{
      title: { en: "Turn notifications on for this app in the settings", ar: "شغّل إشعارات هذا التطبيق من الإعدادات" },
      line: { en: "Then reload this page and try once more.", ar: "ثم أعد تحميل الصفحة وحاول مرة أخرى." },
      platforms: [
        { device: "iphone", how: { en: "Settings, then Notifications, then the app's name, then turn on Allow Notifications.", ar: "«الإعدادات»، ثم «الإشعارات»، ثم اسم التطبيق، وشغّل «السماح بالإشعارات»." } },
        { device: "android", how: { en: "Chrome ⋮ menu, then Settings, Site settings, Notifications, pick the site, then Allow.", ar: "قائمة Chrome ⋮، ثم «الإعدادات»، ثم «إعدادات المواقع»، ثم «الإشعارات»، واختر الموقع، ثم «سماح»." } },
        { device: "samsung", how: { en: "≡ menu, then Settings, Sites and downloads, Notifications, then turn the site on.", ar: "قائمة ≡، ثم «الإعدادات»، ثم «المواقع والتنزيلات»، ثم «الإشعارات»، وشغّل الموقع." } },
        { device: "computer", how: { en: "Click the icon at the left end of the address bar, then set Notifications to Allow.", ar: "اضغط الأيقونة في أول شريط العنوان، واجعل الإشعارات «سماح»." } },
        { device: "mac", how: { en: "Safari, then Settings, Websites, Notifications, then Allow for the site.", ar: "Safari، ثم «الإعدادات»، ثم «المواقع»، ثم «الإشعارات»، واسمح للموقع." } },
      ],
    }],
  },
  {
    id: "undo", screen: "overview",
    title: { en: "Turn things off or undo them", ar: "إيقاف الأشياء أو التراجع عنها" },
    words: { en: "turn off undo remove delete stop notifications block uninstall ring cashier mode camera", ar: "ايقاف الغاء ازالة مسح وقف اشعارات حظر حذف التطبيق الرنة وضع الكاشير كاميرا" },
    steps: [
      {
        need: ORDERS,
        title: { en: "Stop orders ringing on a phone: in Pager devices tap the phone, then Remove phone", ar: "لإيقاف رنين الطلبات على هاتف: في «أجهزة الاستدعاء» اضغط على الهاتف، ثم «إزالة الهاتف»" },
      },
      {
        need: ORDERS,
        title: { en: "Stop the counter ring: in Pager devices tap Order settings, Counter mode, then Turn off", ar: "لإيقاف رنة الكاونتر: في «أجهزة الاستدعاء» اضغط «إعدادات الطلبات»، ثم «وضع الكاونتر»، ثم «إيقاف»" },
        line: { en: "The screen then sleeps as usual.", ar: "بعدها تنطفئ الشاشة كالمعتاد." },
      },
      {
        need: ORDERS,
        title: { en: "Leave cashier mode: tap More, then Leave cashier mode, and type a manager PIN", ar: "للخروج من وضع الكاشير: اضغط «المزيد»، ثم «الخروج من وضع الكاشير»، واكتب رقم المدير السري" },
        line: { en: "The owner can also tap Turn off next to the phone, in Loyalty stamps.", ar: "ويمكن للمالك أيضًا ضغط «إيقاف» بجانب الهاتف، من «أختام الولاء»." },
        tips: [{ en: "With two or more managers, first pick a name under Which manager? With no manager, turn this phone off from another phone.", ar: "عند وجود مديرين أو أكثر، اختر الاسم أولًا تحت «أي مدير؟». وإذا لم يوجد مدير، فأوقف هذا الهاتف من هاتف آخر." }],
      },
      {
        title: { en: "To stop notifications, block them in the phone's settings", ar: "لإيقاف الإشعارات، احظرها من إعدادات الهاتف" },
        platforms: [
          { device: "iphone", how: { en: "Settings, then Notifications, then the app's name, then turn off Allow Notifications. To remove the app, press and hold its icon, then Remove App or Delete.", ar: "«الإعدادات»، ثم «الإشعارات»، ثم اسم التطبيق، وأوقف «السماح بالإشعارات». ولحذف التطبيق، اضغط مطولًا على أيقونته، ثم «إزالة التطبيق» أو «حذف»." } },
          { device: "android", how: { en: "Chrome ⋮ menu, then Settings, Site settings, Notifications, pick the site, then Block. To remove the app, press and hold its icon, then Uninstall or Remove.", ar: "قائمة Chrome ⋮، ثم «الإعدادات»، ثم «إعدادات المواقع»، ثم «الإشعارات»، واختر الموقع، ثم «حظر». ولحذف التطبيق، اضغط مطولًا على أيقونته، ثم «إلغاء التثبيت» أو «إزالة»." } },
          { device: "samsung", how: { en: "≡ menu, then Settings, Sites and downloads, Notifications, then turn the site off. Remove the app by pressing and holding its icon.", ar: "قائمة ≡، ثم «الإعدادات»، ثم «المواقع والتنزيلات»، ثم «الإشعارات»، وأوقف الموقع. احذف التطبيق بالضغط المطول على أيقونته." } },
          { device: "computer", how: { en: "Click the icon at the left end of the address bar, then set Notifications to Block. To remove the installed app, open it, open its menu, then Uninstall.", ar: "اضغط الأيقونة في أول شريط العنوان، واجعل الإشعارات «حظر». ولحذف التطبيق، افتحه، ثم افتح قائمته، ثم «إلغاء التثبيت»." } },
          { device: "mac", how: { en: "Safari, then Settings, Websites, Notifications, then Deny for the site. A Dock app is turned off in System Settings, then Notifications.", ar: "Safari، ثم «الإعدادات»، ثم «المواقع»، ثم «الإشعارات»، وارفض الموقع. وتطبيق Dock يتوقف من «إعدادات النظام»، ثم «الإشعارات»." } },
        ],
        tips: [
          { en: "The app also asks the browser to keep its data when the phone runs low on space. To undo it, clear this site's data in the browser's settings.", ar: "يطلب التطبيق أيضًا من المتصفح الاحتفاظ ببياناته عندما تقل مساحة الهاتف. للتراجع، امسح بيانات الموقع من إعدادات المتصفح.", need: ORDERS },
          { en: "The camera is asked for only when you scan a code on a staff phone.", ar: "لا يُطلب استخدام الكاميرا إلا عند مسح رمز على هاتف موظف.", need: { feature: "waiterScan" } },
          { en: "Photos you add are picked by you each time and are not a lasting permission.", ar: "الصور التي تضيفها تختارها أنت كل مرة، وليست إذنًا دائمًا." },
        ],
      },
    ],
  },
  ...teamDocs,
];
