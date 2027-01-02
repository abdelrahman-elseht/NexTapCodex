// What customers say, on the "place" screen: each review of the page as a row, and the window that adds, changes or
// removes one (stars, what was said, the name; a note written in the app stays). A half-written new one is kept on this
// phone. Excludes the guest page's review cards.
import { useState } from "react";
import { Pencil, Plus, Quote, Star } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { pick } from "@/apps/owner/screens/live-editor/copy";
import { StarPicker } from "@/apps/owner/screens/live-editor/editors/controls";
import type { ProfileReview } from "@/apps/owner/screens/live-editor/profile-model";
import { TextBox, WordsBox } from "@/apps/owner/screens/live-editor/question-screen/answers";
import { useSetup } from "../step";
import { SetupSheet } from "./setup-sheet";
import { useKept } from "./use-look-colours";

type Typed = { rating: number; quote: string; author: string };
const NEW: Typed = { rating: 5, quote: "", author: "" };

export const starsOf = (review: Pick<ProfileReview, "rating">): number => Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5)));

/** The review as it is saved: what was not on this window (a note, other languages, tenths of a star left as they were) stays. */
export function reviewWith(before: ProfileReview | undefined, typed: Typed): ProfileReview {
  const rating = before && starsOf(before) === typed.rating && before.rating ? before.rating : String(typed.rating);
  return { ...before, rating, quote: typed.quote.trim(), author: typed.author.trim() };
}

export function PlaceReviews() {
  const { locale, model, update } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const reviews = model.testimonials;
  /** The review being changed (`at`), or a new one (null); closed when undefined. */
  const [at, setAt] = useState<number | null | undefined>(undefined);
  const [edited, setEdited] = useState<Typed>(NEW);
  const [kept, keep] = useKept<Typed>("review", NEW);
  const adding = at === null;
  const typed = adding ? kept : edited;
  const type = (change: Partial<Typed>) => (adding ? keep : setEdited)({ ...typed, ...change });
  const ready = Boolean(typed.quote.trim() && typed.author.trim());

  function openAt(index: number) {
    const review = reviews[index]!;
    setEdited({ rating: starsOf(review), quote: review.quote, author: review.author });
    setAt(index);
  }
  function save() {
    if (at === undefined || !ready) return;
    update((current) => ({
      ...current,
      testimonials: at === null ? [...current.testimonials, reviewWith(undefined, typed)] : current.testimonials.map((review, index) => (index === at ? reviewWith(review, typed) : review)),
    }));
    if (at === null) keep(NEW);
    setAt(undefined);
  }
  function remove() {
    update((current) => ({ ...current, testimonials: current.testimonials.filter((_, index) => index !== at) }));
    setAt(undefined);
  }

  return (
    <section className="grid gap-1" aria-label={t("What customers say", "ماذا يقول العملاء")}>
      <h2 className="text-sm font-semibold text-muted-foreground">{t("What customers say", "ماذا يقول العملاء")}</h2>
      <ul data-reviews>
        {reviews.map((review, index) => (
          <li key={index} className="flex min-h-16 items-center gap-3 border-b py-2">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><Quote className="size-5" /></span>
            <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => openAt(index)} className="grid min-w-0 flex-1 text-start">
              <span dir="auto" className="line-clamp-2 text-start font-semibold">{review.quote}</span>
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <span className="flex shrink-0">{Array.from({ length: starsOf(review) }, (_, star) => <Star key={star} className="size-3.5 fill-current" />)}</span>
                <span aria-hidden="true">·</span>
                <bdi className="truncate">{review.author}</bdi>
              </span>
            </button>
            <button type="button" aria-label={t(`Change the review by ${review.author}`, `عدّل رأي ${review.author}`)} onClick={() => openAt(index)}
              className="flex size-11 shrink-0 items-center justify-center rounded-[10px] border transition-transform active:scale-95 motion-reduce:transition-none">
              <Pencil aria-hidden="true" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" size="touch" data-add-review data-help="tour.setup.place.review" className="mt-1 h-13 w-full rounded-xl text-base font-semibold" onClick={() => setAt(null)}>
        <Plus aria-hidden="true" />{t("Add a review", "أضف رأي عميل")}
      </Button>
      <SetupSheet open={at !== undefined} locale={locale} title={adding ? t("Add a review", "أضف رأي عميل") : t("Change the review", "عدّل الرأي")} onClose={() => setAt(undefined)}>
        <div className="grid gap-1">
          <span className="text-sm font-medium">{t("Stars", "النجوم")}</span>
          <StarPicker locale={locale} value={typed.rating} onChange={(rating) => type({ rating })} />
        </div>
        <WordsBox id="setup-review-quote" label={t("What the customer said", "ماذا قال العميل")} dir="auto" rows={3} value={typed.quote} onChange={(event) => type({ quote: event.target.value })} />
        <TextBox id="setup-review-author" label={t("Name", "الاسم")} dir="auto" enterKeyHint="done" value={typed.author} onChange={(event) => type({ author: event.target.value })} />
        <Button type="button" size="touch" data-save-review disabled={!ready} className="h-[52px] rounded-xl text-base font-semibold" onClick={save}>
          {adding ? t("Add the review", "أضف الرأي") : t("Save", "حفظ")}
        </Button>
        {!adding && <Button type="button" variant="link" className="min-h-11 text-destructive" onClick={remove}>{t("Remove the review", "احذف الرأي")}</Button>}
      </SetupSheet>
    </section>
  );
}
