// Owns the Loyalty screen's Customers tab (docs/specs/ui-refactor/LOYALTY_SCREEN.md): find a customer's card by number,
// fix it with one press each (with Undo), send it on WhatsApp, delete it, and the way to move it to a new number
// (move-card.tsx). Under the search, the last 14 days as before. While stamps are off no card can be shown: the tab says
// so, offers "Turn stamps on", and a page to delete a card by its number. Requests go to routes/owner-loyalty.ts.
import { useState, type FormEvent, useEffect } from "react";
import { X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { SheetTitle } from "@/apps/shared/components/ui/sheet";
import { dateClockTime, zoneWords } from "@/apps/shared/clock";
import { arCount, enCount } from "@/apps/shared/plural";
import { ownerPost } from "../../api";
import { plainBox } from "../../number-text";
import { BottomSheet } from "../catalog/sheet-parts";
import type { Program } from "../counter/counter-api";
import { countMessage, freeItemAddress, whatsappLink } from "../guest-card-share";
import type { ContextProps } from "../../types";
import { Line, SubHead, type LoyaltyView, type Saved } from "./bits";
import { CustomerCard } from "./customer-card";
import { errorCode, say } from "./errors";
import { MoveCard } from "./move-card";
import { bareName, cardOf, inSentence, pressed, stampsWords, towardNext, type Press } from "./rules";

// stampDates: the latest stamps' times, oldest first (older ones have no date); rewardDates: free items in the last 90 days,
// newest first. cardId, rewardsRedeemed, lastStampAt: what a move of this card is conditional on.
export type GuestCard = { stamps: number; rewardsReady: number; stampsNeeded: number; firstName: string | null; last3: string;
  cardId: string; rewardsRedeemed: number; lastStampAt: string | null; timezone?: string; stampDates?: string[]; lastStampBy?: string | null; rewardDates?: string[] };
// flags: a cashier who gave the same card more than 5 stamps in 7 days.
export type Summary = { days: Array<{ day: string; stamps: number; rewards: number; undone: number }>; cashiers: Array<{ name: string; stamps: number; rewards: number; undone: number }>; cards: number;
  flags?: Array<{ day: string; name: string; stamps: number; last3: string; firstName: string | null }> };
/** What the search answered for one number. off: stamps are off, so no card is shown, only deleted. */
export type Searched = { phone: string } & ({ kind: "found"; card: GuestCard; fresh?: number | null } | { kind: "none" } | { kind: "off" });

type Props = ContextProps & {
  program: Program; summary: Summary | null; view: LoyaltyView | null;
  openView: (view: LoyaltyView) => void; back: () => void; drop: () => void; tell: (saved: Saved | null) => void; onCardsChanged: () => void;
  turnOn: () => void;
};

export function Customers({ businessId, pageId, locale, program, summary, view, openView, back, drop, tell, onCardsChanged, turnOn }: Props) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<Searched | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // What the last Find, press, send or delete answered, for the lessons.
  const [state, setState] = useState({ fix: "idle", remove: "idle" });
  // A WhatsApp link the phone would not open by itself.
  const [chat, setChat] = useState<string | null>(null);
  const reward = (ar ? program.rewardAr : program.rewardEn).trim();
  const needed = program.stampsNeeded;

  const adrift = view === "move" && found?.kind !== "found";
  useEffect(() => { if (adrift) drop(); }, [adrift]);

  const clear = () => { setFound(null); setError(null); setChat(null); tell(null); };
  const read = (phone: string) => ownerPost<GuestCard>(businessId, pageId, "/loyalty/guest-card", { phone });
  const search = async (phone: string) => {
    try { setFound({ kind: "found", phone, card: await read(phone) }); }
    catch (caught) {
      const code = errorCode(caught);
      if (code === "card_not_found") setFound({ kind: "none", phone });
      else if (code === "loyalty_off") setFound({ kind: "off", phone });
      else { setFound(null); setError(say(caught, ar, "guest")); }
    }
  };
  // A card on screen is read again when the switch or the stamps needed change on the other tab.
  useEffect(() => { if (found) { setChat(null); if (program.enabled) void search(found.phone); else { setFound(null); setError(null); } } }, [program.enabled, program.stampsNeeded]);

  const find = async (event: FormEvent) => {
    event.preventDefault();
    const phone = typed.trim();
    if (!phone || busy) return;
    clear(); setBusy(true);
    await search(phone);
    setBusy(false);
  };

  // One press is one fix-count: the Worker refuses it when the card changed since it was shown.
  const set = async (phone: string, card: GuestCard, from: number, to: number, done: (next: GuestCard) => Saved) => {
    setBusy(true); setError(null); setState((now) => ({ ...now, fix: "saving" }));
    try {
      const { after } = await ownerPost<{ after: number }>(businessId, pageId, "/loyalty/fix-count", { phone, stamps: to, from });
      const next: GuestCard = { ...card, ...cardOf(after, needed) };
      setFound({ kind: "found", phone, card: next, fresh: after === from + 1 && towardNext(next) > 0 ? towardNext(next) - 1 : null });
      tell(done(next));
      setState((now) => ({ ...now, fix: "saved" }));
    } catch (caught) {
      setState((now) => ({ ...now, fix: "failed" }));
      tell(null);
      if (errorCode(caught) === "card_changed" || errorCode(caught) === "card_not_found") await search(phone);
      setError(say(caught, ar, "guest"));
    } finally { setBusy(false); }
  };
  const press = (kind: Press) => {
    if (found?.kind !== "found" || busy) return;
    const { phone, card } = found;
    const change = pressed(card, needed, kind);
    if (!change) return;
    void set(phone, card, card.stamps, change.next, (next) => {
      const name = next.firstName ?? tr("This customer", "هذا العميل");
      const count = stampsWords(towardNext(next), ar);
      return {
        title: tr("Saved", "تم الحفظ"),
        line: kind === "give" ? tr(`The cashier sees it when ${next.firstName ?? "they"} ${next.firstName ? "comes" : "come"}.`, "سيظهر للكاشير عند حضور العميل.")
          : next.rewardsReady > 0 ? tr(`${name} now has ${count} and ${next.rewardsReady} free.`, `لدى ${name} الآن ${count} و${next.rewardsReady} هدية.`)
            : tr(`${name} now has ${count}.`, `لدى ${name} الآن ${count}.`),
        action: { label: tr("Undo", "تراجع"), run: () => void set(phone, next, next.stamps, change.back, () => ({ title: tr("Undone", "تم التراجع"), line: tr("The card is as it was.", "عادت البطاقة كما كانت.") })) },
      };
    });
  };

  const send = async () => {
    if (found?.kind !== "found" || busy) return;
    const { phone, card } = found;
    // Opened while the press is still the person's own, then pointed at WhatsApp: a phone blocks a window opened later.
    const opened = window.open("", "_blank");
    if (opened) opened.opener = null;
    setBusy(true); setError(null); setChat(null);
    try {
      const link = await ownerPost<{ token: string; url: string | null }>(businessId, pageId, "/loyalty/card-link", { phone });
      // The card's own link stays out of the message, as on the order card (owner, Dec 12); a waiting free item sends its code.
      const href = whatsappLink(phone, countMessage({ ar, firstName: card.firstName, stamps: towardNext(card), stampsNeeded: card.stampsNeeded,
        rewardsReady: card.rewardsReady, reward, freeLink: card.rewardsReady > 0 ? freeItemAddress(link.url, link.token) : null }));
      if (!href) { opened?.close(); setError(tr("WhatsApp needs the number with its country code.", "يحتاج واتساب إلى الرقم مع كود الدولة.")); }
      else if (opened) opened.location.href = href;
      else setChat(href);
    } catch (caught) { opened?.close(); setError(say(caught, ar, "guest")); } finally { setBusy(false); }
  };

  // phone: the number whose card goes, from the card on screen or typed on the delete page.
  const remove = async (phone: string) => {
    if (busy) return;
    setBusy(true); setError(null); setState((now) => ({ ...now, remove: "saving" }));
    try {
      await ownerPost(businessId, pageId, "/loyalty/remove-guest", { phone });
      setState((now) => ({ ...now, remove: "saved" }));
      setDeleting(false); setFound(null); setTyped("");
      if (view) back();
      tell({ title: tr("Card deleted", "تم حذف البطاقة"), line: tr("Its stamps and history are gone.", "حُذفت أختامها وسجلها.") });
      onCardsChanged();
    } catch (caught) {
      setState((now) => ({ ...now, remove: "failed" }));
      setDeleting(false); setError(say(caught, ar, "guest"));
    } finally { setBusy(false); }
  };

  const card = found?.kind === "found" ? found.card : null;
  const name = card?.firstName ?? null;
  // The number being deleted: the one found, or the one typed on the delete page.
  const deletes = view === "delete" ? typed.trim() : found && found.kind !== "none" ? found.phone : "";
  const sheet = deleting && !!deletes && (
    <BottomSheet locale={locale} onClose={() => setDeleting(false)}>
      <div className="grid gap-3 px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <SheetTitle className="text-lg font-semibold">{view === "delete" ? <>{tr("Delete the card for ", "حذف بطاقة ")}<bdi dir="ltr">{deletes}</bdi>{tr("?", "؟")}</>
          : name ? tr(`Delete ${name}'s card?`, `حذف بطاقة ${name}؟`) : tr("Delete this card?", "حذف هذه البطاقة؟")}</SheetTitle>
        <p className="text-sm">{card
          ? tr(`The ${stampsWords(card.stamps, false)} and the history are deleted. You can't get them back.`, `سيُحذف ${stampsWords(card.stamps, true)} والسجل. لا يمكن استرجاعها.`)
          : tr("The card, its stamps and history are deleted. You can't get them back.", "ستُحذف البطاقة وأختامها وسجلها. لا يمكن استرجاعها.")}</p>
        <Button type="button" variant="destructive" size="touch-lg" className="w-full text-base" data-help="loyalty.remove-confirm" disabled={busy} onClick={() => void remove(deletes)}>{tr("Delete the card", "احذف البطاقة")}</Button>
        <Button type="button" variant="secondary" size="touch-lg" className="w-full text-base" onClick={() => setDeleting(false)}>{tr("Keep it", "الاحتفاظ بها")}</Button>
      </div>
    </BottomSheet>
  );
  const deleteLine = <Line name={tr("Delete this card", "حذف هذه البطاقة")} tone="danger" data-help="loyalty.remove" onClick={() => setDeleting(true)} />;
  const sendLine = (label: string) => <>
    <Line name={label} disabled={busy} onClick={() => void send()} />
    {chat && <a className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4" href={chat} target="_blank" rel="noreferrer" onClick={() => setChat(null)}>{tr("Open WhatsApp", "فتح واتساب")}</a>}
  </>;
  const failed = error && <p role="alert" className="text-sm text-destructive">{error}</p>;
  const numberBox = (
    <div className="relative">
      <Input id="loyalty-find" data-help="loyalty.fix-phone" type="tel" inputMode="tel" autoComplete="off" dir="ltr" value={typed} placeholder="01x xxxx xxxx"
        aria-label={tr("Customer's phone number", "رقم هاتف العميل")} className="h-12 pe-12 text-base font-semibold rtl:text-right"
        onChange={(event) => { setTyped(plainBox(event.target)); clear(); }} />
      {typed && <Button type="button" variant="secondary" size="touch-icon" aria-label={tr("Clear", "مسح")} className="absolute end-0.5 top-0.5"
        onClick={() => { setTyped(""); clear(); }}><X aria-hidden="true" className="size-5" /></Button>}
    </div>
  );

  if (view === "move" && found?.kind === "found") {
    return <>
      <MoveCard businessId={businessId} pageId={pageId} locale={locale} phone={found.phone} card={found.card} reward={reward} needed={needed} back={back} tell={tell}
        onMoved={(phone, next, merged) => { setTyped(phone); setFound({ kind: "found", phone, card: next }); setChat(null); setError(null); if (merged) onCardsChanged(); }}
        sendLine={sendLine(tr("Send the card to the new number", "إرسال البطاقة إلى الرقم الجديد"))} deleteLine={deleteLine} failed={failed} />
      {sheet}
    </>;
  }

  if (view === "delete") {
    return (
      <div className="nx-open grid content-start gap-4" data-testid="loyalty-delete">
        <span hidden data-help-report="loyalty.remove-confirm" data-help-state={state.remove} />
        <SubHead ar={ar} title={tr("Delete a card", "حذف بطاقة")} onBack={back} />
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); if (typed.trim()) { setError(null); setDeleting(true); } }}>
          <label htmlFor="loyalty-find" className="text-sm font-semibold">{tr("Customer's number", "رقم العميل")}</label>
          {numberBox}
          <p className="text-sm text-muted-foreground">{tr("While stamps are off a card can't be shown, only deleted.", "والأختام متوقفة لا يمكن عرض البطاقة، فقط حذفها.")}</p>
          <Button type="submit" variant="destructive" size="touch-lg" className="w-full text-base" disabled={busy || !typed.trim()}>{tr("Delete the card", "احذف البطاقة")}</Button>
        </form>
        {failed}
        {sheet}
      </div>
    );
  }

  const days = summary && summary.days.length > 0;
  const lastDays = !found && summary && (program.enabled || days) && (
    <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Last 14 days", "آخر ١٤ يومًا")} data-help="tour.loyalty.summary">
      <h2 className="font-semibold">{tr("Last 14 days", "آخر ١٤ يومًا")}</h2>
      <p className="text-sm text-muted-foreground">{tr(`${enCount(summary.cards, "guest card")} in total.`, `إجمالي بطاقات العملاء: ${summary.cards}.`)}</p>
      {summary.days.length ? (
        <table className="w-full text-sm">
          <thead><tr className="text-start text-muted-foreground"><th className="text-start font-normal">{tr("Day", "اليوم")}</th><th className="text-start font-normal">{tr("Stamps", "الأختام")}</th><th className="text-start font-normal">{tr("Free items", "الهدايا")}</th><th className="text-start font-normal">{tr("Undone", "مُلغاة")}</th></tr></thead>
          <tbody>{summary.days.map((day) => <tr key={day.day}><td dir="ltr" className="text-start">{day.day}</td><td>{day.stamps}</td><td>{day.rewards}</td><td>{day.undone}</td></tr>)}</tbody>
        </table>
      ) : <p className="text-sm">{tr("No stamps yet.", "لا توجد أختام بعد.")}</p>}
      {summary.cashiers.length > 0 && <p className="text-sm">{summary.cashiers.map((cashier) => tr(`${cashier.name}: ${enCount(cashier.stamps, "stamp")}, ${enCount(cashier.rewards, "free item")}`, `${cashier.name}: ${arCount(cashier.stamps, ["ختم واحد", "ختمان", "أختام", "ختمًا"])}، ${arCount(cashier.rewards, ["هدية واحدة", "هديتان", "هدايا", "هدية"])}`)).join(" · ")}</p>}
      {summary.flags?.length ? <ul className="grid gap-1 text-sm" aria-label={tr("Stamps to check", "أختام تحتاج مراجعة")}>{summary.flags.map((flag) => <li key={`${flag.day}${flag.name}${flag.last3}`}>
        {tr(`Check: ${flag.name} gave ${flag.firstName ?? ""} •••${flag.last3} ${enCount(flag.stamps, "stamp")} in 7 days (${flag.day}).`, `راجع: ${flag.name} أعطى ${flag.firstName ?? ""} •••${flag.last3} ${arCount(flag.stamps, ["ختم واحد", "ختمين", "أختام", "ختمًا"])} في ٧ أيام (${flag.day}).`)}</li>)}</ul> : null}
    </section>
  );

  if (!program.enabled) {
    return (
      <div className="grid gap-4" data-testid="loyalty-off">
        <span hidden data-help-report="loyalty.remove-confirm" data-help-state={state.remove} />
        <div className="grid gap-2 py-6 text-center">
          <p className="text-lg font-semibold">{tr("Stamps are off", "الأختام متوقفة")}</p>
          <p className="text-sm text-muted-foreground">{!summary || summary.cards === 0 ? tr("No customer has a card yet.", "لا يوجد عميل لديه بطاقة بعد.")
            : ar ? `${arCount(summary.cards, ["عميل واحد لديه", "عميلان لديهما", "عملاء لديهم", "عميلًا لديهم"])} بطاقة. أختامهم محفوظة حتى تشغّل الأختام من جديد.`
              : `${summary.cards} ${summary.cards === 1 ? "customer has" : "customers have"} a card. Their stamps are kept for when you turn stamps on again.`}</p>
        </div>
        <Button type="button" size="touch-lg" className="w-full text-base" onClick={turnOn}>{tr("Turn stamps on", "تشغيل الأختام")}</Button>
        <div className="border-t"><Line name={tr("Delete a customer's card", "حذف بطاقة عميل")} onClick={() => { setTyped(""); clear(); openView("delete"); }} /></div>
        {lastDays}
      </div>
    );
  }

  const date = (at: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", { ...options, ...(card?.timezone ? { timeZone: card.timezone } : {}) }).format(new Date(at));
  const lastAt = card?.stampDates?.at(-1) ?? card?.lastStampAt ?? null;
  const recent = lastAt !== null && Date.now() - Date.parse(lastAt) < 6 * 86_400_000;
  const lastStamp = lastAt && card ? `${dateClockTime(lastAt, locale, recent ? { weekday: "long" } : { day: "numeric", month: "long" }, card.timezone)}${card.timezone ? ` (${zoneWords(card.timezone, locale)})` : ""}` : null;
  const by = card?.lastStampBy;
  const give = card ? pressed(card, needed, "give") : null;

  return (
    <div className="grid gap-3" data-help-report="loyalty.fix-card" data-help-state={state.fix}>
      {/* The delete sheet closes when it is answered, so the lesson hears the answer here. */}
      <span hidden data-help-report="loyalty.remove-confirm" data-help-state={state.remove} />
      <form className="grid gap-3" onSubmit={(event) => void find(event)} data-help="tour.loyalty.fix">
        {!found && <label htmlFor="loyalty-find" className="text-sm font-medium">{tr("Is a customer asking about their stamps?", "هل يسأل عميل عن أختامه؟")}</label>}
        {numberBox}
        {!found && <Button type="submit" size="touch-lg" className="w-full text-base" data-help="loyalty.fix-find" disabled={busy || !typed.trim()}>{busy ? tr("Looking…", "جارٍ البحث…") : tr("Find", "بحث")}</Button>}
      </form>
      {failed}

      {found?.kind === "none" && (
        <div className="grid gap-2 py-6 text-center" data-testid="loyalty-no-card">
          <p className="text-lg font-semibold">{tr("No card for this number", "لا توجد بطاقة لهذا الرقم")}</p>
          <p className="text-sm text-muted-foreground">{tr("A card starts with the first stamp. If they changed their number, search the old one.", "تبدأ البطاقة مع أول ختم. إذا غيّر العميل رقمه، ابحث بالرقم القديم.")}</p>
        </div>
      )}
      {found?.kind === "off" && deleteLine}

      {card && found?.kind === "found" && <>
        <CustomerCard ar={ar} card={card} firstName={card.firstName} last3={card.last3} reward={reward} fresh={found.fresh ?? null} />
        {(lastStamp || by || card.rewardDates?.length) ? <div className="grid gap-0.5 text-sm text-muted-foreground">
          {(lastStamp || by) && <p>{[lastStamp ? tr(`Last stamp: ${lastStamp}`, `آخر ختم: ${lastStamp}`) : tr("Last stamp", "آخر ختم"), by ? tr(`by ${by}`, `من ${by}`) : ""].filter(Boolean).join(tr(", ", "، "))}</p>}
          {card.rewardDates?.[0] && <p>{tr(`Last ${bareName(reward)}: ${date(card.rewardDates[0], { day: "numeric", month: "long" })}`, `آخر هدية: ${date(card.rewardDates[0], { day: "numeric", month: "long" })}`)}</p>}
        </div> : null}
        <div className="grid grid-cols-2 gap-2" data-help="loyalty.fix-card">
          <Button type="button" size="touch-lg" className="col-span-2 w-full text-base" disabled={busy || !pressed(card, needed, "add")} onClick={() => press("add")}>{tr("+ Add a stamp", "+ إضافة ختم")}</Button>
          <Button type="button" variant="secondary" size="touch-lg" className={card.rewardsReady > 0 ? "col-span-2 text-base" : "text-base"} disabled={busy || !pressed(card, needed, "remove")} onClick={() => press("remove")}>{tr("− Remove one", "− إنقاص ختم")}</Button>
          {card.rewardsReady > 0
            ? <Button type="button" variant="secondary" size="touch-lg" className="col-span-2 h-auto text-base whitespace-normal" disabled={busy} onClick={() => press("take")}>{tr(`Take the ${bareName(reward)} back`, `سحب: ${reward}`)}</Button>
            : <Button type="button" variant="secondary" size="touch-lg" className="h-auto text-base whitespace-normal" disabled={busy || !give} onClick={() => press("give")}>{tr(`Give ${inSentence(reward)}`, `إعطاء ${reward}`)}</Button>}
        </div>
        <div className="border-t">
          {sendLine(tr("Send the card on WhatsApp", "إرسال البطاقة على واتساب"))}
          <Line name={tr("Move to a new number", "نقل إلى رقم جديد")} onClick={() => { tell(null); openView("move"); }} />
          {deleteLine}
        </div>
      </>}
      {sheet}

      {lastDays}
    </div>
  );
}
