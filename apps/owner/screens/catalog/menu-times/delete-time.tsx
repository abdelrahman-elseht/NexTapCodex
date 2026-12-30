// Owns the question before a time is deleted: it names the sections and items served at that time only and asks when they
// are served afterwards.
import { useState } from "react";
import { Check } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { cn } from "@/apps/shared/utils";
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import type { CatalogCategory, CatalogProduct, Locale } from "../catalog-model";
import { andWords, hoursWords, say, timeName } from "./words";

type Props = {
  locale: Locale; time: MenuTime; others: readonly MenuTime[];
  sections: readonly CatalogCategory[]; items: readonly CatalogProduct[];
  onDelete: (becomes: string | null) => void; onClose: () => void;
};

/** "Eggs & pastries is served only at Breakfast. When should it be served now?" Past three names, the rest are counted. */
export function onlyAtWords(names: readonly string[], sections: number, at: string, locale: Locale): string {
  const shown = names.length > 3 ? [...names.slice(0, 3), say(locale, `${names.length - 3} more`, `${names.length - 3} غيرها`)] : names;
  if (names.length === 1) return say(locale, `${names[0]} is served only at ${at}. When should it be served now?`,
    sections ? `قسم «${names[0]}» يُقدَّم في ${at} فقط. متى يُقدَّم الآن؟` : `«${names[0]}» يُقدَّم في ${at} فقط. متى يُقدَّم الآن؟`);
  return say(locale, `${andWords(shown, locale)} are served only at ${at}. When should they be served now?`, `${andWords(shown, locale)} تُقدَّم في ${at} فقط. متى تُقدَّم الآن؟`);
}

export function DeleteTime({ locale, time, others, sections, items, onDelete, onClose }: Props) {
  const [becomes, setBecomes] = useState<string | null>(null);
  const name = timeName(time, locale);
  const named = [...sections.map((one) => one.title), ...items.map((one) => one.title)].map((title) => title[locale] || title.en || title.ar);
  const choices = [{ id: null as string | null, name: say(locale, "All day", "طوال اليوم"), hours: "" },
    ...others.map((one) => ({ id: one.id as string | null, name: timeName(one, locale), hours: hoursWords(one, locale) }))];
  return <AlertDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"} className="max-h-[85dvh] overflow-y-auto">
      <AlertDialogHeader>
        <AlertDialogTitle className="break-words">{say(locale, `Delete ${name}?`, `هل تريد حذف ${name}؟`)}</AlertDialogTitle>
        <AlertDialogDescription className="break-words">{named.length ? onlyAtWords(named, sections.length, name, locale)
          : say(locale, "Nothing is served only at this time.", "لا شيء يُقدَّم في هذا الوقت فقط.")}</AlertDialogDescription>
      </AlertDialogHeader>
      {named.length > 0 && <div role="radiogroup" aria-label={say(locale, "Served", "يُقدَّم")} className="grid">
        {choices.map((choice) => <button key={choice.id ?? ""} type="button" role="radio" aria-checked={becomes === choice.id} data-becomes={choice.id ?? "all-day"} onClick={() => setBecomes(choice.id)}
          className="flex min-h-12 items-center gap-3 border-b py-1.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border", becomes === choice.id && "border-foreground bg-foreground text-background")}>{becomes === choice.id && <Check className="size-4" />}</span>
          <span className="grid min-w-0"><span className="break-words text-sm font-semibold">{choice.name}</span>{choice.hours && <span className="text-xs text-muted-foreground">{choice.hours}</span>}</span>
        </button>)}
      </div>}
      <AlertDialogFooter>
        <AlertDialogCancel>{say(locale, "Cancel", "إلغاء")}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" data-testid="time-delete-yes" onClick={() => onDelete(becomes)}>{say(locale, "Delete", "حذف")}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
