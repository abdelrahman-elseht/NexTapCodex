// Owns the button staff use to tell a guest their count after a stamp: it shows the guest's WhatsApp number and opens
// WhatsApp to that number with the thank-you message typed in (guest-card-share.ts countMessage); staff press send.
// Used by the cashier screen and the order page (order-page.tsx). The private card link and its QR code are off for now
// (owner, Dec 12): the customer page has no room to open a card link, so the message carries the count as text only.
// Once a free item is ready, `freeLink` (the free-item page, guest-card-share.ts freeItemAddress) goes in the message.
import { buttonVariants } from "@/apps/shared/components/ui/button";
import { countMessage, whatsappLink } from "../guest-card-share";

type Card = { firstName: string | null; stamps: number; stampsNeeded: number; rewardsReady: number };
type Props = { ar: boolean; phone: string; card: Card; reward?: string | undefined; place?: string | undefined; link?: string | null | undefined; freeLink?: string | null | undefined; /** Not a second main button (the order's page). */ quiet?: boolean | undefined;
  /** A small button alone, in the cashier's row about the stamp (../order-card-parts.tsx): no number and no preview. */ compact?: boolean | undefined };

export function ShareCard({ ar, phone, card, reward, place, link, freeLink, quiet, compact }: Props) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const message = countMessage({ ar, firstName: card.firstName, stamps: card.stamps, stampsNeeded: card.stampsNeeded, rewardsReady: card.rewardsReady, reward, place, link, freeLink });
  const whatsapp = whatsappLink(phone, message);
  if (!whatsapp) return <p className="text-sm text-muted-foreground">{tr("WhatsApp needs the number with its country code.", "واتساب يحتاج الرقم مع كود الدولة.")}</p>;
  if (compact) return <a className={buttonVariants({ size: "touch", variant: "secondary" })} href={whatsapp} target="_blank" rel="noreferrer" data-testid="send-count"
    aria-label={tr("Send the count on WhatsApp", "إرسال عدد الأختام على واتساب")}>{tr("Send the count", "إرسال عدد الأختام")}</a>;
  return (
    <div className="grid gap-1.5">
      <a className={buttonVariants({ size: "touch", variant: quiet ? "secondary" : "default", className: quiet ? "w-full justify-center gap-2" : "w-full justify-center gap-2 bg-emerald-700 text-white hover:bg-emerald-800" })} href={whatsapp} target="_blank" rel="noreferrer">
        {tr("Send on WhatsApp", "إرسال على واتساب")} <span dir="ltr" className="font-semibold tabular-nums">{phone}</span>
      </a>
      {/* the free-item link is one 100-letter word: it wraps, or the whole order grows wider than the phone */}
      <p dir="auto" className="whitespace-pre-line [overflow-wrap:anywhere] rounded-md bg-muted p-2 text-xs text-muted-foreground">{message}</p>
    </div>
  );
}
