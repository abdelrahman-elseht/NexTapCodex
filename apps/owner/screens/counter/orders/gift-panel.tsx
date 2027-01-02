// The customer's gift on the cashier's open order (routes/owner-counter-gift.ts): a quiet "Has a gift: <name>" with "Use", only
// when their card had one ready as the order was sent. "Use" opens the panel, which first shows the gift and both
// totals and spends nothing. A cashier then asks the customer (they approve on their own phone) or scans their code; a
// signed-in manager uses it after a confirm. While a request waits it counts down to `until` and can be taken back. The
// request and the gift are the Worker's (order-gift/store.ts), so they are still here after the order is closed and opened.
// A second press while one is on its way does nothing, and a lost answer is checked before anything is sent again; the
// Worker puts one gift on an order however often it is asked.
import { useEffect, useRef, useState } from "react";
import { Gift } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { giftedOrder, giftMark, setOrderGift, useGiftReread, useOrderGift, type StaffGift } from "../../../order-gift/store";
import { GiftSummary } from "../../../order-gift/summary";
import { amount, giftReason, giftWords } from "../../../order-gift/words";
import type { CardStanding, PagerOrder } from "../../pager-order";
import { counterCall, type Answer } from "../counter-api";
import { canScanFreeCodes, FreeCodeScanner } from "../free-code-scan";
import { checkCalls, forgetCheck } from "./requests";

export type GiftPreview = { usable: boolean; reason?: string; gift?: { en: string; ar: string }; totalMinor?: number; withGiftMinor?: number; currency?: string };
export type Step = { at: "closed" } | { at: "loading" } | { at: "offline" } | { at: "unavailable" }
  | { at: "preview" | "confirm" | "scan"; preview: GiftPreview; note?: string | undefined };

type Props = { ar: boolean; base: string; order: PagerOrder & { id: string }; /** A signed-in manager: no customer approval needed. */ manager: boolean;
  /** Nothing new can be put on it: cancelled, or the customer has it. */ closed: boolean; cancelled: boolean; onSignedOut: () => void; /** A made-up order (requests.ts Place): the Worker is not asked about it. */ example?: boolean;
  /** For tests: the step the panel opens on. */ initial?: Step | undefined };

/** The gift ready on the customer's card as the order was sent, with its name where the order carries it (the Worker's `card`). */
export function readyGift(order: PagerOrder): { en: string; ar: string } | null {
  const card = order.card as (CardStanding & { gift?: { en: string; ar: string } }) | undefined;
  return card && card.ready > 0 ? { en: card.gift?.en ?? "", ar: card.gift?.ar ?? "" } : null;
}

const signedOut = (answer: Answer<unknown>) => !answer.ok && (answer.status === 401 || answer.error === "counter_required");
const previewOf = (body: Record<string, unknown>): GiftPreview | null => typeof body.usable === "boolean" ? body as unknown as GiftPreview : null;

export function GiftPanel({ ar, base, order, manager, closed, cancelled, onSignedOut, example, initial }: Props) {
  const t = giftWords(ar), id = order.id;
  const { gift, giftAsk } = useOrderGift(id);
  const [step, setStep] = useState<Step>(initial ?? { at: "closed" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const working = useRef(false);
  const at = (path: string) => `${base}/orders/${encodeURIComponent(id)}/${path}`;
  const waiting = giftAsk?.state === "waiting" && now < giftAsk.until;

  // the countdown only: nothing is asked of the Worker
  useEffect(() => {
    if (!waiting) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waiting, giftAsk?.until]);
  // once a request waits, what comes of it is said in the card, not under an open panel
  useEffect(() => { if (waiting) setStep({ at: "closed" }); }, [waiting]);
  // a line already said stays in the old language
  useEffect(() => { setNote(""); }, [ar]);

  /** The card check: what the Worker holds now. */
  const reread = async () => { forgetCheck(base, id); await checkCalls(base).check!(id).catch(() => null); };
  useGiftReread(example ? undefined : () => void reread());

  /** One request at a time, however fast it is pressed. */
  const once = async (work: () => Promise<void>) => {
    if (working.current) return;
    working.current = true; setBusy(true); setNote("");
    try { await work(); } finally { working.current = false; setBusy(false); }
  };

  const look = () => once(async () => {
    setStep({ at: "loading" });
    const answer = await counterCall<GiftPreview>(at("gift/preview"), {});
    if (signedOut(answer)) { onSignedOut(); return; }
    if (answer.ok && previewOf(answer.data as unknown as Record<string, unknown>)) { setStep({ at: "preview", preview: answer.data }); return; }
    // an older server has no such call
    setStep({ at: !answer.ok && answer.status === 404 ? "unavailable" : "offline" });
  });

  /** A refusal answers the fresh preview with it; a lost answer is checked first. */
  const refused = async (answer: Extract<Answer<unknown>, { ok: false }>, preview: GiftPreview) => {
    const fresh = previewOf(answer.body);
    if (fresh) { setStep({ at: "preview", preview: fresh, note: fresh.usable ? giftReason(answer.error, ar) : undefined }); return; }
    await reread();
    setStep({ at: "preview", preview, note: answer.status === 0 ? t.offline : giftReason(answer.error, ar) });
  };

  const apply = (preview: GiftPreview, code?: string) => once(async () => {
    const since = giftMark(id);
    const answer = await counterCall<{ gift: { en: string; ar: string }; totalMinor: number; currency: string; state: string; itemsOffMinor?: number }>(at("gift"),
      { expectTotalMinor: preview.withGiftMinor, ...(code ? { code } : {}) });
    if (signedOut(answer)) { onSignedOut(); return; }
    if (!answer.ok) { await refused(answer, preview); return; }
    const { gift: name, totalMinor, currency, state, itemsOffMinor } = answer.data;
    setOrderGift(id, { gift: { ...name, totalMinor, currency, state, itemsOffMinor } }, since);
    setStep({ at: "closed" });
  });

  const ask = (preview: GiftPreview) => once(async () => {
    const since = giftMark(id);
    const answer = await counterCall<StaffGift>(at("gift/ask"), { expectTotalMinor: preview.withGiftMinor });
    if (signedOut(answer)) { onSignedOut(); return; }
    if (!answer.ok) { await refused(answer, preview); return; }
    setOrderGift(id, answer.data, since);
    setNow(Date.now());
    setStep({ at: "closed" });
  });

  const takeBack = () => once(async () => {
    const since = giftMark(id);
    const answer = await counterCall<StaffGift>(at("gift/ask"), { cancel: true });
    if (signedOut(answer)) { onSignedOut(); return; }
    if (answer.ok) { setOrderGift(id, answer.data, since); setStep({ at: "closed" }); return; }
    setNote(t.notTakenBack);
    await reread();
  });

  if (gift) return <GiftSummary ar={ar} gift={gift} order={giftedOrder(order, gift, cancelled)} off={cancelled} western />;
  if (closed) return null;

  if (waiting) {
    const seconds = Math.max(0, Math.ceil((giftAsk.until - now) / 1000));
    return (
      <div className="grid gap-2 rounded-md border p-3" data-testid="gift-waiting">
        <p role="status" className="text-base font-medium">{t.waiting}</p>
        <p className="text-sm break-words">{t.gift((ar ? giftAsk.ar : giftAsk.en) || giftAsk.en)} · <bdi className="tabular-nums">{amount(giftAsk.withGiftMinor, giftAsk.currency, ar, true)}</bdi></p>
        <p className="text-sm text-muted-foreground"><span className="tabular-nums">{t.left(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`)}</span>{giftAsk.by && <> · {t.askedBy(giftAsk.by)}</>}</p>
        {note && <p role="alert" className="text-sm text-destructive">{note}</p>}
        <Button type="button" variant="outline" size="touch" disabled={busy} data-testid="gift-take-back" onClick={() => void takeBack()}>{t.takeBack}</Button>
      </div>
    );
  }

  const state = giftAsk?.state === "waiting" ? "expired" : giftAsk?.state;
  const last = state === "declined" ? t.declined : state === "expired" ? t.expired : state === "refused" ? t.refused(giftReason(giftAsk?.reason, ar)) : "";

  if (step.at === "closed") {
    const ready = readyGift(order), named = ready ? (ar ? ready.ar : ready.en) || ready.en || ready.ar : "";
    if (!ready && !last) return null;
    return (
      <div className="grid gap-1.5">
        {last && <p role="status" data-testid="gift-last" className="rounded-md bg-amber-100 p-2 text-sm font-medium text-amber-950">{last}</p>}
        {ready && <div className="flex min-h-11 items-center gap-2" data-testid="has-gift" data-help="tour.order.gift">
          <Gift aria-hidden="true" className="size-4.5 shrink-0" />
          <p className="min-w-0 flex-1 break-words">{t.has}{named && <>: <bdi className="font-semibold">{named}</bdi></>}</p>
          <Button type="button" variant="secondary" size="touch" className="px-3.5" data-testid="use-gift" data-help="tour.order.gift-use" aria-label={t.useNamed(named)} disabled={busy} onClick={() => void look()}>{t.use}</Button>
        </div>}
      </div>
    );
  }

  const close = <Button type="button" variant="ghost" size="touch" disabled={busy} data-testid="gift-close" onClick={() => setStep({ at: "closed" })}>{t.close}</Button>;
  if (step.at === "loading") return <p role="status" className="text-sm text-muted-foreground">{t.checking}</p>;
  if (step.at === "offline" || step.at === "unavailable") {
    return (
      <div className="grid gap-2 rounded-md border p-3" data-testid="gift-panel">
        <p role="alert" className="text-sm font-medium">{step.at === "offline" ? t.offline : t.unavailable}</p>
        {step.at === "offline" && <Button type="button" variant="outline" size="touch" disabled={busy} onClick={() => void look()}>{t.retry}</Button>}
        {close}
      </div>
    );
  }

  const { preview } = step;
  const name = (ar ? preview.gift?.ar : preview.gift?.en) || preview.gift?.en || "";
  const money = (minor: number | undefined) => minor === undefined ? "" : amount(minor, preview.currency ?? "", ar, true);
  if (step.at === "scan") {
    return <FreeCodeScanner ar={ar} byHand={t.orAsk} onCancel={() => setStep({ at: "preview", preview })}
      onCode={(code) => { setStep({ at: "preview", preview }); void apply(preview, code); }} />;
  }
  return (
    <div className="grid gap-2 rounded-md border p-3" data-testid="gift-panel" aria-live="polite">
      {name && <p className="text-base font-semibold break-words">{t.gift(name)}</p>}
      {!preview.usable ? <>
        <p role="status" data-testid="gift-reason" className="text-sm font-medium">{giftReason(preview.reason, ar)}</p>
        {close}
      </> : <>
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 tabular-nums">
          <dt>{t.now}</dt><dd>{money(preview.totalMinor)}</dd>
          <dt className="text-lg font-bold">{t.withGift}</dt><dd className="text-lg font-bold">{money(preview.withGiftMinor)}</dd>
        </dl>
        {step.note && <p role="alert" className="text-sm text-destructive">{step.note}</p>}
        {step.at === "confirm" ? <>
          <p className="text-sm font-medium">{t.confirm(name, money(preview.withGiftMinor))}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" size="touch-lg" disabled={busy} onClick={() => setStep({ at: "preview", preview })}>{t.cancel}</Button>
            <Button type="button" size="touch-lg" disabled={busy} data-testid="gift-use-confirm" onClick={() => void apply(preview)}>{t.useIt}</Button>
          </div>
        </> : <>
          {manager ? <Button type="button" size="touch-lg" className="w-full text-base" disabled={busy} data-testid="gift-use" onClick={() => setStep({ at: "confirm", preview })}>{t.useGift}</Button> : <>
            <Button type="button" size="touch-lg" className="w-full text-base" disabled={busy} data-testid="gift-ask" onClick={() => void ask(preview)}>{t.ask}</Button>
            {canScanFreeCodes() && <Button type="button" variant="secondary" size="touch-lg" className="w-full text-base" disabled={busy} data-testid="gift-scan" onClick={() => setStep({ at: "scan", preview })}>{t.scan}</Button>}
            <p className="text-xs text-muted-foreground">{t.askHow}</p>
          </>}
          {close}
        </>}
      </>}
    </div>
  );
}
