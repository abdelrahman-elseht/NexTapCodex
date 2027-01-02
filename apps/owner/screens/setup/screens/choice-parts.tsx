// Owns the pieces of the "choices" screen: the row of sections, one group as a card with a price box per choice, and the
// window that picks which items get the placed groups. Excludes the rules (menu-choices.ts) and saving (choices.tsx).
import { Fragment, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";
import { arCount, enCount } from "@/apps/shared/plural";
import { isPricedChoice, type CatalogProduct, type OptionChoice } from "@/apps/owner/screens/catalog/catalog-model";
import { BottomSheet, SheetFrame } from "@/apps/owner/screens/catalog/sheet-parts";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { photoUrl, priceWords, readPrice, Thumb, Tick } from "./menu-fields";
import { choiceKey, missingNames, type Blank } from "./choice-checks";
import { extraOf, labelOf, type ChoiceCard } from "./menu-choices";
import { say, type Lang } from "./menu-model";

const words = (locale: Lang) => (en: string, ar: string) => (locale === "en" ? en : ar);
/** "+20", written "20+" where the line reads right to left. */
const plus = (locale: Lang, minor: number) => (locale === "en" ? `+${priceWords(minor)}` : `${priceWords(minor)}+`);

export function SectionTabs({ label, list, chosen, onChoose }: { label: string; list: ReadonlyArray<{ id: string; name: string }>; chosen: string; onChoose: (id: string) => void }) {
  return (
    <div role="tablist" aria-label={label} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
      {list.map((entry) => (
        <button key={entry.id} type="button" role="tab" aria-selected={entry.id === chosen} onClick={(event) => { onChoose(entry.id); event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }}
          className={cn("min-h-11 shrink-0 rounded-xl px-4 text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset", entry.id === chosen ? "bg-foreground text-background" : "bg-muted")}>
          <bdi>{entry.name}</bdi>
        </button>
      ))}
    </div>
  );
}

/** A choice's extra price. What is typed is kept at once and saved when the box is left; what is not a price stays in
 *  it, marked. A choice with no price the owner said is free says so. */
function ExtraBox({ locale, id, name, extra, varies, free, held, onType, onDone }: {
  locale: Lang; id: string; name: string; extra: number | undefined; varies: boolean; free: boolean;
  held: string | undefined; onType: (text: string) => void; onDone: (text: string) => void;
}) {
  const t = words(locale);
  const [focused, setFocused] = useState(false);
  const saved = extra ? priceWords(extra) : "";
  // said to be free: the box says the word itself, as a grey hint alone read as an empty box
  const rest = extra ? plus(locale, extra) : free && !varies && held === undefined ? t("free", "مجانًا") : "";
  const wrong = !focused && held !== undefined && !goodPrice(held);
  return (
    <Input data-help="tour.setup.choices.price" data-extra={id} inputMode="decimal" autoComplete="off" dir="ltr" maxLength={12} aria-label={t(`Extra price of ${name}`, `السعر الإضافي لـ${name}`)} {...(wrong ? { "aria-invalid": true } : {})}
      value={focused || wrong ? held ?? saved : rest}
      placeholder={varies ? t("differs", "مختلف") : free ? t("free", "مجانًا") : t("+ price", "+ السعر")}
      className={cn("h-11 w-24 shrink-0 px-2 text-center text-base font-semibold tabular-nums placeholder:font-normal", !extra && !free && held === undefined && "border-dashed")}
      onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); if (held !== undefined) onDone(held); }}
      onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
      onChange={(event) => onType(plainBox(event.target))} />
  );
}

/** Whether typed words are a price a choice can have (or nothing at all). */
export function goodPrice(text: string): boolean {
  const read = readPrice(text);
  return read !== undefined && (read ?? 0) <= 100_000_000;
}

export function GroupCard({ locale, sectionId, card, tag, products, typed, free, onToggle, onEdit, onType, onDone }: {
  locale: Lang; sectionId: string; card: ChoiceCard; tag: string; products: readonly CatalogProduct[];
  typed: Readonly<Record<string, string>>; free: readonly string[];
  onToggle: () => void; onEdit: () => void; onType: (key: string, text: string) => void; onDone: (choice: OptionChoice, text: string) => void;
}) {
  const t = words(locale);
  const name = say(card.group.title, locale);
  const missing = missingNames(card, locale);
  return (
    <li data-card={card.key} data-on={card.on} className={cn("grid gap-1 rounded-2xl px-3 py-2", card.on ? "border-2 border-foreground" : "border")}>
      <div className="flex items-center gap-2">
        <button type="button" role="checkbox" data-help="tour.setup.choices.tick" aria-checked={card.on} onClick={onToggle}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Tick on={card.on} />
          {/* on a narrow phone the tag goes under the name rather than squeezing it */}
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
            <span className="min-w-0 font-semibold break-words"><bdi>{name}</bdi></span>
            <span className="text-xs text-muted-foreground" data-tag>{tag}</span>
          </span>
        </button>
        <Button type="button" variant="outline" size="touch-icon" data-edit data-help="tour.setup.choices.edit" aria-label={t(`Edit ${name}`, `عدّل ${name}`)} onClick={onEdit}><Pencil aria-hidden="true" /></Button>
      </div>
      <ul className="grid gap-1 ps-9">
        {card.group.values.map((choice, index) => {
          const item = isPricedChoice(choice) && choice.productId ? products.find((product) => product.id === choice.productId) : undefined;
          const label = say(item ? item.title : labelOf(choice), locale);
          const extra = extraOf(choice);
          const varies = card.varies.includes(index);
          const key = choiceKey(sectionId, card.group.title, choice);
          // a menu item keeps its own price unless one is set, and the smallest size costs nothing more: both are words
          const note = isPricedChoice(choice) && choice.productId
            ? extra === undefined ? t("menu price", "بسعر القائمة") : extra ? plus(locale, extra) : t("free", "مجانًا")
            : !varies && card.origin === "menu" && isPricedChoice(choice) && choice.priceMinorDelta === 0 ? t("same price", "بنفس السعر") : null;
          return (
            <li key={`${index}:${label}`} data-choice className="flex min-h-11 items-center justify-between gap-2">
              <span className="min-w-0 break-words"><bdi>{label}</bdi></span>
              {note !== null ? <span className="shrink-0 text-sm text-muted-foreground min-[360px]:pe-12"><bdi>{note}</bdi></span>
                : <span className="shrink-0 min-[360px]:pe-12"><ExtraBox locale={locale} id={key} name={label} extra={extra} varies={varies} free={free.includes(key)}
                  held={typed[key]} onType={(text) => onType(key, text)} onDone={(text) => onDone(choice, text)} /></span>}
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && (
        <button type="button" data-missing onClick={onEdit} className="flex min-h-11 items-center gap-2 rounded-md ps-9 text-start text-sm text-orange-800 underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="min-w-0 break-words">{t("Not written in English: ", "لم يُكتب بالعربية: ")}{missing.map((word, at) => <Fragment key={word}>{at > 0 && t(", ", "، ")}<bdi>{word}</bdi></Fragment>)}</span>
        </button>
      )}
    </li>
  );
}

/** Asked once, before moving on: these choices have no price, so the customer gets them free. */
export function FreeSheet({ locale, list, onPrice, onFree, onClose }: {
  locale: Lang; list: ReadonlyArray<Blank & { section: string }>; onPrice: () => void; onFree: () => void; onClose: () => void;
}) {
  const t = words(locale);
  const one = list.length === 1;
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t("Free for customers?", one ? "مجاني للعميل؟" : "مجانية للعميل؟")} onClose={onClose}
        footer={<div className="grid gap-2" data-free-ask>
          <Button type="button" className="h-[52px] w-full rounded-xl text-base font-semibold" data-free="price" onClick={onPrice}>{t("Add a price", "أضف سعرًا")}</Button>
          <Button type="button" variant="outline" className="h-12 w-full rounded-xl text-base" data-free="keep" onClick={onFree}>{one ? t("Keep it free", "اتركه مجانيًا") : t("Keep them free", "اتركها مجانية")}</Button>
        </div>}>
        <p className="text-sm text-muted-foreground">{one ? t("This has no price, so customers get it free.", "هذا الاختيار بلا سعر، فيحصل عليه العميل مجانًا.")
          : t("These have no price, so customers get them free.", "هذه الاختيارات بلا سعر، فيحصل عليها العميل مجانًا.")}</p>
        <ul className="grid">
          {list.map((entry) => (
            <li key={entry.key} className="grid min-h-12 content-center border-b py-1">
              <span className="font-semibold break-words"><bdi>{say(entry.label, locale)}</bdi></span>
              <span className="text-xs text-muted-foreground"><bdi>{say(entry.group, locale)}</bdi> · <bdi>{entry.section}</bdi></span>
            </li>
          ))}
        </ul>
      </SheetFrame>
    </BottomSheet>
  );
}

export function WhichSheet({ ctx, section, items, chosen, printed, onDone, onClose }: {
  ctx: EditorContext; section: string; items: readonly CatalogProduct[]; chosen: readonly string[];
  /** Some choices are printed on the menu: this does not move them. */
  printed: boolean; onDone: (ids: string[]) => void; onClose: () => void;
}) {
  const { locale } = ctx;
  const t = words(locale);
  const [ticked, setTicked] = useState(() => new Set(chosen));
  const all = items.every((item) => ticked.has(item.id));
  const row = "flex min-h-14 w-full items-center gap-3 border-b text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset";
  const flip = (id: string) => setTicked((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <SheetFrame locale={locale} title={t(`Which ${section} items get these?`, `أي أصناف «${section}» تأخذ هذه؟`)} onClose={onClose}
        footer={<>
          {!ticked.size && <p role="status" className="text-sm text-muted-foreground">{t("Tick at least one item, or untick the choice instead.", "علّم على صنف واحد على الأقل، أو أزل علامة الاختيار نفسه.")}</p>}
          <Button type="button" className="h-[52px] w-full rounded-xl text-base font-semibold" data-which-done disabled={!ticked.size}
            onClick={() => { onDone(items.map((item) => item.id).filter((id) => ticked.has(id))); onClose(); }}>{t("Done", "تم")}</Button>
        </>}>
        {printed && <p className="text-sm text-muted-foreground">{t("Choices printed on your menu stay as the menu has them.", "الاختيارات المطبوعة في قائمتك تبقى كما هي.")}</p>}
        <ul className="grid">
          <li>
            <button type="button" role="checkbox" aria-checked={all} data-all className={row} onClick={() => setTicked(new Set(all ? [] : items.map((item) => item.id)))}>
              <Tick on={all} />
              <span className="font-semibold">{locale === "en" ? `All ${enCount(items.length, "item")}` : `الكل: ${arCount(items.length, ["صنف واحد", "صنفان", "أصناف", "صنفًا"])}`}</span>
            </button>
          </li>
          {items.map((item) => {
            const name = say(item.title, locale);
            return (
              <li key={item.id}>
                <button type="button" role="checkbox" aria-checked={ticked.has(item.id)} data-item={item.id} className={row} onClick={() => flip(item.id)}>
                  <Tick on={ticked.has(item.id)} />
                  <Thumb src={photoUrl(ctx, item.imageAssetId, item.imageContentType)} letter={[...name][0] ?? ""} />
                  <span className="min-w-0 font-semibold break-words"><bdi>{name}</bdi></span>
                </button>
              </li>
            );
          })}
        </ul>
      </SheetFrame>
    </BottomSheet>
  );
}
