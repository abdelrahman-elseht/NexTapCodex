// Owns the window behind an item's "Served" box, "When is this served?": the same as its categories, all day, or its own
// times; choosing one of the first two clears the ticks. With no times made it offers New time, and comes back with the new
// one ticked. It changes nothing itself: the screen saves (../use-menu-times-save.ts). Lazy loaded (lazy.tsx).
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Check, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { FeatureLock, lockedByPro, lockedTier, ProLock, type PlanFeatureState } from "@/apps/owner/plan-features";
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import type { CatalogCategory, CatalogProduct, Locale } from "../catalog-model";
import { nameOf, ProductThumb } from "../product-row";
import { categoriesOf, categoryName, followedWords, fromCategories } from "../served-view";
import { addButton, BottomSheet, SheetFrame } from "../sheet-parts";
import { cafeDate, sameTimes } from "./model";
import { TimeSheet, type TypedTime } from "./time-sheet";
import { andWords, hoursWords, say, timeName } from "./words";

type Props = {
  businessId: string; pageId: string; locale: Locale; pageLanguage: Locale | undefined;
  product: CatalogProduct; categories: CatalogCategory[]; times: MenuTime[];
  plan: PlanFeatureState | null | undefined;
  /** The café's clock: "today" is its day, for a new time's dates. */
  timeZone: string;
  /** The New time window is open in place of this one. It is in the address, so Back returns here. */
  making: boolean; onNewTime: () => void; onMade: () => void;
  /** Keeps what New time holds when Back closes it. */
  typed: RefObject<TypedTime | null>;
  onAddTime: (time: MenuTime) => void;
  /** null: the same as its categories; []: all day; else its own times. */
  onSave: (times: string[] | null) => void;
  onClose: () => void; onDirty?: ((dirty: boolean) => void) | undefined;
};

export default function ServedSheet({ businessId, pageId, locale, pageLanguage, product, categories, times, plan, timeZone, making, onNewTime, onMade, typed, onAddTime, onSave, onClose, onDirty }: Props) {
  // Undefined until a press: the window then shows what is stored, also after it was loaded anew.
  const [picked, setPicked] = useState<string[] | null | undefined>(undefined);
  const stored = product.times ?? null;
  const now = picked === undefined ? stored : picked;
  const dirty = picked !== undefined && !sameTimes(picked, stored);
  // Said again when New time closes: it reports "nothing typed" for itself as it goes.
  useEffect(() => { onDirty?.(dirty); }, [dirty, making]);
  useEffect(() => () => onDirty?.(false), []);

  const editTier = lockedTier(plan, "menuTimesEdit");
  const readOnly = editTier !== null;
  if (making && !readOnly) return <TimeSheet locale={locale} pageLanguage={pageLanguage} today={cafeDate(timeZone)} times={times} time={null} typed={typed} onDirty={onDirty} onClose={onMade}
    onSave={(time) => { onAddTime(time); setPicked([time.id]); }} />;

  const mine = categoriesOf(product, categories);
  const followed = followedWords(fromCategories(product, categories), times, locale);
  const same = mine.length === 1 ? say(locale, `Same as ${categoryName(mine[0]!, "en")}`, `مثل قسم «${categoryName(mine[0]!, "ar")}»`)
    : mine.length ? say(locale, "Same as its sections", "مثل أقسامه") : say(locale, "Same as its section", "مثل قسمه");
  const sections = andWords(mine.map((category) => categoryName(category, locale)), locale);
  const sameMore = mine.length > 1 ? `${sections}: ${followed}` : followed;
  const own = now?.length ? now : [];
  const tick = (id: string) => {
    const next = own.includes(id) ? own.filter((one) => one !== id) : times.map((time) => time.id).filter((one) => one === id || own.includes(one));
    setPicked(next.length ? next : null);
  };
  const save = () => {
    const chosen = now?.length ? times.map((time) => time.id).filter((id) => now.includes(id)) : now;
    if (dirty) onSave(chosen); else onClose();
  };

  return <BottomSheet locale={locale} onClose={onClose}>
    <SheetFrame locale={locale} title={say(locale, "When is this served?", "متى يُقدَّم هذا؟")} onClose={onClose}
      footer={!readOnly && <Button type="button" size="touch-lg" data-testid="served-save" className="w-full text-base font-semibold" onClick={save}>{say(locale, "Save", "حفظ")}</Button>}>
      <div className="flex items-center gap-3">
        <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-11" />
        <div className="grid min-w-0 flex-1">
          <span className="break-words text-sm font-semibold">{nameOf(product, locale)}</span>
          {mine.length > 0 && <span className="break-words text-xs text-muted-foreground">{sections}</span>}
        </div>
      </div>
      {readOnly && (lockedByPro(plan, "menuTimesEdit") ? <ProLock feature="menuTimes" locale={locale} /> : <FeatureLock feature="menuTimesEdit" tier={editTier} locale={locale} />)}
      <div role="group" aria-label={say(locale, "When is this served?", "متى يُقدَّم هذا؟")} className="grid">
        <Choice value="same" round on={now === null} disabled={readOnly} title={same} more={sameMore} onPress={() => setPicked(null)} />
        <Choice value="all-day" round on={now !== null && !now.length} disabled={readOnly} title={say(locale, "All day", "طوال اليوم")} onPress={() => setPicked([])} />
        {times.map((time) => <Choice key={time.id} value={time.id} on={own.includes(time.id)} disabled={readOnly} title={timeName(time, locale)} more={hoursWords(time, locale)} onPress={() => tick(time.id)} />)}
      </div>
      {!times.length && !readOnly && <Button type="button" variant="outline" data-testid="served-new-time" className={addButton} onClick={onNewTime}><Plus aria-hidden="true" />{say(locale, "New time", "وقت جديد")}</Button>}
    </SheetFrame>
  </BottomSheet>;
}

/** One line to choose: `round` for the two answers that stand alone, else a box to tick. */
function Choice({ value, round, on, disabled, title, more, onPress }: { value: string; round?: boolean; on: boolean; disabled: boolean; title: string; more?: ReactNode; onPress: () => void }) {
  return <button type="button" role={round ? "radio" : "checkbox"} aria-checked={on} disabled={disabled} data-choice={value} onClick={onPress}
    className="flex min-h-12 items-center gap-3 border-b py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60">
    <span aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center border", round ? "rounded-full" : "rounded-md", on && "border-foreground bg-foreground text-background")}>{on && <Check className="size-4" />}</span>
    <span className="grid min-w-0 flex-1">
      <span className={cn("break-words text-sm", on && "font-semibold")}>{title}</span>
      {more && <span className="break-words text-xs text-muted-foreground">{more}</span>}
    </span>
  </button>;
}
