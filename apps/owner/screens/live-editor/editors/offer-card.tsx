// Owns one card of the offers list: the offer, its Edit and End offer buttons, and the question the card turns into
// before an offer ends (ending cannot be undone). Excludes which card asks and the request itself (offers-editor.tsx).
import { useEffect, useRef } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { pick, type Locale } from "../copy";
import type { OfferPage, OfferSchedule } from "./offers-api";

/** What ending takes from guests: an offer they see, one that has not started (or was never published), or one whose time is over. */
export function endOfferWarning(offer: Pick<OfferSchedule, "state" | "startsAtUtc" | "endsAtUtc">, locale: Locale, now = Date.now()): string {
  if (offer.state === "draft" || offer.state === "scheduled" || (offer.startsAtUtc && Date.parse(offer.startsAtUtc) > now)) {
    return pick(locale, "It won’t start. You can’t turn it back on.", "لن يبدأ، ولا يمكنك تشغيله مرة أخرى.");
  }
  if (offer.endsAtUtc && Date.parse(offer.endsAtUtc) <= now) return pick(locale, "You can’t turn it back on.", "لا يمكنك تشغيله مرة أخرى.");
  return pick(locale, "Guests stop seeing it. You can’t turn it back on.", "لن يراه العملاء بعد ذلك، ولا يمكنك تشغيله مرة أخرى.");
}

/** When a later offer starts, in the page's time zone; null unless it is published and still waiting. A page that was never
 *  published shows guests nothing, so it is not promised "by itself". */
export function offerStartsLine(offer: Pick<OfferSchedule, "state" | "startsAtUtc">, page: OfferPage, locale: Locale, now = Date.now()): string | null {
  const start = offer.startsAtUtc ? Date.parse(offer.startsAtUtc) : NaN;
  if (offer.state !== "scheduled" || !(start > now)) return null;
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB",
    { day: "numeric", month: locale === "ar" ? "long" : "short", timeZone: page.timezone }).format(start);
  return page.neverPublished
    ? pick(locale, `Starts on ${date}. Guests see it once your page is published.`, `يبدأ يوم ${date}. يراه العملاء بعد نشر صفحتك.`)
    : pick(locale, `Starts by itself on ${date}`, `يبدأ تلقائيًا يوم ${date}`);
}

/** The day an offer ends, on the café's clock; null when it has no end. */
export function offerEndsLine(offer: Pick<OfferSchedule, "endsAtUtc">, page: OfferPage, locale: Locale): string | null {
  const end = offer.endsAtUtc ? Date.parse(offer.endsAtUtc) : NaN;
  if (Number.isNaN(end)) return null;
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB",
    { day: "numeric", month: locale === "ar" ? "long" : "short", timeZone: page.timezone }).format(end);
  return pick(locale, `Ends on ${date}`, `ينتهي يوم ${date}`);
}

type Props = {
  locale: Locale; offer: OfferSchedule; name: string; products: string; summary: string;
  /** Only the way to end it, as "Name and more" shows it under the offer's own fields. */
  bare?: boolean;
  starts?: string | null | undefined;
  ends?: string | null | undefined;
  /** Why guests cannot order it, when they cannot. */
  blocked?: string | null | undefined;
  asking: boolean; ending: boolean; error: string | null;
  onEdit?: (() => void) | undefined; onAsk: () => void; onKeep: () => void; onEnd: () => void;
};

export function OfferCard({ locale, offer, name, products, summary, starts, ends, blocked, asking, ending, error, onEdit, onAsk, onKeep, onEnd, bare }: Props) {
  const keep = useRef<HTMLButtonElement>(null);
  const endOfferButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const askedAt = useRef(0);
  // Keep takes the focus when the card asks; End offer takes it back when the owner keeps the offer.
  useEffect(() => {
    if (asking) { askedAt.current = Date.now(); keep.current?.focus(); }
    else if (returning.current) { returning.current = false; endOfferButton.current?.focus(); }
  }, [asking]);

  function keepOffer() {
    if (ending) return;
    returning.current = true;
    onKeep();
  }
  // The confirm button appears under the finger that asked: a double tap must not answer.
  function endOffer() {
    if (Date.now() - askedAt.current >= 400) onEnd();
  }

  const question = `offer-end-${offer.id}`;
  return (
    <div className={bare ? "grid gap-2" : "grid gap-2 rounded-lg border p-3"} data-help="offers.card" data-help-item={offer.id} onKeyDown={asking ? (event) => {
      if (event.key !== "Escape") return;
      // Escape answers Keep; without this it would close the whole offers window.
      event.preventDefault();
      event.stopPropagation();
      keepOffer();
    } : undefined}>
      {!bare && <div className="flex items-center justify-between gap-2 text-sm">
        {/* the card leads with the offer's own title, as guests see it; the products follow */}
        <span className="grid min-w-0"><span className="font-medium">{name}</span>{products && <span className="truncate text-xs text-muted-foreground">{products}</span>}</span>
        <span className="tabular-nums">{summary}</span>
      </div>}
      {asking ? (
        <div data-help="offers.end.confirm" className="grid gap-2">
          <div key="question" className="grid gap-1 border-t pt-3">
            <p id={question} className="text-sm font-medium">{pick(locale, "End this offer now?", "هل تريد إنهاء العرض الآن؟")}</p>
            <p id={`${question}-warning`} className="text-balance text-sm text-muted-foreground">{endOfferWarning(offer, locale)}</p>
          </div>
          <div key="answers" className="flex gap-2">
            <Button ref={keep} type="button" variant="outline" className="min-h-11 flex-1" aria-describedby={`${question} ${question}-warning`} disabled={ending} onClick={keepOffer}>{pick(locale, "Keep", "إبقاء")}</Button>
            <Button type="button" variant="destructive" className="min-h-11 flex-1" disabled={ending} focusableWhenDisabled onClick={endOffer}>{pick(locale, "End offer", "إنهاء العرض")}</Button>
          </div>
          {error && <p key="error" role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
      ) : (
        <>
        {blocked && <p key="blocked" className="text-sm font-medium text-destructive">{blocked}</p>}
        {starts && <p key="starts" className="text-sm font-medium">{starts}</p>}
        {ends && <p key="ends" className="text-sm text-muted-foreground">{ends}</p>}
        <div key="actions" className="flex gap-2">
          {onEdit && <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={onEdit}>{pick(locale, "Edit", "تعديل")}</Button>}
          <Button ref={endOfferButton} type="button" variant={bare ? "secondary" : "ghost"} className={bare ? "min-h-12 flex-1 font-semibold text-destructive hover:text-destructive" : "min-h-11 flex-1"} onClick={onAsk}>{bare ? pick(locale, "End this offer", "أنهِ هذا العرض") : pick(locale, "End offer", "إنهاء العرض")}</Button>
        </div>
        </>
      )}
    </div>
  );
}
