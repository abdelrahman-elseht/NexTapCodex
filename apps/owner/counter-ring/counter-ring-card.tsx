// The switch for counter mode, with what it needs and what it can't do. Shown on the Pager devices screen; cashier mode
// can show the same card. Turning it on must be the owner's tap, because that tap is what lets the app play sound.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { tap, TapHit } from "../haptic";
import { ringCopy } from "./copy";
import { turnCounterRingOff, turnCounterRingOn, useCounterRing } from "./store";

async function thisPhoneGetsPushes(): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration("/owner/");
    return Boolean(await registration?.pushManager?.getSubscription());
  } catch {
    return false;
  }
}

export function CounterRingCard({ locale, connected }: { locale: "en" | "ar"; connected?: boolean }) {
  const state = useCounterRing();
  const t = ringCopy[locale];
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [heard, setHeard] = useState(false);
  useEffect(() => { let live = true; void thisPhoneGetsPushes().then((value) => live && setSubscribed(value)); return () => { live = false; }; }, [connected]);

  const start = async () => {
    tap();
    const { sound } = await turnCounterRingOn();
    setHeard(sound);
  };

  return (
    <div className="grid justify-items-start gap-3 text-sm" data-testid="counter-ring" data-help="pager.counter-card">
      <p>{t.about}</p>
      {subscribed === false && <p className="text-muted-foreground">{t.needsDevice}</p>}
      <p role="status" className="font-medium">{state.wanted ? t.on : t.off}</p>
      {state.blocked && <p role="alert" className="text-destructive">{t.noSound}</p>}
      {state.armed && heard && <p className="text-muted-foreground">{t.volume}</p>}
      {state.armed && state.wake === "on" && <p className="text-muted-foreground">{t.awakeOn}</p>}
      {state.armed && (state.wake === "unsupported" || state.wake === "failed") && <p>{t.awakeNo}</p>}
      <div className="flex flex-wrap gap-2">
        {!state.wanted && (
          <Button type="button" data-help="pager.counter" className="relative" onClick={() => void start()}>
            {t.turnOn}
            <TapHit />
          </Button>
        )}
        {state.wanted && <Button type="button" data-help="pager.counter-on" variant="outline" onClick={() => turnCounterRingOff()}>{t.turnOff}</Button>}
      </div>
      <p className="text-xs text-muted-foreground">{t.limits}</p>
    </div>
  );
}
