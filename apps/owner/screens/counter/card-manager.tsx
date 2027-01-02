// The parts of a customer's card that need a manager (card-panel.tsx): what a cashier does instead of giving the gift by the
// number (scan the customer's code, or a manager), and "Clear this customer's PIN" (routes/loyalty-pin.ts), which a manager
// confirms and a cashier is told a manager does. Shown on every card found by number, so it says nothing about this customer.
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { canScanFreeCodes } from "./free-code-scan";
import type { Stamps } from "./use-stamps";

export function GiftNeedsCustomer({ stamps, reward }: { stamps: Stamps; reward: string }) {
  const { tr, busy } = stamps;
  return (
    <div className="grid gap-2 border-y py-3" data-testid="gift-needs-customer" data-help="tour.counter.card.give-code">
      <p className="text-sm">{tr(`To give ${reward}, scan the code on the customer's phone, or ask a manager.`, `لتسليم ${reward} امسح الكود على هاتف العميل، أو اطلب من المدير.`)}</p>
      {canScanFreeCodes() && (
        <Button type="button" variant="secondary" size="touch-lg" className="text-base" disabled={busy} data-testid="card-scan-code"
          onClick={() => { stamps.reset(); stamps.setScanning(true); }}>{tr("Scan their code", "امسح كود العميل")}</Button>
      )}
    </div>
  );
}

export function ClearPin({ stamps, phone, manager, initial = "closed" }: { stamps: Stamps; phone: string; manager: boolean; /** For tests. */ initial?: "closed" | "asked" }) {
  const { tr, busy, run, setDone } = stamps;
  const [step, setStep] = useState<"closed" | "asked">(initial);
  if (step === "closed") {
    return <Button type="button" variant="link" size="touch" className="justify-self-start px-0 whitespace-normal" data-testid="clear-pin" data-help="tour.counter.card.pin" onClick={() => { setDone(""); setStep("asked"); }}>
      {tr("Clear this customer's PIN", "مسح الرقم السري لهذا العميل")}</Button>;
  }
  if (!manager) {
    return <p role="status" className="text-sm font-medium" data-testid="clear-pin-manager" data-help="tour.counter.card.pin">{tr("A manager is needed to clear a customer's PIN.", "مسح الرقم السري للعميل يحتاج إلى المدير.")}</p>;
  }
  return (
    <div className="grid gap-2 border-y py-3" data-testid="clear-pin-confirm" data-help="tour.counter.card.pin">
      <p className="text-base font-medium">{tr("Clear this customer's PIN?", "مسح الرقم السري لهذا العميل؟")}</p>
      <p className="text-sm">{tr("Any PIN they had stops working, and they can set a new one on their phone now. Their stamps and gifts stay.",
        "أي رقم سري كان له يتوقف عن العمل، ويمكنه الآن اختيار رقم جديد من هاتفه. تبقى أختامه وهداياه كما هي.")}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="touch-lg" onClick={() => setStep("closed")}>{tr("Cancel", "إلغاء")}</Button>
        <Button type="button" variant="destructive" size="touch-lg" disabled={busy} data-testid="clear-pin-go" onClick={() => void run<{ setWithinMinutes?: number }>("/pin-reset", { phone }, (data) => {
          const minutes = data.setWithinMinutes ?? 15;
          setStep("closed");
          setDone(tr(`PIN cleared. Ask the customer to set a new one within ${minutes} minutes.`, `تم مسح الرقم السري. اطلب من العميل اختيار رقم جديد خلال ${minutes} دقيقة.`));
        })}>{tr("Clear PIN", "امسح الرقم")}</Button>
      </div>
    </div>
  );
}
