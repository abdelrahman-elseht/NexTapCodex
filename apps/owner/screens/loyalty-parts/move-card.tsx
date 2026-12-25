// Owns "Move to a new number" (docs/specs/ui-refactor/LOYALTY_SCREEN.md "Moving a card"; the business owner's app only,
// never the cashier phone): the old card, the new number, "check it is really them" with a tick, the question when the new
// number already has a card, and Undo. The rules are the Worker's (domain/loyalty-move.ts).
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { ownerPost } from "../../api";
import { plainBox } from "../../number-text";
import type { ContextProps } from "../../types";
import { SubHead, type Saved } from "./bits";
import { CustomerCard } from "./customer-card";
import type { GuestCard } from "./customers";
import { errorCode, say } from "./errors";
import { cardOf, mobileNumber, stampsWords } from "./rules";

type MovedCard = Pick<GuestCard, "cardId" | "firstName" | "last3" | "stamps" | "stampsNeeded" | "rewardsReady" | "rewardsRedeemed" | "lastStampAt">;
type Answer = { done: true; merged: boolean; card: MovedCard } | { done: false; other: MovedCard; total: number };

type Props = ContextProps & {
  /** The number the card was found under, and the card as shown. */
  phone: string; card: GuestCard; reward: string; needed: number;
  back: () => void; tell: (saved: Saved | null) => void; onMoved: (phone: string, card: GuestCard, merged: boolean) => void;
  sendLine: ReactNode; deleteLine: ReactNode; failed: ReactNode;
};

export function MoveCard({ businessId, pageId, locale, phone, card, reward, needed, back, tell, onMoved, sendLine, deleteLine, failed }: Props) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [number, setNumber] = useState("");
  const [checked, setChecked] = useState(false);
  const [other, setOther] = useState<{ card: MovedCard; total: number } | null>(null);
  const [moved, setMoved] = useState<{ card: MovedCard; merged: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = mobileNumber(number);

  const seen = (one: MovedCard) => ({ cardId: one.cardId, stamps: one.stamps, rewardsRedeemed: one.rewardsRedeemed, lastStampAt: one.lastStampAt });
  const post = (from: string, to: string, one: MovedCard, into?: MovedCard) => ownerPost<Answer>(businessId, pageId, "/loyalty/move-card",
    { from, to, seen: seen(one), ...(into ? { into: { cardId: into.cardId, stamps: into.stamps, rewardsRedeemed: into.rewardsRedeemed } } : {}) });
  // The card as the other parts show it: the dates stay, the count and owner are the answer's.
  const shownAs = (one: MovedCard): GuestCard => ({ ...card, ...one });

  const undo = async (to: string, after: MovedCard) => {
    setBusy(true); setError(null);
    try {
      const answer = await post(to, phone, after);
      // The old number has a card again (an order waiting there was stamped): nothing was changed.
      if (!answer.done) throw Object.assign(new Error(), { code: "card_used" });
      setMoved(null); setNumber(""); setChecked(false);
      onMoved(phone, shownAs(answer.card), false);
      tell({ title: tr("Undone", "تم التراجع"), line: tr(`The card is back under ${answer.card.last3}.`, `عادت البطاقة إلى الرقم ${answer.card.last3}.`) });
    } catch (caught) {
      tell({ failed: true, title: tr("Not undone", "لم يتم التراجع"), line: errorCode(caught) === "card_used"
        ? tr("Used since the move. Change the count, or move it again.", "استُخدمت البطاقة بعد النقل. صحّح العدد أو انقلها مرة أخرى.") : say(caught, ar, "guest") });
    } finally { setBusy(false); }
  };

  const move = async (event: FormEvent | null, into?: MovedCard) => {
    event?.preventDefault();
    if (busy || !valid || !checked) return;
    setBusy(true); setError(null); tell(null);
    const to = number.trim();
    try {
      const answer = await post(phone, to, card, into);
      if (!answer.done) { setOther({ card: answer.other, total: answer.total }); return; }
      setOther(null); setMoved({ card: answer.card, merged: answer.merged });
      onMoved(to, shownAs(answer.card), answer.merged);
      tell({ title: tr("Moved", "تم النقل"), line: tr(`The card under ${card.last3} is gone.`, `لم تعد هناك بطاقة على الرقم ${card.last3}.`),
        ...(answer.merged ? {} : { action: { label: tr("Undo", "تراجع"), run: () => void undo(to, answer.card) } }) });
    } catch (caught) { setError(say(caught, ar, "guest")); } finally { setBusy(false); }
  };

  const what = card.rewardsReady > 0
    ? tr(`${stampsWords(card.stamps, false)}, ${card.rewardsReady} free`, `${stampsWords(card.stamps, true)} و${card.rewardsReady} هدية`)
    : stampsWords(card.stamps, ar);
  const lastAt = card.stampDates?.at(-1) ?? card.lastStampAt;
  const lastDay = lastAt ? new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", { weekday: "long", day: "numeric", month: "short", ...(card.timezone ? { timeZone: card.timezone } : {}) }).format(new Date(lastAt)) : null;

  return (
    <div className="grid min-h-[60dvh] content-start gap-3" data-testid="loyalty-move">
      <SubHead ar={ar} title={tr("Move to a new number", "نقل إلى رقم جديد")} onBack={back} />
      {moved ? <>
        <CustomerCard ar={ar} card={cardOf(moved.card.stamps, moved.card.stampsNeeded)} firstName={moved.card.firstName} last3={moved.card.last3} reward={reward} />
        <div className="border-t">{sendLine}{deleteLine}</div>
        {failed}
      </> : (
        <form className="grid gap-3" onSubmit={(event) => void move(event)}>
          <div className="grid gap-0.5 rounded-2xl bg-muted p-4 text-sm">
            <p className="text-lg font-semibold">{card.firstName ?? tr("No name", "بدون اسم")}</p>
            <p>{tr("Old number ends ", "الرقم القديم ينتهي بـ ")}<bdi dir="ltr">{card.last3}</bdi></p>
            <p>{what}.{lastDay ? tr(` Last visit ${lastDay}${card.lastStampBy ? `, served by ${card.lastStampBy}` : ""}.`, ` آخر زيارة ${lastDay}${card.lastStampBy ? `، مع ${card.lastStampBy}` : ""}.`) : ""}</p>
          </div>
          <label className="grid gap-1 text-sm font-semibold">{tr("Their new number", "الرقم الجديد")}
            <Input type="tel" inputMode="tel" autoComplete="off" dir="ltr" value={number} placeholder="01…" className="h-12 text-base font-semibold rtl:text-right"
              onChange={(event) => { setNumber(plainBox(event.target)); setOther(null); setChecked(false); setError(null); }} />
          </label>
          {number.trim().length > 0 && !valid && number.replace(/\D/g, "").length >= 11 && <p className="text-sm text-destructive">{tr("Check the phone number.", "راجع رقم الهاتف.")}</p>}
          <div className="grid gap-1 rounded-2xl bg-warning/15 p-4 text-sm">
            <p className="font-semibold text-warning-foreground">{tr("Check it is really them", "تأكد أنه العميل نفسه")}</p>
            <p>{tr("Ask them to show your café's WhatsApp message with their card. No message? Ask their name and last visit.",
              "اطلب منه عرض رسالة واتساب من الكافيه ببطاقته. لا توجد رسالة؟ اسأله عن اسمه وآخر زيارة.")}</p>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={checked} disabled={!valid} onChange={(event) => setChecked(event.target.checked)} />
            <span>{tr("I checked it is them", "تأكدت أنه هو")}{valid && <span className="block font-normal text-muted-foreground">{tr("New number: ", "الرقم الجديد: ")}<bdi dir="ltr">{number.trim()}</bdi></span>}</span>
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {other ? (
            <div className="grid gap-3 rounded-2xl border p-4 text-sm" role="alert">
              <p>{tr(`That number already has a card: ${other.card.firstName ?? "no name"}, ${stampsWords(other.card.stamps, false)}.`,
                `هذا الرقم له بطاقة بالفعل: ${other.card.firstName ?? "بدون اسم"}، ${stampsWords(other.card.stamps, true)}.`)}</p>
              <p className="font-semibold">{tr(`Together: ${stampsWords(other.total, false)} of ${needed} for one free item.`, `المجموع: ${stampsWords(other.total, true)}، والهدية كل ${needed}.`)}</p>
              <p className="text-muted-foreground">{tr("This cannot be undone.", "لا يمكن التراجع عن ذلك.")}</p>
              <Button type="button" size="touch-lg" className="w-full text-base" disabled={busy || !checked} onClick={() => void move(null, other.card)}>{tr("Add them together", "اجمعهما معًا")}</Button>
            </div>
          ) : (
            <Button type="submit" size="touch-lg" className="w-full text-base" disabled={busy || !valid || !checked}>
              {busy ? tr("Moving…", "جارٍ النقل…") : tr(`Move ${what}`, `نقل ${what}`)}
            </Button>
          )}
        </form>
      )}
    </div>
  );
}
