// Sharing, Wi-Fi, planned changes, people, the page link, the Home Screen and turning things off.
import type { HelpDoc } from "../types";
import { ORDERS } from "./needs";

export const businessDocs: HelpDoc[] = [
  {
    id: "install", screen: "overview",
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
        title: { en: "Leave cashier mode: tap Leave cashier mode and type a manager PIN", ar: "عشان تخرج من وضع الكاشير: دوس «الخروج من وضع الكاشير» واكتب رقم المدير" },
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
  {
    id: "share", screen: "share",
    title: { en: "Share your page and QR code", ar: "شارك صفحتك ورمز QR" },
    job: { en: "print my QR code", ar: "أطبع كود QR" },
    words: { en: "share link qr code print table send copy download branch", ar: "مشاركة لينك رابط كيو ار كود باركود طباعة اطبع طاولة ابعت نسخ فرع" },
    steps: [
      { shot: { screen: "overview", ring: "nav.share" }, title: { en: "Open Share & QR code", ar: "افتح «المشاركة ورمز QR»" } },
      {
        shot: { screen: "share", ring: "share.actions" },
        title: { en: "Tap Share to send it, or Print QR for the tables", ar: "دوس «مشاركة» تبعتها، أو «طباعة QR» للطاولات" },
        tips: [{ en: "Each branch has its own link and QR code. Print the right one for each branch.", ar: "كل فرع ليه لينك وكود. اطبع الكود الصح لكل فرع." }],
      },
    ],
  },
  {
    id: "wifi", screen: "wifi",
    title: { en: "Share your guest Wi-Fi", ar: "شارك واي فاي العملاء" },
    job: { en: "set up guest Wi-Fi", ar: "أظبط واي فاي العملاء" },
    words: { en: "wifi wi-fi internet network password visitor form details", ar: "واي فاي انترنت نت شبكة باسورد كلمة السر بيانات الزوار العملاء الزباين الضيوف" },
    steps: [
      { shot: { screen: "overview", ring: "nav.wifi" }, title: { en: "Open Wi-Fi setup", ar: "افتح «إعداد Wi-Fi»" } },
      { shot: { screen: "wifi", ring: "wifi.network" }, title: { en: "Type the network name and password, or turn on Open network (no password)", ar: "اكتب اسم الشبكة وكلمة المرور، أو شغّل «شبكة مفتوحة (بلا كلمة مرور)»" } },
      {
        shot: { screen: "wifi", ring: "wifi.ask" },
        title: { en: "To ask visitors for details, turn on Ask visitors for details and tap Add field", ar: "عشان تطلب بيانات الزوار، شغّل «طلب بيانات الزوار» ودوس «إضافة حقل»" },
        careful: [{ en: "Visitor details are deleted after the days you choose in Keep visitor data, from 1 to 7.", ar: "بيانات الزوار بتتمسح بعد الأيام اللي تختارها في «الاحتفاظ ببيانات الزوار»، من ١ لـ ٧." }],
        tips: [{ en: "People who fill in the form appear in Wi-Fi sign-ups.", ar: "اللي بيملا الفورم بيظهر في «تسجيلات الواي فاي»." }],
      },
      { shot: { screen: "wifi", ring: "editor.done" }, title: { en: "Tap Done, then open Pages and tap Publish", ar: "دوس «تم»، وبعدين افتح «الصفحات» ودوس «نشر»" }, line: { en: "Guests see the change after publishing.", ar: "العملاء بيشوفوا التغيير بعد النشر." } },
    ],
  },
  {
    id: "planned-changes", screen: "schedules",
    title: { en: "Plan a change ahead of time", ar: "جهّز تغيير قبل ميعاده" },
    job: { en: "plan a change ahead of time", ar: "أجهّز تغيير قبل ميعاده" },
    words: { en: "schedule plan later date time holiday closed announcement ramadan hours", ar: "جدولة ميعاد بعدين تاريخ وقت اجازة مقفول اعلان رمضان مواعيد" },
    steps: [
      { shot: { screen: "overview", ring: "nav.schedules" }, title: { en: "Open Planned changes", ar: "افتح «تغييرات مجدولة»" } },
      { shot: { screen: "schedules", ring: "schedules.new" }, title: { en: "Tap New schedule and choose what changes", ar: "دوس «جدول جديد» واختار إيه اللي هيتغير" } },
      { title: { en: "Pick when it starts and when it ends", ar: "اختار يبدأ إمتى ويخلص إمتى" } },
      {
        title: { en: "Tap Publish schedule", ar: "دوس «نشر الجدول»" },
        line: { en: "It goes live on its own, up to 5 minutes after that time.", ar: "بيظهر لوحده، وممكن يتأخر لحد ٥ دقايق عن ميعاده." },
        tips: [{ en: "Save draft keeps it without publishing. Cancel schedule takes it off the live page.", ar: "«حفظ المسودة» بيحفظه من غير نشر. «إلغاء الجدول» بيشيله من الصفحة المنشورة." }],
      },
    ],
  },
  {
    id: "people", screen: "collaborators", need: { owner: true },
    title: { en: "Invite someone to help", ar: "ادعي حد يساعدك" },
    job: { en: "invite someone to help", ar: "أدعي حد يساعدني" },
    words: { en: "invite team member employee access permission email collaborator", ar: "دعوة فريق موظف صلاحيات ايميل بريد مساعد شريك" },
    steps: [
      { shot: { screen: "overview", ring: "nav.collaborators" }, title: { en: "Open People & access", ar: "افتح «الأشخاص والصلاحيات»" } },
      {
        shot: { screen: "collaborators", ring: "collaborators.invite" },
        title: { en: "Type their email address and tap Send invitation", ar: "اكتب الإيميل ودوس «إرسال الدعوة»" },
        tips: [{ en: "If the email did not arrive, tap Resend. Tap Revoke to cancel an invitation.", ar: "لو الإيميل موصلش، دوس «إعادة الإرسال». و«إلغاء» بيلغي الدعوة." }],
      },
      {
        title: { en: "After they accept, tick what they can do, then tap Save page access", ar: "بعد ما يقبل، علّم على اللي يقدر يعمله، ودوس «حفظ صلاحيات الصفحة»" },
        careful: [{ en: "Always tick See this page.", ar: "لازم تعلّم على «رؤية هذه الصفحة»." }],
        tips: [{ en: "Change loyalty stamps and fix a guest's count also needs Edit the page.", ar: "«تعديل أختام الولاء وتصحيح أختام عميل» محتاج كمان «تعديل الصفحة».", need: { feature: "loyalty" } }],
      },
    ],
  },
  {
    id: "page-link", screen: "requests",
    title: { en: "Change your page link", ar: "غيّر لينك صفحتك" },
    job: { en: "change my page link", ar: "أغيّر لينك صفحتي" },
    words: { en: "link url address name slug new request qr", ar: "لينك رابط عنوان اسم جديد طلب تغيير" },
    steps: [
      { shot: { screen: "overview", ring: "nav.requests" }, title: { en: "Open Change page link", ar: "افتح «تغيير رابط الصفحة»" } },
      {
        shot: { screen: "requests", ring: "requests.send" },
        title: { en: "Type the new link name and the reason, then tap Send request", ar: "اكتب اسم الرابط الجديد والسبب، ودوس «إرسال الطلب»" },
        careful: [{ en: "Your current link keeps working until NexTap approves the new one. Print new QR codes after it changes.", ar: "اللينك الحالي بيفضل شغال لحد ما NexTap توافق على الجديد. اطبع أكواد QR جديدة بعد ما يتغير." }],
      },
    ],
  },
];
