// Owns the cashier's two ways to give a guest their card after a stamp: a QR code the guest scans to keep the card on their
// own phone (for guests at the counter), and "Send count on WhatsApp", which opens WhatsApp with the guest's number and
// the count typed in; the cashier presses send. One press makes a private card link (routes/owner-counter.ts card-link);
// the QR library loads only then.
import { useState } from "react";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { counterCall } from "./counter-api";
import { cardAddress, countMessage, whatsappLink } from "../guest-card-share";

type Card = { firstName: string | null; stamps: number; stampsNeeded: number; rewardsReady: number };
type Props = { ar: boolean; base: string; phone: string; card: Card; reward: string; place: string };

export function ShareCard({ ar, base, phone, card, reward, place }: Props) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [link, setLink] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setBusy(true); setFailed(false);
    const answer = await counterCall<{ token: string; url: string | null }>(base + "/card-link", { phone });
    const address = answer.ok ? cardAddress(answer.data.url, answer.data.token) : null;
    if (!address) { setBusy(false); setFailed(true); return; }
    try {
      const { default: qrcode } = await import("qrcode-generator");
      const code = qrcode(0, "M");
      code.addData(address, "Byte");
      code.make();
      setQr(code.createDataURL(6, 4));
    } catch {
      setQr(null);
    }
    setLink(address);
    setBusy(false);
  };
  const whatsapp = whatsappLink(phone, countMessage({ ar, firstName: card.firstName, stamps: card.stamps, stampsNeeded: card.stampsNeeded,
    rewardsReady: card.rewardsReady, reward, place, link }));
  if (!link) {
    return (
      <div className="grid gap-1">
        <Button type="button" variant="outline" disabled={busy} onClick={() => void open()}>{tr("Share card with guest", "مشاركة البطاقة مع الضيف")}</Button>
        {failed && <p role="alert" className="text-sm text-destructive">{tr("Could not make the card link. Try again.", "تعذر تجهيز رابط البطاقة. حاول مرة أخرى.")}</p>}
      </div>
    );
  }
  return (
    <div className="grid gap-2 rounded-lg border p-3">
      {qr && (
        <>
          <p className="text-sm">{tr("The guest scans this to keep the card on their phone.", "يمسح الضيف هذا الرمز ليحفظ البطاقة على هاتفه.")}</p>
          <img src={qr} alt={tr("QR code for the guest's card", "رمز QR لبطاقة الضيف")} className="size-48 justify-self-center bg-white" />
        </>
      )}
      {whatsapp ? (
        <a className={buttonVariants({ variant: "outline" })} href={whatsapp} target="_blank" rel="noreferrer">{tr("Send count on WhatsApp", "إرسال العدد على واتساب")}</a>
      ) : <p className="text-sm text-muted-foreground">{tr("WhatsApp needs the number with its country code.", "واتساب يحتاج الرقم مع كود الدولة.")}</p>}
    </div>
  );
}
