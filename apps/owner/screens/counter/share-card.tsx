// Owns the cashier's way to tell a guest their count after a stamp: "Send count on WhatsApp", which opens WhatsApp with
// the guest's number and the count typed in; the cashier presses send. The private card link and its QR code are off for
// now (owner, Dec 12): the customer page has no room to open a card link, so the message carries the count as text only.
import { buttonVariants } from "@/apps/shared/components/ui/button";
import { countMessage, whatsappLink } from "../guest-card-share";

type Card = { firstName: string | null; stamps: number; stampsNeeded: number; rewardsReady: number };
type Props = { ar: boolean; phone: string; card: Card; reward: string; place: string };

export function ShareCard({ ar, phone, card, reward, place }: Props) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const whatsapp = whatsappLink(phone, countMessage({ ar, firstName: card.firstName, stamps: card.stamps, stampsNeeded: card.stampsNeeded,
    rewardsReady: card.rewardsReady, reward, place }));
  return whatsapp
    ? <a className={buttonVariants({ variant: "outline" })} href={whatsapp} target="_blank" rel="noreferrer">{tr("Send count on WhatsApp", "إرسال العدد على واتساب")}</a>
    : <p className="text-sm text-muted-foreground">{tr("WhatsApp needs the number with its country code.", "واتساب يحتاج الرقم مع كود الدولة.")}</p>;
}
