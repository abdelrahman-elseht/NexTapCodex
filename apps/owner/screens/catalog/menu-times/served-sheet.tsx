// Owns the window behind an item's "Served" box, "When is this served?": the same as its categories, all day, or its own
// times; choosing one of the first two clears the ticks. With no times made it offers New time, and comes back with the new
// one ticked. It changes nothing itself: the screen saves (../use-menu-times-save.ts). Lazy loaded (lazy.tsx).
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Check, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { TourButton } from "@/apps/owner/ui";
import { FeatureLock, lockedByPro, lockedTier, ProLock, type PlanFeatureState } from "@/apps/owner/plan-features";
import { USUAL, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { isSkip } from "@/workers/phase1-foundation/src/domain/special-menu-change";
import type { CatalogCategory, CatalogProduct, Locale } from "../catalog-model";
import { nameOf, ProductThumb } from "../product-row";
import { categoriesOf, categoryName, followedWords, fromCategories } from "../served-view";
import { addButton, BottomSheet, SheetFrame } from "../sheet-parts";
import { cafeDate, menuDate, sameTimes } from "./model";
import { TimeSheet, type Typed } from "./time-sheet";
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
  typed: RefObject<Typed | null>;
  onAddTime: (time: MenuTime) => void;
  /** null: the same as its categories; []: all day; else its own times. */
  onSave: (times: string[] | null) => void;
  onClose: () => void; onDirty?: ((dirty: boolean) => void) | undefined;
};

export default function ServedSheet({ businessId, pageId, locale, pageLanguage, product, categories, times: all, plan, timeZone, making, onNewTime, onMade, typed, onAddTime, onSave, onClose, onDirty }: Props) {
  // Undefined until a press: the window then shows what is stored, also after it was loaded anew.
  const [picked, setPicked] = useState<string[] | null | undefined>(undefined);
  const stored = product.times ?? null;
  const times = all.filter((time) => !isSkip(time));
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
  const followed = followedWords(fromCategories(product, categories, times), times, locale, menuDate(all, timeZone));
  const same = mine.length === 1 ? say(locale, `Same as ${categoryName(mine[0]!, "en")}`, `مثل قسم «${categoryName(mine[0]!, "ar")}»`)
    : mine.length ? say(locale, "Same as its sections", "مثل أقسامه") : say(locale, "Same as its section", "مثل قسمه");
  const sections = andWords(mine.map((category) => categoryName(category, locale)), locale);
  const sameMore = mine.length > 1 ? `${sections}: ${followed}` : followed;
  const own = now?.length ? now : [], usual = now === null || now.includes(USUAL);
  const shown = inOrder(own, times);
  const save = () => { if (dirty) onSave(now); else onClose(); };

  return <BottomSheet locale={locale} onClose={onClose}>
    <SheetFrame locale={locale} title={say(locale, "When is this served?", "متى يُقدَّم هذا؟")} onClose={onClose} tour={<TourButton sub="catalog-served" />}
      footer={!readOnly && <Button type="button" size="touch-lg" data-testid="served-save" data-help="tour.served.save" className="w-full text-base font-semibold" onClick={save}>{say(locale, "Save", "حفظ")}</Button>}>
      <div className="flex items-center gap-3">
        <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-11" />
        <div className="grid min-w-0 flex-1">
          <span className="break-words text-sm font-semibold">{nameOf(product, locale)}</span>
          {mine.length > 0 && <span className="break-words text-xs text-muted-foreground">{sections}</span>}
        </div>
      </div>
      {readOnly && (lockedByPro(plan, "menuTimesEdit") ? <ProLock feature="menuTimes" locale={locale} /> : <FeatureLock feature="menuTimesEdit" tier={editTier} locale={locale} />)}
      <div role="group" aria-label={say(locale, "When is this served?", "متى يُقدَّم هذا؟")} className="grid">
        <Choice help="tour.served.same" value="same" round on={usual} disabled={readOnly} title={same} more={sameMore} onPress={() => { if (!usual) setPicked(asUsual(own, times)); }} />
        <Choice help="tour.served.all-day" value="all-day" round on={now !== null && !now.length} disabled={readOnly} title={say(locale, "All day", "طوال اليوم")} onPress={() => setPicked([])} />
        {times.map((time) => <Choice key={time.id} {...(time.only ? TICK.special : TICK.time)} value={time.id} on={shown.includes(time.id)} disabled={readOnly} title={timeName(time, locale)} more={hoursWords(time, locale)} onPress={() => setPicked(ticked(now, time, times))} />)}
      </div>
      {!times.length && !readOnly && <Button type="button" variant="outline" data-testid="served-new-time" data-help="tour.served.new" className={addButton} onClick={onNewTime}><Plus aria-hidden="true" />{say(locale, "New time", "وقت جديد")}</Button>}
    </SheetFrame>
  </BottomSheet>;
}

/** Written out so the guard test finds the markers the tour names. */
const TICK = { time: { help: "tour.served.time" }, special: { help: "tour.served.special" } };
const inOrder = (ids: readonly string[], times: readonly MenuTime[]) => [USUAL, ...times.map((time) => time.id)].filter((id) => ids.includes(id));
/** Served as its sections are, and still on the special menus it is on. */
function asUsual(ids: readonly string[], times: readonly MenuTime[]): string[] | null {
  const special = times.filter((time) => time.only && ids.includes(time.id)).map((time) => time.id);
  return special.length ? [USUAL, ...special] : null;
}
/** What the item follows after a press on a time. A special menu is added to what it follows, so its other days stay; any other time is its own
 *  choice in place of its sections'. */
function ticked(now: readonly string[] | null, time: MenuTime, times: readonly MenuTime[]): string[] | null {
  const own = now ?? [];
  if (own.includes(time.id)) {
    const left = own.filter((id) => id !== time.id);
    return left.every((id) => id === USUAL || times.some((one) => one.only && one.id === id)) ? asUsual(left, times) : inOrder(left, times);
  }
  if (time.only) return inOrder([...own, time.id, ...(own.length ? [] : [USUAL])], times);
  return inOrder([...own.filter((id) => id !== USUAL), time.id], times);
}

/** One line to choose: `round` for the two answers that stand alone, else a box to tick. */
function Choice({ help, value, round, on, disabled, title, more, onPress }: { help: string; value: string; round?: boolean; on: boolean; disabled: boolean; title: string; more?: ReactNode; onPress: () => void }) {
  return <button type="button" role={round ? "radio" : "checkbox"} aria-checked={on} disabled={disabled} data-help={help} data-choice={value} onClick={onPress}
    className="flex min-h-12 items-center gap-3 border-b py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60">
    <span aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center border", round ? "rounded-full" : "rounded-md", on && "border-foreground bg-foreground text-background")}>{on && <Check className="size-4" />}</span>
    <span className="grid min-w-0 flex-1">
      <span className={cn("break-words text-sm", on && "font-semibold")}>{title}</span>
      {more && <span className="break-words text-xs text-muted-foreground">{more}</span>}
    </span>
  </button>;
}
