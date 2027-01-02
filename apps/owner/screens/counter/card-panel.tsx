// A customer's card once found: its stamps, the free item (with a confirm step), "Add stamp", undo, the first name, the
// WhatsApp message and "Next customer".
import { arCount } from "@/apps/shared/plural";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { tap } from "../../haptic";
import { stampsTowardNext } from "../guest-card-share";
import { amountText } from "../loyalty-minimum";
import { ClearPin, GiftNeedsCustomer } from "./card-manager";
import type { CardView, CounterState } from "./counter-api";
import { clock } from "./problem";
import { ShareCard } from "./share-card";
import type { Found, Stamps } from "./use-stamps";

export function MinimumBox({ stamps }: { stamps: Stamps }) {
  const { tr, minimumMinor, meetsMin, setMeetsMin } = stamps;
  if (minimumMinor <= 0) return null;
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" className="size-5" checked={meetsMin} onChange={(event) => setMeetsMin(event.target.checked)} />
      {tr(`The bill is ${amountText(minimumMinor, false)} or more`, `الفاتورة ${amountText(minimumMinor, true)} أو أكثر`)}
    </label>
  );
}

function Dots({ card }: { card: CardView }) {
  const filled = card.stamps % card.stampsNeeded === 0 && card.stamps > 0 ? card.stampsNeeded : card.stamps % card.stampsNeeded;
  return (
    <div className="flex flex-wrap gap-1.5" aria-hidden="true">
      {Array.from({ length: card.stampsNeeded }, (_, index) => (
        <span key={index} className={`size-6 rounded-full border-2 ${index < filled ? "border-primary bg-primary" : "border-muted-foreground/40"}`} />
      ))}
    </div>
  );
}

export function CardPanel({ ar, state, stamps, found }: { ar: boolean; state: CounterState; stamps: Stamps; found: Found }) {
  const { tr, reward, card, busy, needsMin, minPart, waitUntil, confirming, setConfirming, editingName, setEditingName, firstName, setFirstName,
    done, setDone, run, setFound, stampKey, redeemKey, orderName, sameCustomer } = stamps;
  const byCode = Boolean(found.token);
  // by the number alone, only a manager gives the gift (the Worker answers a cashier customer_needed); with the
  // customer's scanned code, anyone does
  const manager = state.cashiers.some((one) => one.id === state.signedIn?.id && one.role === "manager");
  // a gift that a waiting order holds is not given here too
  const held = card && card.rewardsReady > 0 ? card.held : undefined;
  const ready = card && card.rewardsReady > 0 && !held;
  const heldAt = held && (held.t === "delivery" ? tr("a delivery order", "طلب توصيل") : held.t === "pickup" ? tr("a pickup order", "طلب استلام") : tr(`the order of table ${held.t}`, `طلب طاولة ${held.t}`));
  return (
    <section className="grid gap-3" aria-live="polite" data-help="counter.card">
      <div className="flex items-baseline justify-between gap-2">
        {/* a known card with no name is not a new customer */}
        <h1 className="min-w-0 text-2xl font-bold break-words">{card ? card.firstName ?? tr("Customer", "العميل") : tr("New customer", "عميل جديد")}</h1>
        <span className="shrink-0 text-sm text-muted-foreground" dir="ltr">•••{found.last3}</span>
      </div>
      {card ? (
        <div className="grid gap-3" data-help="tour.counter.card.count">
          <Dots card={card} />
          <p className="text-base">{tr(`${stampsTowardNext(card)} of ${card.stampsNeeded} stamps`, `${stampsTowardNext(card)} من ${arCount(card.stampsNeeded, ["ختم واحد", "ختمين", "أختام", "ختمًا"])}`)}
            {card.rewardsReady > 0 && <strong> · {tr(`${card.rewardsReady} ${reward} ready`, `${reward} جاهز (${card.rewardsReady})`)}</strong>}</p>
        </div>
      ) : (
        <div data-help="tour.counter.card.new">
        <label className="grid gap-1 text-sm" data-help="counter.new-guest">
          {tr("First name (optional)", "الاسم الأول (اختياري)")}
          <Input value={firstName} maxLength={40} onChange={(event) => setFirstName(event.target.value)} autoComplete="off" />
        </label>
        </div>
      )}
      {held && <p role="status" data-testid="gift-held" data-help="tour.counter.card.held" className="rounded-md bg-amber-100 p-2 text-sm text-amber-950">
        {tr(`The customer is using this gift in ${heldAt}${held.n ? ` (${held.n})` : ""}, from ${clock(new Date(held.a).toISOString(), false)}. Confirm or ignore that order first.`,
          `العميل يستخدم هذه الهدية في ${heldAt}${held.n ? ` (${held.n})` : ""}، الساعة ${clock(new Date(held.a).toISOString(), true)}. أكّد الطلب أو تجاهله أولًا.`)}</p>}
      {confirming ? (
        <div className="grid gap-2 border-y py-3" data-help="tour.counter.card.confirm">
          <p className="text-base font-medium">{tr(`Give 1 ${reward} to ${card?.firstName ?? "this customer"}?`, `تسليم ${reward} إلى ${card?.firstName ?? "هذا العميل"}؟`)}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" size="touch-lg" onClick={() => setConfirming(false)}>{tr("Cancel", "إلغاء")}</Button>
            <Button type="button" size="touch-lg" disabled={busy} onClick={() => void run<{ card: CardView }>(found.token ? "/redeem-token" : "/redeem",
              { ...(found.token ? { token: found.token } : { phone: found.phone }), expectedRewardsRedeemed: card?.rewardsRedeemed ?? 0, idempotencyKey: redeemKey.current },
              (data) => { tap(); setFound({ ...found, card: data.card }); setConfirming(false); setDone(tr(`${reward} given.`, `تم تسليم ${reward}.`)); }, redeemKey)}>
              {tr("Give it", "سلّم")}
            </Button>
          </div>
        </div>
      ) : byCode ? (
        // Found by the customer's free-item code: no phone number here, so only the free item can be given.
        ready ? (
          <Button type="button" data-help="tour.counter.card.give" variant="secondary" size="touch-lg" className="text-base" disabled={busy} onClick={() => { setDone(""); setConfirming(true); }}>
            {tr(`Give ${reward}`, `سلّم ${reward}`)}
          </Button>
        ) : !held && <p role="status" className="text-sm">{tr("No free item is ready on this card.", "لا توجد هدية جاهزة على هذه البطاقة.")}</p>
      ) : (
        <>
          <div className="grid gap-3" data-help={waitUntil ? "tour.counter.card.wait" : stamps.minimumMinor > 0 ? "tour.counter.stamps.add-bill" : "tour.counter.stamps.add"}>
          {!waitUntil && <MinimumBox stamps={stamps} />}
          <Button type="button" size="touch-lg" className="h-14 text-lg" disabled={busy || needsMin || Boolean(waitUntil)} onClick={() => void run<{ card: CardView }>("/stamp",
            { phone: found.phone, idempotencyKey: stampKey.current, ...minPart, ...(!card && firstName.trim() ? { firstName: firstName.trim() } : {}) },
            (data) => { tap(); stamps.setMeetsMin(false); setFound({ ...found, card: data.card }); setDone(tr("Stamp added.", "تمت إضافة الختم.")); }, stampKey)}>
            {waitUntil ? tr(`Next stamp from ${clock(waitUntil, false)}`, `الختم التالي من ${clock(waitUntil, true)}`) : card ? tr("Add stamp", "أضف ختمًا") : tr("Add first stamp", "أضف أول ختم")}
          </Button>
          </div>
          {ready && (manager || byCode ? (
            <Button type="button" data-help="tour.counter.card.give" variant="secondary" size="touch-lg" className="text-base" disabled={busy} onClick={() => { setDone(""); setConfirming(true); }}>
              {tr(`Give ${reward}`, `سلّم ${reward}`)}
            </Button>
          ) : <GiftNeedsCustomer stamps={stamps} reward={reward} />)}
          {card?.lastStampEventId && (
            <Button type="button" data-help="tour.counter.card.undo" variant="ghost" size="touch" disabled={busy} onClick={() => void run<{ card: CardView }>("/undo", { phone: found.phone, eventId: card.lastStampEventId },
              (data) => { setFound({ ...found, card: data.card }); setDone(tr("Last stamp undone.", "تم إلغاء آخر ختم.")); })}>
              {tr("Undo last stamp", "إلغاء آخر ختم")}
            </Button>
          )}
        </>
      )}
      {card && !byCode && (editingName ? (
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); const name = firstName.trim() || null;
          void run<{ firstName: string | null }>("/name", { phone: found.phone, firstName: name }, (data) => {
            setFound({ ...found, card: { ...card, firstName: data.firstName } }); setEditingName(false); }); }}>
          <Input data-help="counter.name-field" className="h-11" value={firstName} maxLength={40} onChange={(event) => setFirstName(event.target.value)} aria-label={tr("First name", "الاسم الأول")} autoComplete="off" />
          <Button type="submit" data-help="counter.name-save" variant="outline" size="touch" disabled={busy}>{tr("Save", "حفظ")}</Button>
        </form>
      ) : (
        <Button type="button" data-help="counter.name" variant="link" size="touch" className="justify-self-start px-0" onClick={() => { setFirstName(card.firstName ?? (sameCustomer(found.phone) ? orderName : "")); setEditingName(true); }}>
          {card.firstName ? tr("Change name", "تغيير الاسم") : tr("Add name", "إضافة اسم")}
        </Button>
      ))}
      {card && !byCode && <ClearPin key={found.phone} stamps={stamps} phone={found.phone} manager={manager} />}
      {done && <p role="status" className="text-base font-medium text-[var(--text-success,inherit)]">{done}</p>}
      {card && !confirming && !byCode && <div data-help="tour.counter.card.message"><ShareCard ar={ar} phone={found.phone} card={card} reward={reward} place={state.pageTitle} freeLink={stamps.freeLink} /></div>}
      <Button type="button" data-help="tour.counter.card.next" variant="outline" size="touch-lg" onClick={stamps.reset}>{tr("Next customer", "العميل التالي")}</Button>
    </section>
  );
}
