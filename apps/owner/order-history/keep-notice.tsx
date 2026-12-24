// The always-visible note on Order history: these orders live only on this device, how they can be lost on the device
// and browser in use (iPhone, Android, computer), what the device said about keeping them and how to undo that, and a
// warning in an iPhone browser tab. Words only; the answers come from safety.ts. Keep in step with help/topics/docs-orders.ts.
import type { KeepAnswer, WhereOpen } from "./safety";

type Locale = "en" | "ar";
export type NoticeText = { warning: string | null; title: string; body: string; keep: string | null };

const en = (where: WhereOpen | null, keep: KeepAnswer | null): NoticeText => {
  const device = where?.device === "computer" ? "computer" : "phone";
  const b = where?.browser ?? "the browser";
  const loss = !where
    ? "They can be lost if the app or the browser's website data is deleted, or the device runs very low on space. Another device, browser or web address has its own list."
    : where.device === "iphone" && where.installed
      ? "They can be lost if the NexTap app is removed from the Home Screen, its website data is cleared in Settings, or the phone runs very low on space. The app and a browser tab keep separate lists, and another phone or web address has its own."
      : where.device === "iphone"
        ? `They can be lost if ${b}'s website data is cleared or the phone runs very low on space, and the iPhone can delete a website's data after about a week without opening it. Another phone or web address has its own list.`
        : where.device === "android"
          ? `They can be lost if ${b}'s site data or storage is cleared, or the phone runs very low on space. The installed NexTap app and a ${b} tab share one list, but another browser, phone or web address has its own.`
          : `They can be lost if ${b}'s site data or cookies are cleared. A private window keeps nothing after it closes, and another browser, profile, computer or web address has its own list.`;
  const undo = !where ? "clearing this site's data in the browser"
    : where.device === "iphone" && where.installed ? "removing the app from the Home Screen"
      : where.device === "iphone" ? `clearing this site in ${b}'s website data settings`
        : where.device === "android" ? `clearing this site's data in ${b}'s site settings`
          : "clearing this site's data in the site settings next to the address bar";
  const keepLine = keep === "kept" ? `This ${device} agreed to keep them when space runs low. You can undo that by ${undo}, which also deletes the orders here, so download them first.`
    : keep === "not_kept" ? `This ${device} didn't promise to keep them when space runs low, so download often.`
      : keep === "unsupported" ? "This browser can't promise to keep them when space runs low, so download often." : null;
  return {
    warning: where?.device === "iphone" && !where.installed
      ? `You opened this in a ${b} tab. The pager saves orders in the NexTap app on your Home Screen, so open it from there to see and download them.` : null,
    title: `Saved only on this ${device}`,
    body: `These orders are not on NexTap's server. ${loss} Download the CSV regularly, for example every day.`,
    keep: keepLine,
  };
};

const ar = (where: WhereOpen | null, keep: KeepAnswer | null): NoticeText => {
  const device = where?.device === "computer" ? "الكمبيوتر" : "الهاتف";
  const b = where?.browser ?? "المتصفح";
  const loss = !where
    ? "قد تُفقد إذا حُذف التطبيق أو مُسحت بيانات المواقع من المتصفح، أو امتلأت مساحة الجهاز تقريبًا. أي جهاز أو متصفح أو عنوان آخر له قائمته الخاصة."
    : where.device === "iphone" && where.installed
      ? "قد تُفقد إذا حُذف تطبيق NexTap من الشاشة الرئيسية، أو مُسحت بيانات مواقعه من الإعدادات، أو امتلأت مساحة الهاتف تقريبًا. التطبيق وتبويب المتصفح لكلٍ منهما قائمة منفصلة، وأي هاتف أو عنوان آخر له قائمته الخاصة."
      : where.device === "iphone"
        ? `قد تُفقد إذا مُسحت بيانات مواقع ${b} أو امتلأت مساحة الهاتف تقريبًا، وقد يحذف الآيفون بيانات موقع لم يُفتح لمدة أسبوع تقريبًا. أي هاتف أو عنوان آخر له قائمته الخاصة.`
        : where.device === "android"
          ? `قد تُفقد إذا مُسحت بيانات المواقع أو مساحة التخزين في ${b}، أو امتلأت مساحة الهاتف تقريبًا. تطبيق NexTap المثبّت وتبويب ${b} يتشاركان قائمة واحدة، لكن أي متصفح أو هاتف أو عنوان آخر له قائمته الخاصة.`
          : `قد تُفقد إذا مُسحت بيانات المواقع أو ملفات تعريف الارتباط في ${b}. النافذة الخاصة لا تحتفظ بشيء بعد إغلاقها، وأي متصفح أو ملف شخصي أو كمبيوتر أو عنوان آخر له قائمته الخاصة.`;
  const undo = !where ? "مسح بيانات هذا الموقع من المتصفح"
    : where.device === "iphone" && where.installed ? "حذف التطبيق من الشاشة الرئيسية"
      : where.device === "iphone" ? `مسح هذا الموقع من إعدادات بيانات المواقع في ${b}`
        : where.device === "android" ? `مسح بيانات هذا الموقع من إعدادات المواقع في ${b}`
          : "مسح بيانات هذا الموقع من إعدادات الموقع بجانب شريط العنوان";
  const keepLine = keep === "kept" ? `وافق هذا ${device} على الاحتفاظ بها عندما تقل المساحة. للتراجع عن ذلك: ${undo}، وهذا يحذف الطلبات هنا أيضًا، فنزّلها أولًا.`
    : keep === "not_kept" ? `لم يَعِد هذا ${device} بالاحتفاظ بها عندما تقل المساحة، لذا نزّلها كثيرًا.`
      : keep === "unsupported" ? "هذا المتصفح لا يستطيع أن يَعِد بالاحتفاظ بها عندما تقل المساحة، لذا نزّلها كثيرًا." : null;
  return {
    warning: where?.device === "iphone" && !where.installed
      ? `فتحت هذه الصفحة في تبويب ${b}. الاستدعاء يحفظ الطلبات في تطبيق NexTap على الشاشة الرئيسية، فافتحه من هناك لتراها وتنزّلها.` : null,
    title: `محفوظة على هذا ${device} فقط`,
    body: `هذه الطلبات غير موجودة على خادم NexTap. ${loss} نزّل ملف CSV بانتظام، مثلًا كل يوم.`,
    keep: keepLine,
  };
};

export const noticeText = (locale: Locale, where: WhereOpen | null, keep: KeepAnswer | null) => (locale === "ar" ? ar : en)(where, keep);

export function KeepNotice({ locale, keep, lastExport, where }: { locale: Locale; keep: KeepAnswer | null; lastExport: string | null; where: WhereOpen | null }) {
  const t = noticeText(locale, where, keep);
  const computer = where?.device === "computer";
  const last = locale === "ar"
    ? (lastExport ? `آخر تنزيل على هذا ${computer ? "الكمبيوتر" : "الهاتف"}: ${lastExport}.` : `لم يتم التنزيل على هذا ${computer ? "الكمبيوتر" : "الهاتف"} بعد.`)
    : (lastExport ? `Last downloaded on this ${computer ? "computer" : "phone"}: ${lastExport}.` : `Not downloaded on this ${computer ? "computer" : "phone"} yet.`);
  return (
    <section data-help="tour.orders.kept" aria-labelledby="keep-notice-title" className="mb-4 grid gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      {t.warning && <p role="alert" className="font-medium">{t.warning}</p>}
      <h2 id="keep-notice-title" className="font-semibold">{t.title}</h2>
      <p>{t.body}</p>
      <p className="text-xs">{last}{t.keep ? ` ${t.keep}` : ""}</p>
    </section>
  );
}
