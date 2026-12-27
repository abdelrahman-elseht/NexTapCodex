// Owns the question before signing out when this phone holds orders nothing else has: it says so and offers the download.
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { SheetTitle } from "@/apps/shared/components/ui/sheet";
import { enCount } from "@/apps/shared/plural";
import { buildOrderCsv, localStamp } from "../order-history/csv";
import { cafeZone } from "../order-history/safety";
import { markExported, prefersShare, saveCsv } from "../order-history/safety";
import { BottomSheet } from "../screens/catalog/sheet-parts";
import type { PhoneOrders } from "./phone-only";
import { stillSignedIn } from "./words";

const words = {
  en: {
    title: "Download your orders first?",
    only: (n: number) => `${enCount(n, "order")} ${n === 1 ? "is" : "are"} saved only on this phone.`,
    maybe: "Some orders on this phone may not be saved anywhere else.",
    all: (n: number) => n === 1 ? "Signing out deletes the order on this phone." : `Signing out deletes all ${n} orders on this phone. The download holds all of them.`,
    download: "Download orders", saved: "Saved. Keep the file somewhere safe.", failed: "That didn't work. Try again.",
    out: "Sign out", anyway: "Sign out without downloading", cancel: "Cancel",
  },
  ar: {
    title: "هل تريد تنزيل طلباتك أولًا؟",
    only: (n: number) => `الطلبات المحفوظة على هذا الهاتف فقط: ${n}.`,
    maybe: "قد لا تكون بعض الطلبات على هذا الهاتف محفوظة في مكان آخر.",
    all: (n: number) => `تسجيل الخروج يحذف كل الطلبات على هذا الهاتف، وعددها ${n}. والتنزيل يشملها كلها.`,
    download: "تنزيل الطلبات", saved: "تم الحفظ. احتفظ بالملف في مكان آمن.", failed: "لم ينجح ذلك. حاول مرة أخرى.",
    out: "تسجيل الخروج", anyway: "تسجيل الخروج دون تنزيل", cancel: "إلغاء",
  },
};

const newest = (orders: PhoneOrders["orders"], pageId: string) => Math.max(...orders.filter((order) => order.pageId === pageId).map((order) => order.receivedAt));

export default function SignOutSheet({ locale, found, onSignOut, onClose }: { locale: "en" | "ar"; found: PhoneOrders; onSignOut: () => Promise<boolean>; onClose: () => void }) {
  const t = words[locale];
  const [state, setState] = useState<"ask" | "saved" | "failed">("ask");
  const [leaving, setLeaving] = useState(false);
  const [stayed, setStayed] = useState(false);
  const download = async () => {
    try {
      // built and handed over in the tap itself: iPhone shares a file only from there
      const file = new File([buildOrderCsv(found.orders, locale)], `orders-${localStamp(Date.now(), cafeZone(found.orders[0]?.pageId ?? "")).slice(0, 10)}.csv`, { type: "text/csv;charset=utf-8" });
      if (!(await saveCsv(file, prefersShare()))) return;
      // every order is in the file, so the download reminder has nothing left to say
      for (const order of found.orders) markExported(order.pageId, newest(found.orders, order.pageId));
      setState("saved");
    } catch { setState("failed"); }
  };
  const out = async () => {
    setLeaving(true); setStayed(false);
    if (!(await onSignOut())) { setStayed(true); setLeaving(false); }
  };
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <div data-testid="sign-out-orders" className="grid max-h-[92dvh] gap-3 overflow-y-auto px-4 pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <SheetTitle className="text-xl font-semibold">{t.title}</SheetTitle>
        <p className="text-base font-semibold">{found.sure ? t.only(found.missing) : t.maybe}</p>
        <p className="text-base">{t.all(found.orders.length)}</p>
        <p aria-live="polite" className={state === "ask" ? "sr-only" : state === "failed" ? "text-sm text-destructive" : "text-sm font-semibold"}>
          {state === "saved" ? t.saved : state === "failed" ? t.failed : ""}
        </p>
        {stayed && <p role="alert" className="text-sm text-destructive">{stillSignedIn[locale]}</p>}
        {state !== "saved" && <Button type="button" size="touch-lg" className="w-full text-base" onClick={() => void download()}>{t.download}</Button>}
        <Button type="button" variant={state === "saved" ? "default" : "secondary"} size="touch-lg" className="w-full text-base" disabled={leaving} onClick={() => void out()}>
          {state === "saved" ? t.out : t.anyway}
        </Button>
        <Button type="button" variant="ghost" size="touch-lg" className="w-full text-base" onClick={onClose}>{t.cancel}</Button>
      </div>
    </BottomSheet>
  );
}
