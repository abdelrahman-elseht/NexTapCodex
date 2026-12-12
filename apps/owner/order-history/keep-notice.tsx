// The always-visible note on Order history: these orders live only on this phone, how they can be lost, and what this
// phone said about keeping them. Presentation only; the answers come from safety.ts.
import type { KeepAnswer } from "./safety";

const words = {
  en: {
    title: "Saved only on this phone",
    body: "These orders are not on NexTap's server. They can be lost if the NexTap app is removed from the Home Screen, Safari's website data is cleared, or the phone runs out of space. Another phone, browser or web address has its own list. Download the CSV regularly, for example every day.",
    keep: { kept: "This phone agreed to keep them when space runs low.", not_kept: "This phone didn't promise to keep them when space runs low, so download often.",
      unsupported: "This browser can't promise to keep them when space runs low, so download often." } as Record<KeepAnswer, string>,
    last: (date: string) => `Last downloaded on this phone: ${date}.`, never: "Not downloaded on this phone yet.",
    safari: "You opened this in a Safari tab. The pager saves orders in the NexTap app on your Home Screen, so open it from there to see them and download them.",
  },
  ar: {
    title: "محفوظة على هذا الهاتف فقط",
    body: "هذه الطلبات غير موجودة على خادم NexTap. قد تُفقد إذا حُذف تطبيق NexTap من الشاشة الرئيسية، أو مُسحت بيانات مواقع Safari، أو امتلأت مساحة الهاتف. أي هاتف أو متصفح أو عنوان آخر له قائمته الخاصة. نزّل ملف CSV بانتظام، مثلًا كل يوم.",
    keep: { kept: "وافق هذا الهاتف على الاحتفاظ بها عندما تقل المساحة.", not_kept: "لم يَعِد هذا الهاتف بالاحتفاظ بها عندما تقل المساحة، لذا نزّلها كثيرًا.",
      unsupported: "هذا المتصفح لا يستطيع أن يَعِد بالاحتفاظ بها عندما تقل المساحة، لذا نزّلها كثيرًا." } as Record<KeepAnswer, string>,
    last: (date: string) => `آخر تنزيل على هذا الهاتف: ${date}.`, never: "لم يتم التنزيل على هذا الهاتف بعد.",
    safari: "فتحت هذه الصفحة في تبويب Safari. الاستدعاء يحفظ الطلبات في تطبيق NexTap على الشاشة الرئيسية، فافتحه من هناك لتراها وتنزّلها.",
  },
};

export function KeepNotice({ locale, keep, lastExport, safariTab }: { locale: "en" | "ar"; keep: KeepAnswer | null; lastExport: string | null; safariTab: boolean }) {
  const t = words[locale];
  return (
    <section aria-labelledby="keep-notice-title" className="mb-4 grid gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      {safariTab && <p role="alert" className="font-medium">{t.safari}</p>}
      <h2 id="keep-notice-title" className="font-semibold">{t.title}</h2>
      <p>{t.body}</p>
      <p className="text-xs">{lastExport ? t.last(lastExport) : t.never}{keep ? ` ${t.keep[keep]}` : ""}</p>
    </section>
  );
}
