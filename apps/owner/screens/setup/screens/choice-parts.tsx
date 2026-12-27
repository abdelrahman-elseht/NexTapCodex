// Owns the pieces of the "choices" screen: the row of sections, one group as a card with a price box per choice, and the
// window that picks which items get the placed groups. Excludes the rules (menu-choices.ts) and saving (choices.tsx).
import { useState } from "react";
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

/** A choice's extra price: a box that saves when it is left. What is not a price stays in it, marked. */
function ExtraBox({ locale, name, extra, varies, onExtra }: { locale: Lang; name: string; extra: number | undefined; varies: boolean; onExtra: (minor: number | null) => void }) {
  const t = words(locale);
  const [typed, setTyped] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const saved = extra ? priceWords(extra) : "";
  function leave() {
    if (typed === null) return;
    const read = readPrice(typed);
    if (read === undefined || (read ?? 0) > 100_000_000) { setWrong(true); return; }
    setTyped(null);
    if (typed.trim() !== saved) onExtra(read || null);
  }
  return (
    <Input data-extra inputMode="decimal" autoComplete="off" dir="ltr" maxLength={12} aria-label={t(`Extra price of ${name}`, `السعر الإضافي لـ${name}`)} {...(wrong ? { "aria-invalid": true } : {})}
      value={typed ?? (extra ? plus(locale, extra) : "")} placeholder={varies ? t("differs", "مختلف") : t("+ price", "+ السعر")}
      className={cn("h-11 w-24 shrink-0 px-2 text-center text-base font-semibold tabular-nums placeholder:font-normal", !extra && typed === null && "border-dashed")}
      onFocus={() => setTyped((now) => now ?? saved)} onBlur={leave}
      onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
      onChange={(event) => { setWrong(false); setTyped(plainBox(event.target)); }} />
  );
}

export function GroupCard({ locale, card, tag, products, onToggle, onEdit, onExtra }: {
  locale: Lang; card: ChoiceCard; tag: string; products: readonly CatalogProduct[];
  onToggle: () => void; onEdit: () => void; onExtra: (choice: OptionChoice, minor: number | null) => void;
}) {
  const t = words(locale);
  const name = say(card.group.title, locale);
  return (
    <li data-card={card.key} data-on={card.on} className={cn("grid gap-1 rounded-2xl px-3 py-2", card.on ? "border-2 border-foreground" : "border")}>
      <div className="flex items-center gap-2">
        <button type="button" role="checkbox" aria-checked={card.on} onClick={onToggle}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Tick on={card.on} />
          {/* on a narrow phone the tag goes under the name rather than squeezing it */}
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
            <span className="min-w-0 font-semibold break-words"><bdi>{name}</bdi></span>
            <span className="text-xs text-muted-foreground" data-tag>{tag}</span>
          </span>
        </button>
        <Button type="button" variant="outline" size="touch-icon" data-edit aria-label={t(`Edit ${name}`, `عدّل ${name}`)} onClick={onEdit}><Pencil aria-hidden="true" /></Button>
      </div>
      <ul className="grid gap-1 ps-9">
        {card.group.values.map((choice, index) => {
          const item = isPricedChoice(choice) && choice.productId ? products.find((product) => product.id === choice.productId) : undefined;
          const label = say(item ? item.title : labelOf(choice), locale);
          const extra = extraOf(choice);
          const varies = card.varies.includes(index);
          // a menu item keeps its own price unless one is set, and the smallest size costs nothing more: both are words
          const note = isPricedChoice(choice) && choice.productId
            ? extra === undefined ? t("menu price", "بسعر القائمة") : extra ? plus(locale, extra) : t("free", "مجانًا")
            : !varies && card.origin === "menu" && isPricedChoice(choice) && choice.priceMinorDelta === 0 ? t("same price", "بنفس السعر") : null;
          return (
            <li key={`${index}:${label}`} data-choice className="flex min-h-11 items-center justify-between gap-2">
              <span className="min-w-0 break-words"><bdi>{label}</bdi></span>
              {note !== null ? <span className="shrink-0 text-sm text-muted-foreground min-[360px]:pe-12"><bdi>{note}</bdi></span>
                : <span className="shrink-0 min-[360px]:pe-12"><ExtraBox locale={locale} name={label} extra={extra} varies={varies} onExtra={(minor) => onExtra(choice, minor)} /></span>}
            </li>
          );
        })}
      </ul>
    </li>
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
