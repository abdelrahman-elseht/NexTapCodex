// The lines above the order tabs, only when something keeps orders from arriving: alerts off or blocked, the ring off, or
// orders stopped. One button each, and one of the alerts or ring lines at a time.
import { Button } from "@/apps/shared/components/ui/button";
import { tap, TapHit } from "../../haptic";
import { turnCounterRingOn, useCounterRing } from "../../counter-ring/store";
import { typeName } from "../../order-stops/texts";
import type { Alerts } from "./use-alerts";
import type { Stops } from "./use-stops";

const Line = ({ children, testId }: { children: React.ReactNode; testId: string }) =>
  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b pb-3 text-sm" data-testid={testId}>{children}</div>;

export function StatusLines({ ar, alerts, tables, turnOn, onAllow, stops, onStops }: {
  ar: boolean; alerts: Alerts; tables?: string | null | undefined; turnOn: () => Promise<void>; /** How to allow or set up alerts. */ onAllow: () => void; stops: Stops; onStops: () => void;
}) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const ring = useCounterRing();
  return (<>
    {alerts === "off" || alerts === "failed" ? (
      <Line testId="staff-alerts">
        <span className="min-w-0 flex-1 basis-48 font-medium">{tables ? tr(`Alerts for tables ${tables} are off. New orders will not ring and may not show here.`, `تنبيهات الطاولات ${tables} متوقفة. لن يرن الهاتف للطلبات الجديدة، وقد لا تظهر هنا.`)
          : tr("Alerts are off. New orders will not ring and may not show here.", "التنبيهات متوقفة. لن يرن الهاتف للطلبات الجديدة، وقد لا تظهر هنا.")}</span>
        <Button type="button" size="touch" data-help="counter.alerts" onClick={() => void turnOn()}>{tr("Turn on", "تشغيل")}</Button>
      </Line>
    ) : alerts === "blocked" || alerts === "ios" ? (
      <Line testId="staff-alerts">
        <span className="min-w-0 flex-1 basis-48 font-medium" data-help={alerts === "blocked" ? "counter.blocked" : "counter.ios"}>
          {alerts === "blocked" ? tr("Alerts are blocked. New orders will not ring and may not show here.", "التنبيهات محظورة. لن يرن الهاتف للطلبات الجديدة، وقد لا تظهر هنا.")
            : tr("Add this app to the Home Screen. Until then, new orders will not ring and may not show here.", "أضف التطبيق إلى الشاشة الرئيسية. قبل ذلك لن يرن الهاتف للطلبات الجديدة، وقد لا تظهر هنا.")}</span>
        <Button type="button" size="touch" variant="outline" onClick={onAllow}>{alerts === "blocked" ? tr("How to allow", "طريقة السماح") : tr("How", "الطريقة")}</Button>
      </Line>
    ) : !ring.wanted ? (
      <Line testId="ring-off">
        <span className="min-w-0 flex-1 basis-48 font-medium">{tr("The ring is off on this phone.", "الرنين متوقف على هذا الهاتف.")}</span>
        <Button type="button" size="touch" data-help="counter.ring" className="relative" onClick={() => { tap(); void turnCounterRingOn(); }}>{tr("Turn on ring", "تشغيل الرنين")}<TapHit /></Button>
      </Line>
    ) : null}
    {stops.stopped.length > 0 && stops.answer && (
      <Line testId="orders-stopped">
        <span className="min-w-0 flex-1 basis-48 font-medium text-destructive">{tr("Stopped: ", "متوقف: ")}{stops.stopped.map((line) => typeName(line.type, ar ? "ar" : "en", stops.answer!.booking)).join(ar ? "، " : ", ")}</span>
        <Button type="button" size="touch" variant="outline" onClick={onStops}>{tr("Change", "تغيير")}</Button>
      </Line>
    )}
  </>);
}
