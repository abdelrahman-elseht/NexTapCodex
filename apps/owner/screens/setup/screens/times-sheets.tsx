// Owns the two windows of the "times" screen: moving a section to another group, and giving one item a longer time.
// Excludes the rules (times-model.ts) and the screen (times.tsx).
import { useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import type { CatalogCategory } from "@/apps/owner/screens/catalog/catalog-model";
import { hasPrepRoom, PREP_MINUTES, prepFact } from "@/workers/phase1-foundation/src/domain/prep-time";
import { say, type Lang } from "./menu-model";
import { SetupSheet } from "./setup-sheet";
import { GROUP_TITLE, TIME_GROUPS, type GroupRow, type OwnTime, type TimeGroup } from "./times-model";

/** "10 min", in the words the guest page writes. */
export const minutesText = (minutes: number, locale: Lang) => prepFact(minutes).value[locale];
const CHIP = "min-h-11 rounded-xl px-1 text-sm font-medium outline-none transition-[background-color,transform] focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100";
export const chipClass = (on: boolean) => cn(CHIP, on ? "bg-foreground text-background" : "bg-muted");

export function MoveSheet({ open, locale, rows, minutesFor, onMove, onClose }: {
  open: boolean; locale: Lang; rows: readonly GroupRow[];
  /** The time a section moved into this group would get. */
  minutesFor: (group: TimeGroup) => number;
  onMove: (section: CatalogCategory, from: GroupRow, to: TimeGroup) => void; onClose: () => void;
}) {
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const [shown, setShown] = useState("");
  return (
    <SetupSheet open={open} locale={locale} title={t("Move a section", "انقل قسمًا")} onClose={onClose}>
      <ul className="grid">
        {rows.flatMap((row) => row.sections.map((section) => (
          <li key={section.id} data-move-section={section.id} className="border-b last:border-b-0">
            <button type="button" aria-expanded={shown === section.id} onClick={() => setShown(shown === section.id ? "" : section.id)}
              className="flex min-h-14 w-full items-center gap-3 py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <span className="grid min-w-0 flex-1">
                <span className="font-semibold break-words"><bdi>{say(section.title, locale)}</bdi></span>
                <span className="text-sm text-muted-foreground">{GROUP_TITLE[row.group][locale]}</span>
              </span>
              <ChevronDown aria-hidden="true" className={cn("size-[18px] shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", shown === section.id && "rotate-180")} />
            </button>
            {shown === section.id && (
              <div role="radiogroup" aria-label={say(section.title, locale)} className="grid grid-cols-2 gap-1.5 pb-3">
                {TIME_GROUPS.map((group) => (
                  <button key={group} type="button" role="radio" aria-checked={group === row.group} data-to={group}
                    onClick={() => { setShown(""); if (group !== row.group) onMove(section, row, group); }} className={cn(chipClass(group === row.group), "grid min-h-14 content-center py-1")}>
                    <span>{GROUP_TITLE[group][locale]}</span>
                    <span className="text-xs font-normal opacity-80">{minutesText(minutesFor(group), locale)}</span>
                  </button>
                ))}
              </div>
            )}
          </li>
        )))}
      </ul>
    </SetupSheet>
  );
}

/** How many items the search shows at once; typing narrows them. */
const SHOWN = 8;
const fold = (text: string) => text.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");

export function LongerSheet({ open, locale, rows, own, onSet, onClose }: {
  open: boolean; locale: Lang; rows: readonly GroupRow[]; own: readonly OwnTime[];
  /** The item's new time; its group's time puts it back with the others. */
  onSet: (group: GroupRow, itemId: string, minutes: number) => void; onClose: () => void;
}) {
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const taken = new Set(own.map((entry) => entry.item.id));
  const wanted = fold(query.trim());
  // what takes longest to make first: an item that takes longer is most likely there
  const found = [...rows].sort((a, b) => b.minutes - a.minutes).flatMap((group) => group.items.map((item) => ({ item, group })))
    .filter(({ item }) => !taken.has(item.id) && hasPrepRoom(item.details) && (!wanted || fold(`${item.title.en ?? ""} ${item.title.ar ?? ""}`).includes(wanted)));
  return (
    <SetupSheet open={open} locale={locale} title={t("An item that takes longer", "صنف يستغرق وقتًا أطول")} onClose={onClose}>
      {own.length > 0 && (
        <ul className="grid" data-own-times>
          {own.map(({ item, minutes, group }) => (
            <li key={item.id} data-own={item.id} className="flex min-h-14 items-center gap-3 border-b">
              <span className="grid min-w-0 flex-1">
                <span className="font-semibold break-words"><bdi>{say(item.title, locale)}</bdi></span>
                <span className="text-sm text-muted-foreground">{minutesText(minutes, locale)}</span>
              </span>
              <Button type="button" variant="secondary" size="touch-icon" aria-label={t(`Give ${say(item.title, locale)} its group's time`, `أعد ${say(item.title, locale)} إلى وقت مجموعته`)}
                onClick={() => onSet(group, item.id, group.minutes)}><X aria-hidden="true" /></Button>
            </li>
          ))}
        </ul>
      )}
      <Input value={query} onChange={(event) => setQuery(event.target.value)} className="min-h-11" aria-label={t("Find an item", "ابحث عن صنف")} placeholder={t("Find an item", "ابحث عن صنف")} />
      <ul className="grid">
        {found.slice(0, SHOWN).map(({ item, group }) => {
          const longer = PREP_MINUTES.filter((minutes) => minutes > group.minutes);
          return (
            <li key={item.id} data-pick={item.id} className="border-b last:border-b-0">
              <button type="button" aria-expanded={picked === item.id} onClick={() => setPicked(picked === item.id ? "" : item.id)}
                className="flex min-h-12 w-full items-center gap-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="min-w-0 flex-1 break-words"><bdi>{say(item.title, locale)}</bdi></span>
                <span className="shrink-0 text-sm text-muted-foreground">{minutesText(group.minutes, locale)}</span>
                <Plus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </button>
              {picked === item.id && (longer.length
                ? (
                  <div role="group" aria-label={say(item.title, locale)} className="grid grid-cols-5 gap-1 pb-3">
                    {longer.map((minutes) => (
                      <button key={minutes} type="button" aria-label={minutesText(minutes, locale)} className={chipClass(false)} onClick={() => { setPicked(""); setQuery(""); onSet(group, item.id, minutes); }}>{minutes}</button>
                    ))}
                  </div>
                )
                : <p className="pb-3 text-sm text-muted-foreground">{t("No time longer than this one is offered.", "لا يوجد وقت أطول من هذا.")}</p>)}
            </li>
          );
        })}
      </ul>
      {found.length > SHOWN && <p className="text-sm text-muted-foreground">{t("Type a name to find the others.", "اكتب الاسم للعثور على البقية.")}</p>}
      {!found.length && wanted && <p className="text-sm text-muted-foreground">{t("No item with this name.", "لا يوجد صنف بهذا الاسم.")}</p>}
    </SetupSheet>
  );
}
