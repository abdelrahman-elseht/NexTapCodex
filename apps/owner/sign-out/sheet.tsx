// Owns the question before signing out when this phone holds orders nothing else has: it says so and offers the download.
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { SheetTitle } from "@/apps/shared/components/ui/sheet";
import { enCount } from "@/apps/shared/plural";
import { buildOrderCsv, localStamp } from "../order-history/csv";
import { prefersShare, saveCsv } from "../order-history/safety";
import { BottomSheet } from "../screens/catalog/sheet-parts";
import type { PhoneOnly } from "./phone-only";

const words = {
  en: {
    title: "Download these orders first?",
    only: (n: number) => `${enCount(n, "order")} ${n === 1 ? "is" : "are"} saved only on this phone. Signing out deletes ${n === 1 ? "it" : "them"}.`,
    unchecked: (n: number) => `We couldn't check your account. ${enCount(n, "order")} on this phone may not be saved anywhere else. Signing out deletes ${n === 1 ? "it" : "them"}.`,
    download: "Download orders", saved: "Saved. Keep the file somewhere safe.", failed: "That didn't work. Try again.",
    out: "Sign out", anyway: "Sign out without downloading", cancel: "Cancel",
  },
  ar: {
    title: "هل تريد تنزيل هذه الطلبات أولًا؟",
    only: (n: number) => `الطلبات المحفوظة على هذا الهاتف فقط: ${n}. تسجيل الخروج يحذفها.`,
    unchecked: (n: number) => `تعذّر التحقق من حسابك. الطلبات على هذا الهاتف: ${n}، وقد لا تكون محفوظة في مكان آخر. تسجيل الخروج يحذفها.`,
    download: "تنزيل الطلبات", saved: "تم الحفظ. احتفظ بالملف في مكان آمن.", failed: "لم ينجح ذلك. حاول مرة أخرى.",
    out: "تسجيل الخروج", anyway: "تسجيل الخروج دون تنزيل", cancel: "إلغاء",
  },
};

export default function SignOutSheet({ locale, found, onSignOut, onClose }: { locale: "en" | "ar"; found: PhoneOnly; onSignOut: () => Promise<void>; onClose: () => void }) {
  const t = words[locale];
  const [state, setState] = useState<"ask" | "saved" | "failed">("ask");
  const [leaving, setLeaving] = useState(false);
  const download = async () => {
    try {
      // built and handed over in the tap itself: iPhone shares a file only from there
      const file = new File([buildOrderCsv(found.orders, locale)], `orders-${localStamp(Date.now()).slice(0, 10)}.csv`, { type: "text/csv;charset=utf-8" });
      if (await saveCsv(file, prefersShare())) setState("saved");
    } catch { setState("failed"); }
  };
  const out = () => { setLeaving(true); void onSignOut(); };
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <div data-testid="sign-out-orders" className="grid max-h-[92dvh] gap-3 overflow-y-auto px-4 pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <SheetTitle className="text-xl font-semibold">{t.title}</SheetTitle>
        <p className="text-base">{found.checked ? t.only(found.orders.length) : t.unchecked(found.orders.length)}</p>
        <p aria-live="polite" className={state === "ask" ? "sr-only" : state === "failed" ? "text-sm text-destructive" : "text-sm font-semibold"}>
          {state === "saved" ? t.saved : state === "failed" ? t.failed : ""}
        </p>
        {state !== "saved" && <Button type="button" size="touch-lg" className="w-full text-base" onClick={() => void download()}>{t.download}</Button>}
        <Button type="button" variant={state === "saved" ? "default" : "secondary"} size="touch-lg" className="w-full text-base" disabled={leaving} onClick={out}>
          {state === "saved" ? t.out : t.anyway}
        </Button>
        <Button type="button" variant="ghost" size="touch-lg" className="w-full text-base" onClick={onClose}>{t.cancel}</Button>
      </div>
    </BottomSheet>
  );
}
