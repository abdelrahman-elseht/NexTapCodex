// Owns cashier mode's "How stamps work" note: what to check before a stamp and how to put a mistake right, so staff never
// need to ask. Plain text in a closed <details> (no request, nothing loaded until the cashier screen is open). Excludes
// the rules themselves (the Worker's domain/loyalty.ts: UNDO_MINUTES, the gap between stamps, the daily cap).
const UNDO_MINUTES = 10; // domain/loyalty.ts UNDO_MINUTES

export function StampHelp({ ar, cooldownMinutes }: { ar: boolean; cooldownMinutes: number }) {
  const lines = ar ? [
    "اختم فقط إذا كان الرقم هو نفسه رقم محادثة الضيف على واتساب، أو أراك الضيف رقمه.",
    `ختم خاطئ؟ اضغط "إلغاء آخر ختم" خلال ${UNDO_MINUTES} دقائق. بعد ذلك لا يمكن إلغاؤه هنا، فأخبر المالك.`,
    cooldownMinutes > 0 ? `ختم واحد لكل ضيف كل ${cooldownMinutes} دقيقة، والضغط مرتين يعطي ختمًا واحدًا.` : "الضغط مرتين يعطي ختمًا واحدًا.",
    "لا يوجد اتصال؟ اضغط مرة أخرى عند عودته، وسيحصل الضيف على ختم واحد فقط.",
    "الأختام محفوظة على خادم NexTap، وليست على هذا الهاتف ولا هاتف الضيف. مسح أي هاتف لا يضيع شيئًا.",
    "الهدية: اضغط \"سلّم\" عندما يطلبها الضيف، وستطلب منك التأكيد أولًا.",
  ] : [
    "Stamp only when the number matches the guest's WhatsApp chat, or the guest shows you their number.",
    `Wrong stamp? Tap "Undo last stamp" within ${UNDO_MINUTES} minutes. After that it can't be undone here, so tell the owner.`,
    cooldownMinutes > 0 ? `One stamp per guest every ${cooldownMinutes} minutes, and a double tap gives one stamp.` : "A double tap gives one stamp.",
    "No connection? Tap again when it's back. The guest still gets one stamp.",
    "Stamps are kept on NexTap's server, not on this phone or the guest's. Clearing any phone loses nothing.",
    "Free item: tap Give when the guest asks for it. It asks you to confirm first.",
  ];
  return (
    <details className="rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">{ar ? "كيف تعمل الأختام" : "How stamps work"}</summary>
      <ul className="mt-2 grid list-disc gap-1.5 ps-5 text-muted-foreground">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
    </details>
  );
}
