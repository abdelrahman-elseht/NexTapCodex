// The in-app reminder to download this device's orders: a small bar, at most once a day, while orders wait that were
// never downloaded, on a plan with downloads (Pro). Loaded by workspace.tsx after first paint on pager pages only; nothing is sent anywhere.
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { lockedTier, readPlanFeatures } from "../plan-features";
import type { KeptOrder } from "./store";
import { Button } from "@/apps/shared/components/ui/button";
import { countKeptSince, listKeptOrders } from "./store";
import { buildOrderCsv, localStamp } from "./csv";
import { cafeZone, whereOpenSafe, dismissReminder, lastExportAt, markExported, prefersShare, reminderDue, remindedToday, saveCsv } from "./safety";
import { arCount, enCount } from "@/apps/shared/plural";

const words = {
  en: { body: (n: number, device: string) => `${enCount(n, "order")} on this ${device} ${n === 1 ? "isn't" : "aren't"} downloaded yet.`,
    save: "Download orders", later: "Later", done: "Saved. Keep the file somewhere safe." },
  ar: { body: (n: number, device: string) => `لم يتم تنزيل ${arCount(n, ["طلب واحد", "طلبين", "طلبات", "طلبًا"])} على هذا ${device} بعد.`,
    save: "تنزيل الطلبات", later: "لاحقًا", done: "تم الحفظ. احتفظ بالملف في مكان آمن." },
};

export default function ExportReminder({ pageId, locale }: { pageId: string; locale: "en" | "ar" }) {
  // The orders are read before the tap: iPhone shares a file only straight from a tap, not after waiting on storage.
  const [waiting, setWaiting] = useState<KeptOrder[]>([]);
  const [saved, setSaved] = useState(false);
  const { businessId = "" } = useParams();
  useEffect(() => {
    setWaiting([]); setSaved(false);
    if (remindedToday(pageId)) return;
    let live = true;
    const since = lastExportAt(pageId);
    // the app has read the plan by now; one it could not read shows no reminder
    readPlanFeatures(businessId)
      .then((plan) => plan && lockedTier(plan, "fullSales") === null ? countKeptSince(pageId, since ?? 0) : 0)
      .then((count) => (live && reminderDue(count, since, remindedToday(pageId)) ? listKeptOrders(pageId) : []))
      .then((rows) => { if (live) setWaiting(rows.filter((order) => order.receivedAt > (since ?? 0))); }, () => undefined);
    return () => { live = false; };
  }, [businessId, pageId]);
  if (!waiting.length && !saved) return null;
  const t = words[locale];
  const computer = whereOpenSafe()?.device === "computer";
  const device = locale === "ar" ? (computer ? "الكمبيوتر" : "الهاتف") : (computer ? "computer" : "phone");
  const later = () => { dismissReminder(pageId); setWaiting([]); };
  const save = async () => {
    const now = Date.now();
    const file = new File([buildOrderCsv(waiting, locale)], `orders-${localStamp(now, cafeZone(pageId)).slice(0, 10)}.csv`, { type: "text/csv;charset=utf-8" });
    if (!(await saveCsv(file, prefersShare()))) return;
    // Up to the newest order in the file, so an order that came while the bar was open waits for the next download.
    markExported(pageId, waiting.reduce((newest, order) => Math.max(newest, order.receivedAt), 0));
    dismissReminder(pageId, now);
    setWaiting([]); setSaved(true);
  };
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <p className="min-w-0 flex-1">{saved ? t.done : t.body(waiting.length, device)}</p>
      {saved ? <Button type="button" size="sm" variant="ghost" onClick={() => setSaved(false)}>{locale === "ar" ? "إغلاق" : "Close"}</Button> : (
        <div className="flex gap-2">
          <Button type="button" size="sm" onClick={() => void save()}>{t.save}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={later}>{t.later}</Button>
        </div>
      )}
    </div>
  );
}
