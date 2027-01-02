// The cashier's More page: stop orders (its state on the row), sold out today (its own page), alerts and the ring, language, help, changing the cashier
// and leaving cashier mode. One row each, divided by thin lines.
import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { ringCopy } from "../../counter-ring/copy";
import { CounterRingButton } from "../../counter-ring/ring-button";
import { useCounterRing } from "../../counter-ring/store";
import { OrderStopsCard } from "../../order-stops/order-stops-card";
import { counterStopsSource } from "../../order-stops/sources";
import { typeName } from "../../order-stops/texts";
import { Button } from "@/apps/shared/components/ui/button";
import { arCount, enCount } from "@/apps/shared/plural";
import { cn } from "@/apps/shared/utils";
import type { Anchor } from "../../help/anchors";
import { SoldOutPage } from "./sold-out-page";
import type { Alerts } from "./use-alerts";
import type { SoldOut } from "./use-sold-out";
import type { Stops } from "./use-stops";

function Row({ label, detail, onPress, open, testId, danger, help }: { label: string; detail?: ReactNode; onPress: () => void; open?: boolean; testId: string; danger?: boolean; help?: Anchor }) {
  return (
    <button type="button" data-testid={testId} data-help={help} aria-expanded={open} onClick={onPress}
      className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="min-w-0 text-base font-medium">{label}</span>
      <span className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
        <span className={cn("min-w-0 text-end break-words", danger && "font-medium text-destructive")}>{detail}</span>
        {open ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />}
      </span>
    </button>
  );
}

export type MoreSection = "stops" | "alerts" | "sold-out";

export function MorePage({ ar, base, name, alerts, turnOn, stops, open, onOpen, setLocale, onHelp, onSignOut, onLeave, onSignedOut, soldOut }: {
  ar: boolean; base: string; name: string; alerts: Alerts; turnOn: () => Promise<void>; stops: Stops;
  /** The section unfolded; kept above so a line on Orders can open it. */ open: MoreSection | null; onOpen: (section: MoreSection | null) => void;
  soldOut: SoldOut;
  setLocale: (value: "en" | "ar") => void; onHelp: () => void; onSignOut: () => Promise<void>; onLeave: () => void; onSignedOut: () => void;
}) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const ring = useCounterRing();
  const [leavingSession, setLeavingSession] = useState(false);
  const off = alerts === "off" || alerts === "failed" || alerts === "blocked" || alerts === "ios";
  const stopped = stops.stopped.map((line) => typeName(line.type, ar ? "ar" : "en", stops.answer!.booking)).join(ar ? "، " : ", ");
  const toggle = (section: MoreSection) => onOpen(open === section ? null : section);
  // the row above the card says what the card just changed, with no second request
  const source = counterStopsSource(base, onSignedOut);
  const stopsSource = { ...source, change: async (change: Parameters<typeof source.change>[0]) => {
    const reply = await source.change(change);
    if ("data" in reply) stops.update(reply.data);
    return reply;
  } };
  if (open === "sold-out") return <SoldOutPage ar={ar} soldOut={soldOut} onBack={() => onOpen(null)} />;
  return (
    <div className="grid gap-2" data-testid="cashier-more">
    <h1 className="text-2xl font-bold">{tr("More", "المزيد")}</h1>
    <div className="grid divide-y border-t">
      {stops.shown && (
        <section>
          <div data-help={stops.publishFirst ? "tour.counter.more.unpublished" : "tour.counter.more.stops"}>
          <Row testId="more-stops" label={tr("Stop orders", "إيقاف الطلبات")} open={open === "stops"} onPress={() => toggle("stops")} danger={Boolean(stopped)}
            detail={stops.publishFirst ? tr("Not published", "الصفحة غير منشورة") : stopped ? tr(`Stopped: ${stopped}`, `متوقف: ${stopped}`) : tr("All open", "كلها مفتوحة")} />
          </div>
          {open === "stops" && <div className="pb-3"><OrderStopsCard locale={ar ? "ar" : "en"} source={stopsSource} /></div>}
        </section>
      )}
      <Row testId="more-sold-out" help="counter.sold-out" label={tr("Sold out today", "نفد اليوم")} onPress={() => { onOpen("sold-out"); window.scrollTo?.(0, 0); }}
        detail={soldOut.count ? (ar ? arCount(soldOut.count, ["صنف واحد", "صنفان", "أصناف", "صنفًا"]) : enCount(soldOut.count, "item")) : undefined} />
      <section>
        <Row testId="more-alerts" help="tour.counter.more.alerts" label={tr("Alerts and ring", "التنبيهات والرنين")} open={open === "alerts"} onPress={() => toggle("alerts")} danger={off || !ring.wanted}
          detail={off ? tr("Alerts off", "التنبيهات متوقفة") : ring.wanted ? tr("Ring on", "الرنين يعمل") : tr("Ring off", "الرنين متوقف")} />
        {open === "alerts" && (
          <div className="grid justify-items-start gap-3 pb-4 text-sm" data-testid="alerts-section">
            {alerts === "on" && <p>{tr("Order alerts are on for this phone.", "تنبيهات الطلبات تعمل على هذا الهاتف.")}</p>}
            {alerts === "none" && <p>{tr("This browser cannot show order alerts. Keep this screen open to hear the ring.", "هذا المتصفح لا يعرض تنبيهات الطلبات. اترك هذه الشاشة مفتوحة لتسمع الرنين.")}</p>}
            {(alerts === "off" || alerts === "failed") && <>
              <p>{alerts === "failed" ? tr("Order alerts are off on this phone.", "تنبيهات الطلبات متوقفة على هذا الهاتف.") : tr("Alerts tell this phone about new orders. Without them, orders may not ring or show here.", "التنبيهات تُبلغ هذا الهاتف بالطلبات الجديدة، ومن دونها قد لا يرن ولا تظهر هنا.")}</p>
              <Button type="button" size="touch" data-help="counter.alerts" onClick={() => void turnOn()}>{tr("Turn on alerts", "تشغيل التنبيهات")}</Button>
            </>}
            {alerts === "blocked" && <p data-help="counter.blocked">{tr("Notifications are blocked. Allow them in the browser's settings for this site, then reload this page.",
              "الإشعارات محظورة. اسمح بها من إعدادات المتصفح لهذا الموقع، ثم أعد تحميل الصفحة.")}</p>}
            {alerts === "ios" && <p data-help="counter.ios">{tr("On iPhone, alerts need the app on the Home Screen: tap Share, then Add to Home Screen, and open it from there.",
              "على آيفون تحتاج التنبيهات إلى إضافة التطبيق إلى الشاشة الرئيسية: اضغط مشاركة، ثم إضافة إلى الشاشة الرئيسية، وافتحه من هناك.")}</p>}
            {ring.wanted ? <p data-testid="ring-on">{tr("The ring is on.", "الرنين يعمل.")}</p>
              : <><p>{ringCopy[ar ? "ar" : "en"].ringAboutCashier}</p><CounterRingButton locale={ar ? "ar" : "en"} /></>}
          </div>
        )}
      </section>
      <Row testId="more-language" label={tr("Language", "اللغة")} onPress={() => setLocale(ar ? "en" : "ar")} detail={<span lang={ar ? "en" : "ar"}>{ar ? "English" : "العربية"}</span>} />
      <Row testId="more-help" help="tour.counter.more.help" label={tr("Help", "مساعدة")} onPress={onHelp} />
      <Row testId="more-sign-out" help="tour.counter.more.cashier" label={tr("Change cashier", "تغيير الكاشير")} detail={leavingSession ? tr("Signing out…", "جارٍ تسجيل الخروج…") : name}
        onPress={() => { if (leavingSession) return; setLeavingSession(true); void onSignOut().finally(() => setLeavingSession(false)); }} />
      <Row testId="more-leave" help="tour.counter.more.leave" label={tr("Leave cashier mode", "الخروج من وضع الكاشير")} detail={tr("Manager PIN", "رقم المدير السري")} onPress={onLeave} />
    </div>
    </div>
  );
}
