// The cashier phone's side of orders that rang no phone: they are saved on this phone, join New like any order, and the one
// window says why nothing rang. Used by screens/counter/cashier-work.tsx, which puts `line` in the bottom bar.
import type { ReactNode } from "react";
import type { LaterMessage } from "../later/use-later";
import { KEPT_CHANGED } from "../order-history/changed";
import { markKeptFromWorker } from "../order-history/store";
import { forgetCheck } from "../screens/counter/orders/requests";
import { recheck, type Orders } from "../screens/counter/orders/use-orders";
import type { Alerts } from "../screens/counter/use-alerts";
import { useUnrung } from "./use-unrung";
import { UnrungLine, UnrungWindow, useUnrungWindow } from "./window";
import { unrungWords } from "./words";

/** Answered or cancelled away from this phone: its kept copy is marked, so it leaves New. */
function gone(base: string, ids: string[], cancelled: boolean) {
  if (cancelled) { void markKeptFromWorker({ cancelled: ids }).catch(() => undefined); return; }
  // a check already on its way was asked before the answer, so it is not the one that is shared
  ids.forEach((id) => { forgetCheck(base, id); recheck(id); });
  window.dispatchEvent(new Event(KEPT_CHANGED));
}

export function useCashierUnrung({ ar, base, orders, alerts, turnOn, onAllow, onSee, hold, onLater }: {
  ar: boolean; base: string; orders: Orders; alerts: Alerts; turnOn: () => Promise<void>;
  /** How to allow or set up alerts. */ onAllow: () => void; /** Shows the New tab. */ onSee: () => void;
  /** Help, or a new order's red screen, is up. */ hold: boolean; /** ../later/use-later.ts */ onLater: (message: LaterMessage) => void;
}): { line: ReactNode; window: ReactNode } {
  const { unrung } = useUnrung({ path: () => `${base}/live`, role: "cashier", active: true, onGone: (ids, cancelled) => gone(base, ids, cancelled), onLater });
  // waiting here means still in New: a confirm or ignore on this phone takes it out at once
  const inNew = new Map(orders.tabs.new.map((entry) => [entry.id, entry]));
  const waiting = unrung.waiting.filter((one) => one.failed || inNew.has(one.id));
  const view = useUnrungWindow(waiting.map((one) => one.id), hold);
  const t = unrungWords(ar);
  const first = waiting[0];
  const why = first?.failed ? t.notSaved : alerts === "on" || alerts === "none" ? t.notReached : t.alertsOff;
  const second = alerts === "off" || alerts === "failed" ? { label: t.turnOn, onClick: () => void turnOn() }
    : alerts === "blocked" || alerts === "ios" ? { label: alerts === "blocked" ? t.howAllow : t.how, onClick: () => { view.later(); onAllow(); } } : undefined;
  return {
    line: view.line ? <UnrungLine ar={ar} count={view.count} onShow={view.show} /> : null,
    window: <UnrungWindow ar={ar} open={view.visible} count={view.count} why={why} second={second} onLater={view.later}
      oldest={first ? { order: first.order ?? inNew.get(first.id)?.order ?? null, since: first.since } : undefined}
      onSee={() => { view.see(); onSee(); }} />,
  };
}
