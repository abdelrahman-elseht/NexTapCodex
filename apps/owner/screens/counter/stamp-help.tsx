// Owns cashier mode's "How stamps work" note: what to check before a stamp and how to put a mistake right, so staff never
// need to ask. Plain text in a closed <details> (no request, nothing loaded until the cashier screen is open). Excludes
// the rules themselves (the Worker's domain/loyalty.ts: the owner's undo minutes, the gap between stamps, the daily cap).

import { arMinutes } from "@/workers/phase1-foundation/src/domain/arabic-minutes";

/** A wait in the largest whole unit: 2 days, 3 hours, 45 minutes. */
export function waitText(minutes: number, ar: boolean): string {
  const [n, en, arabic, arabicFew] = minutes % 1440 === 0 ? [minutes / 1440, "days", "يوم", "أيام"]
    : minutes % 60 === 0 ? [minutes / 60, "hours", "ساعة", "ساعات"] : [minutes, "minutes", "دقيقة", "دقائق"];
  if (ar && en === "minutes") return arMinutes(n);
  // Arabic counts 3 to 10 take the plural (10 دقائق), others the singular (30 دقيقة)
  return ar ? `${n} ${n >= 3 && n <= 10 ? arabicFew : arabic}` : `${n} ${n === 1 ? en.slice(0, -1) : en}`;
}

export function StampHelp({ ar, cooldownMinutes, undoMinutes, inTour = true }: { ar: boolean; cooldownMinutes: number; undoMinutes: number;
  /** Not a part of the page tour under a customer's card, which has enough parts of its own. */ inTour?: boolean }) {
  const lines = ar ? [
    "تأكيد الطلب يضيف الختم بنفسه عندما يكون للطلب رقم. وإلغاء الختم بجانبه، والطلب يظل مؤكدًا.",
    "اختم فقط إذا كان الرقم هو نفسه رقم محادثة العميل على واتساب، أو أراك العميل رقمه.",
    `ختم خاطئ؟ اضغط "إلغاء آخر ختم" خلال ${waitText(undoMinutes, true)}. بعد ذلك لا يمكن إلغاؤه هنا، فأخبر المالك.`,
    cooldownMinutes > 0 ? `ختم واحد لكل عميل كل ${waitText(cooldownMinutes, true)}، والضغط مرتين يعطي ختمًا واحدًا.` : "الضغط مرتين يعطي ختمًا واحدًا.",
    "لا يوجد اتصال؟ اضغط مرة أخرى عند عودته، وسيحصل العميل على ختم واحد فقط.",
    "الأختام محفوظة على خادم NexTap، وليست على هذا الهاتف ولا هاتف العميل. مسح أي هاتف لا يضيع شيئًا.",
    "الهدية: امسح الكود على هاتف العميل ثم اضغط \"سلّم\"، أو يسلّمها المدير برقم الهاتف. في طلب: اضغط \"استخدم\" بجانب \"لديه هدية\".",
  ] : [
    "Confirm order adds the stamp by itself when the order has a number. Undo stamp is beside it, and the order stays confirmed.",
    "Stamp only when the number matches the customer's WhatsApp chat, or the customer shows you their number.",
    `Wrong stamp? Tap "Undo last stamp" within ${waitText(undoMinutes, false)}. After that it can't be undone here, so tell the owner.`,
    cooldownMinutes > 0 ? `One stamp per customer every ${waitText(cooldownMinutes, false)}, and a double tap gives one stamp.` : "A double tap gives one stamp.",
    "No connection? Tap again when it's back. The customer still gets one stamp.",
    "Stamps are kept on NexTap's server, not on this phone or the customer's. Clearing any phone loses nothing.",
    "Free item: scan the code on the customer's phone, then tap Give. A manager can also give it by the number. On an order, tap Use beside \"Has a gift\".",
  ];
  return (
    <details className="border-b text-sm">
      <summary data-help={inTour ? "tour.counter.stamps.how" : undefined} className="min-h-12 cursor-pointer content-center text-base font-medium">{ar ? "كيف تعمل الأختام" : "How stamps work"}</summary>
      <ul className="grid list-disc gap-1.5 ps-5 pb-3 text-muted-foreground">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
    </details>
  );
}
