// Owns the offers step: the offers already running or scheduled (ticked; unticking one ends it) and a few suggestions the app derives
// from the saved menu (unticked, shown as suggestions, not on the menu). Nothing ticked means no new offer. Excludes the rules
// (offers.ts), saving (use-offers.ts) and the offers editor.
import { CheckCard } from "../check-card";
import type { OnboardingCopy } from "../copy";
import { discountLine, offerTitle, type OfferIdea } from "../offers";
import type { OfferSchedule } from "@/apps/owner/screens/live-editor/editors/offers-api";
import type { Locale } from "../types";
import type { OffersPhase } from "../use-offers";

type Props = {
  t: OnboardingCopy; locale: Locale; phase: OffersPhase; running: OfferSchedule[]; ideas: OfferIdea[]; kept: ReadonlySet<string>; ticked: ReadonlySet<string>; saving: boolean; failed: boolean;
  onRunning: (id: string) => void; onIdea: (id: string) => void;
};

export function OffersStep({ t, locale, phase, running, ideas, kept, ticked, saving, failed, onRunning, onIdea }: Props) {
  const o = t.offers;
  const money = (minor: number) => (minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-US", { maximumFractionDigits: 2 });
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold leading-snug">{o.title}</h1>
      {running.length > 0 && (
        <section className="grid gap-2" aria-label={o.running}>
          <h2 className="text-sm font-semibold text-muted-foreground">{o.running}</h2>
          {running.map((offer) => (
            <CheckCard key={offer.id} id={offer.id} checked={kept.has(offer.id)} onChange={() => onRunning(offer.id)} title={offerTitle(offer, locale)} note={discountLine(offer.draft, locale)} />
          ))}
        </section>
      )}
      {ideas.length > 0 && (
        <section className="grid gap-2" aria-label={o.suggested}>
          <h2 className="text-sm font-semibold text-muted-foreground">{o.suggested}</h2>
          {ideas.map((idea) => (
            <CheckCard key={idea.id} id={idea.id} checked={ticked.has(idea.id)} onChange={() => onIdea(idea.id)} title={o.ideas[idea.id]}
              note={[(locale === "ar" ? idea.draft.titleAr : idea.draft.title) ?? "", discountLine(idea.draft, locale), o.days(idea.days), idea.save > 0 ? o.save(money(idea.save)) : ""].filter(Boolean).join(" · ")} />
          ))}
          <p className="text-xs text-muted-foreground">{o.hint}</p>
        </section>
      )}
      {phase === "ready" && running.length === 0 && ideas.length === 0 && <p className="text-sm text-muted-foreground">{o.nothing}</p>}
      {phase === "loading" && <p role="status" className="text-sm text-muted-foreground">{t.loading}</p>}
      {saving && <p role="status" className="text-sm text-muted-foreground">{o.saving}</p>}
      {failed && <p role="alert" className="text-sm text-red-700">{o.saveFailed}</p>}
    </div>
  );
}
