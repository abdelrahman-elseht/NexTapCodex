// The services screen's list: the card as guests see it, front and back, the ticked services, ideas to add with one press
// and "Add your own service". Excludes what a press changes (services.tsx).
import { ChevronRight, Plus } from "lucide-react";
import { Checkbox } from "@/apps/shared/components/ui/checkbox";
import { Button } from "@/apps/shared/components/ui/button";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { imageUrl } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { useSetup, useStepFrame } from "../step";
import { isolate, PartPicture } from "./part-picture";
import { ideaOf, rowNote, servicesCopy, shownTitle, type IdeaRow, type ServiceRow } from "./services-data";

/** One service card cut out of the drawn page, on its front or turned to its back. */
export const cardFace = (turned: boolean) => (doc: Document): HTMLElement | null => {
  const toggle = doc.querySelector<HTMLInputElement>(".flip .flip-toggle");
  if (toggle) toggle.checked = turned;
  return isolate(doc, ".flip");
};
const front = cardFace(false);
const back = cardFace(true);
/** A service card's height over its width (site.css .flip). */
export const CARD_RATIO = 274 / 276;

export function ServicesList({ rows, ideas, html, hasPicture, example, writing, onToggle, onOpen, onIdea, onOwn, onContinue }: {
  rows: ServiceRow[]; ideas: IdeaRow[]; html: string | null; hasPicture: boolean; /** The picture is of no card of theirs. */ example: boolean; writing: ReadonlySet<string>;
  onToggle: (row: ServiceRow) => void; onOpen: (row: ServiceRow) => void; onIdea: (idea: IdeaRow) => void; onOwn: () => void; onContinue: () => void;
}) {
  const { locale, model, ctx } = useSetup();
  const t = servicesCopy(locale);
  const currency = currencyLabel(pageCurrency(model), locale);
  useStepFrame({ onPrimary: onContinue });
  const found = rows.length > 0 && rows.every((row) => row.option?.source === "detected");
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{t.title}</h1>
      {hasPicture && (
        <div className="grid grid-cols-2 gap-3">
          {([[front, example ? t.example : t.front], [back, t.back]] as const).map(([prepare, caption]) => (
            <figure key={caption} className="grid gap-1.5">
              <PartPicture html={html} prepare={prepare} ratio={CARD_RATIO} label={caption} />
              <figcaption className="text-center text-sm text-muted-foreground">{caption}</figcaption>
            </figure>
          ))}
        </div>
      )}
      {rows.length > 0 && (
        <section className="grid">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-semibold text-muted-foreground">{found ? t.found : t.yours}</h2>
            <p className="text-xs text-muted-foreground">{t.ticked}</p>
          </div>
          <ul>
            {rows.map((row) => {
              const name = shownTitle(row.card, model.language, locale) || t.untitled;
              const Icon = ideaOf(row.id)?.icon;
              const url = imageUrl(ctx, row.card.image);
              return (
                <li key={row.id} data-service={row.id} data-ticked={row.on} className="flex min-h-16 items-center gap-3 border-b py-2">
                  <Checkbox data-help="tour.setup.services.tick" checked={row.on} onCheckedChange={() => onToggle(row)} aria-label={name} className="size-7 rounded-lg [&_svg]:size-5!" />
                  <button type="button" data-help="tour.setup.services.open" onClick={() => onOpen(row)} aria-label={t.open(name)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-start transition-transform active:scale-[0.98] motion-reduce:transition-none">
                    <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
                      {url ? <img src={url} alt="" className="size-full object-cover" /> : Icon ? <Icon className="size-5" /> : <Plus className="size-5" />}
                    </span>
                    <span className="grid min-w-0 flex-1">
                      <span dir="auto" className="truncate text-start text-base font-semibold">{name}</span>
                      <span className="text-sm text-muted-foreground" {...(writing.has(row.id) ? { role: "status" } : {})}>{writing.has(row.id) ? t.writing : rowNote(row.card, currency, locale)}</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-5 shrink-0 rtl:-scale-x-100" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {ideas.length > 0 && (
        <section className="grid">
          <h2 className="text-sm font-semibold text-muted-foreground">{t.ideas}</h2>
          <ul>
            {ideas.map((idea) => (
              <li key={idea.id} className="border-b">
                <button type="button" data-idea={idea.id} data-help="tour.setup.services.idea" onClick={() => onIdea(idea)} aria-label={t.add(idea.title)} className="flex min-h-16 w-full items-center gap-3 py-2 text-start transition-transform active:scale-[0.98] motion-reduce:transition-none">
                  <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted"><idea.icon className="size-5" /></span>
                  <span className="min-w-0 flex-1 text-base font-semibold">{idea.title}</span>
                  <Plus aria-hidden="true" className="size-5 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Button type="button" variant="secondary" size="touch" className="h-13 w-full rounded-xl text-base font-semibold" data-help="tour.setup.services.own" onClick={onOwn}><Plus aria-hidden="true" />{t.own}</Button>
    </>
  );
}
