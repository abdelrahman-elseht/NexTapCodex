// The cashier's Stamps page: the customer's number and "Add stamp", or Find card, or the camera for a free-item code, with
// "How stamps work" under it. A found card is card-panel.tsx. Absent when the plan has no loyalty (tier 2).
import { ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { tap } from "../../haptic";
import type { Anchor } from "../../help/anchors";
import { CardPanel, MinimumBox } from "./card-panel";
import { typedDigits, type CardView, type CounterState } from "./counter-api";
import { FreeCodeScanner, canScanFreeCodes } from "./free-code-scan";
import { StampHelp } from "./stamp-help";
import type { Stamps } from "./use-stamps";

const row = "w-full justify-between rounded-none px-0 text-base";

export function StampsPage({ ar, state, stamps }: { ar: boolean; state: CounterState; stamps: Stamps }) {
  const { tr, loyalty, found, scanning, setScanning, phone, setPhone, busy, needsMin, minPart, stampKey, run, message, setMessage, setDone, orderName, orderFirstName, sameCustomer } = stamps;
  // nothing here works while loyalty is off, so the page tour then names only the line that says so
  const on = (anchor: Anchor) => (state.program.enabled ? anchor : undefined);
  const short = phone.replace(/\D/g, "").length < 7;
  return (
    <div className="grid gap-4" data-help-report="counter.stamp" data-help-state={stamps.report}>
      {!found && <h1 className="text-2xl font-bold">{tr("Stamps", "الأختام")}</h1>}
      {loyalty && !state.program.enabled && <p role="status" data-help="tour.counter.stamps.off" className="border-b pb-3 text-sm">{tr("Loyalty stamps are off. The owner can turn them on.", "أختام الولاء متوقفة. يمكن للمالك تشغيلها.")}</p>}
      {!loyalty ? null : !found && scanning ? (
        <FreeCodeScanner ar={ar} onCancel={() => setScanning(false)} onCode={(token) => {
          setScanning(false);
          void run<{ card: CardView; last3: string }>("/lookup-token", { token }, (data) => {
            tap(); stamps.setFound({ phone: "", last3: data.last3, card: data.card, token }); stamps.setFirstName(data.card.firstName ?? "");
          });
        }} />
      ) : !found ? (
        // Most customers only want a stamp: one tap stamps from the number (one request, no look-up first). Find card opens it
        // without stamping, for the free item, undo or the name. The order's first name goes only on a card that has none.
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void run<{ card: CardView }>("/stamp",
          { phone, idempotencyKey: stampKey.current, ...minPart, ...(orderFirstName && sameCustomer(phone) ? { firstName: orderFirstName } : {}) }, (data) => {
            tap(); stamps.setMeetsMin(false); stamps.setFound({ phone, last3: data.card.last3, card: data.card }); stamps.setFirstName(data.card.firstName ?? (sameCustomer(phone) ? orderName : ""));
            setDone(tr("Stamp added.", "تمت إضافة الختم."));
          }, stampKey); }}>
          <div className="grid gap-3" data-help={on("tour.counter.stamps.phone")}>
          <label htmlFor="guest-phone" className="text-base font-medium">{tr("Customer's phone number", "رقم هاتف العميل")}</label>
          <Input id="guest-phone" data-help="counter.phone" type="tel" inputMode="tel" autoComplete="off" dir="ltr" className="h-12 text-lg" value={phone}
            onChange={(event) => setPhone(typedDigits(event.target.value))} placeholder="01x xxxx xxxx" />
          </div>
          <div className="grid gap-3" data-help={on(stamps.minimumMinor > 0 ? "tour.counter.stamps.add-bill" : "tour.counter.stamps.add")}>
          <MinimumBox stamps={stamps} />
          <Button type="submit" data-help="counter.stamp" size="touch-lg" className="h-14 text-lg" disabled={busy || needsMin || short}>{tr("Add stamp", "أضف ختمًا")}</Button>
          </div>
          <div className="mt-2 grid divide-y border-t">
          <div data-help={on("tour.counter.stamps.find")}>
          <Button type="button" data-help="counter.find" variant="ghost" size="touch-lg" className={row} disabled={busy || short}
            onClick={() => void run<{ card: CardView | null; last3: string }>("/lookup", { phone }, (data) => {
              stamps.setFound({ phone, last3: data.last3, card: data.card }); stamps.setFirstName(data.card?.firstName ?? (sameCustomer(phone) ? orderName : ""));
            })}>{tr("Find card", "ابحث عن البطاقة")}<ChevronRight aria-hidden="true" className="rtl:rotate-180" /></Button>
          </div>
          {canScanFreeCodes() && (
            <Button type="button" data-help={on("tour.counter.stamps.scan")} variant="ghost" size="touch-lg" className={row} disabled={busy} onClick={() => { setMessage(""); setDone(""); setScanning(true); }}>
              {tr("Scan free-item code", "امسح كود الهدية")}<ChevronRight aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          )}
          </div>
        </form>
      ) : <CardPanel ar={ar} state={state} stamps={stamps} found={found} />}
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      {loyalty && <StampHelp ar={ar} cooldownMinutes={state.program.cooldownMinutes} undoMinutes={state.program.undoMinutes} inTour={!found?.card || Boolean(found.token)} />}
    </div>
  );
}
