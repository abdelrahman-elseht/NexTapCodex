// Counter mode's ring switch for the cashier screen (More, Alerts and ring): a phone locked to the cashier screen can't open Pager devices,
// so the cashier can turn the ring on here. It only turns it on; turning it off stays on the owner's Pager devices screen,
// so a stray tap at the counter can't silence orders.
import { Button } from "@/apps/shared/components/ui/button";
import { tap, TapHit } from "../haptic";
import { ringCopy } from "./copy";
import { turnCounterRingOn, useCounterRing } from "./store";

export function CounterRingButton({ locale }: { locale: "en" | "ar" }) {
  const state = useCounterRing();
  const ar = locale === "ar";
  if (state.wanted && state.armed) return <span data-help="counter.ring-on" className="text-xs font-medium text-muted-foreground">{ar ? "الرنين يعمل" : "Ring on"}</span>;
  // After the app reopens, the ring's own bar at the top asks for the tap.
  if (state.wanted) return null;
  return (
    <Button type="button" data-help="counter.ring" variant="outline" size="touch" className="relative" onClick={() => { tap(); void turnCounterRingOn(); }}>
      {ringCopy[locale].turnOnRing}
      <TapHit />
    </Button>
  );
}
