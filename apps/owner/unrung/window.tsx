// The one window about orders that rang no phone, the small line that stands for it while staff are busy or after they
// put it aside, and when each shows (docs/specs/ui-refactor/UNRUNG_ORDERS.md). It rings while open, where this phone's
// sound is unlocked. Tested in tests/ui/owner/unrung-window.test.tsx.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/apps/shared/components/ui/dialog";
import { soundForUnrung } from "../counter-ring/store";
import { OrderLines, orderHeading } from "../screens/order-lines";
import type { PagerOrder } from "../screens/pager-order";
import { useBusy } from "./busy";
import { unrungWords } from "./words";

/** `ids` are the waiting orders; `hold` keeps it all away (a new order's red screen, Help). */
export function useUnrungWindow(ids: string[], hold: boolean) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string[]>([]);
  const [aside, setAside] = useState<string[]>([]);
  const unseen = ids.filter((id) => !seen.includes(id));
  // an order that came after the window was put aside opens it again
  const fresh = unseen.some((id) => !aside.includes(id));
  const busy = useBusy(fresh && !open && !hold);
  useEffect(() => { if (!unseen.length) setOpen(false); else if (fresh && !busy && !hold) setOpen(true); }, [unseen.length, fresh, busy, hold]);
  const visible = open && !hold && unseen.length > 0;
  useEffect(() => {
    if (!visible) return;
    soundForUnrung(true);
    return () => soundForUnrung(false);
  }, [visible]);
  return {
    visible,
    /** The small line shows while something waits unseen and the window is not up. */ line: unseen.length > 0 && !visible && !hold,
    count: unseen.length,
    see: () => { setSeen(ids); setOpen(false); },
    later: () => { setAside(unseen); setOpen(false); },
    show: () => { setAside([]); setOpen(true); },
  };
}

export function UnrungLine({ ar, count, onShow }: { ar: boolean; count: number; onShow: () => void }) {
  const t = unrungWords(ar);
  return (
    <div className="nx-rise flex items-center justify-between gap-3 text-sm" role="status" data-unrung="" data-testid="unrung-line">
      <span className="min-w-0 flex-1 font-bold break-words">{t.title(count)}</span>
      <Button type="button" variant="outline" size="touch" className="min-w-16" onClick={onShow}>{t.show}</Button>
    </div>
  );
}

export function UnrungWindow({ ar, open, count, why, oldest, onSee, onLater, second }: {
  ar: boolean; open: boolean; count: number; why: string; oldest: { order: PagerOrder | null; since: number } | undefined;
  onSee: () => void; /** A tap outside, or Escape. */ onLater: () => void;
  second?: { label: string; onClick: () => void } | undefined;
}) {
  const t = unrungWords(ar);
  const locale = ar ? "ar" : "en";
  const main = useRef<HTMLButtonElement>(null);
  // the order's age, on this phone's own clock
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onLater(); }}>
      <DialogContent data-unrung="" data-testid="unrung-window" role="alertdialog" showCloseButton={false} initialFocus={main}
        className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-4 p-5">
        <DialogHeader>
          <DialogTitle className="text-xl leading-snug font-bold">{t.title(count)}</DialogTitle>
          <DialogDescription className="text-base">{why}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto">
          {oldest?.order && (
            <div className="grid gap-2 border-t pt-3" data-testid="unrung-oldest">
              <p className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-base font-bold break-words">{orderHeading(oldest.order, locale)}</span>
                <span className="shrink-0 text-muted-foreground">{t.age(Math.floor(Math.max(0, now - oldest.since) / 60_000))}</span>
              </p>
              <OrderLines order={oldest.order} locale={locale} max={3} money={false} />
            </div>
          )}
        </div>
        <div className="grid gap-2">
          <Button ref={main} type="button" size="touch-lg" className="text-base" onClick={onSee}>{t.see}</Button>
          {second && <Button type="button" variant="outline" size="touch" onClick={second.onClick}>{second.label}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
