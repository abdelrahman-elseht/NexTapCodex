// Owns the owner's guest page language choice: Arabic, English or both, and with both which one guests see first; plus a
// note on what guests would see in the language the page is not written in (page text and menu names with nothing in it).
// Excludes writing that text (translations/) and saving (the dialog). The page is rendered this way by the Worker
// (domain/profile-translations.ts guestLanguageOf, rebasedProfile; domain/publication-pages.ts).
import { useEffect, useState } from "react";
import { ownerGet } from "@/apps/owner/api";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { guestLanguageOf, otherLanguage, pageMissingCount, type PageLanguage } from "../translations/translation-fields";
import { Segmented } from "./controls";
import type { EditorProps } from "./types";

export type GuestLanguageMode = PageLanguage | "both";
type Counts = Record<PageLanguage, number>;
export type CatalogLanguageGaps = { products: Counts; categories: Counts };

export function guestLanguageMode(model: ProfileModel): GuestLanguageMode {
  return model.languageSwitch === true ? "both" : guestLanguageOf(model);
}

/** The model with the owner's choice. The page's own language needs no `guestLanguage`, so it is left out then. */
export function withGuestLanguage(model: ProfileModel, mode: GuestLanguageMode, first: PageLanguage = guestLanguageOf(model)): ProfileModel {
  const shown = mode === "both" ? first : mode;
  const next: ProfileModel = { ...model, languageSwitch: mode === "both" };
  if (shown === model.language) delete next.guestLanguage;
  else next.guestLanguage = shown;
  return next;
}

const languageName = (language: PageLanguage, locale: Locale) =>
  language === "ar" ? pick(locale, "Arabic", "العربية") : pick(locale, "English", "الإنجليزية");

/** What guests see that is not written in `missing` yet, or "" when nothing is. */
export function missingNote(locale: Locale, missing: PageLanguage, texts: number, menuItems: number): string {
  if (!texts && !menuItems) return "";
  const name = languageName(missing, locale);
  const written = languageName(otherLanguage(missing), locale);
  const parts = [
    texts ? pick(locale, `${texts} ${texts === 1 ? "text" : "texts"} on your page`, `${texts} من نصوص صفحتك`) : "",
    menuItems ? pick(locale, `${menuItems} menu ${menuItems === 1 ? "name" : "names"}`, `${menuItems} من أسماء القائمة`) : "",
  ].filter(Boolean).join(pick(locale, " and ", " و"));
  const where = [
    texts ? pick(locale, `the "${name} text" button at the top of each section`, `زر «${missing === "ar" ? "النص العربي" : "النص الإنجليزي"}» أعلى كل قسم`) : "",
    menuItems ? pick(locale, "Products", "المنتجات") : "",
  ].filter(Boolean).join(pick(locale, " and ", " و"));
  return pick(locale,
    `${parts} have nothing in ${name} yet, so guests see them in ${written}. Add it from ${where}.`,
    `${parts} بلا نص ب${name} بعد، لذلك يراها الزوار ب${written}. أضفه من ${where}.`);
}

export function GuestLanguageField({ ctx, model, onChange, note: withNote = true }: Pick<EditorProps, "ctx" | "model" | "onChange"> & {
  /** False where the screen lists the missing texts itself. */
  note?: boolean;
}) {
  const { locale, businessId, pageId } = ctx;
  const mode = guestLanguageMode(model);
  const first = guestLanguageOf(model);
  const other = otherLanguage(model.language);
  const otherShown = mode === "both" || mode === other;
  const [gaps, setGaps] = useState<CatalogLanguageGaps | null>(null);
  useEffect(() => {
    if (!otherShown || !withNote || gaps) return;
    let live = true;
    // menu names only matter once guests can see the other language; a failed read only leaves the menu out of the note
    ownerGet<CatalogLanguageGaps>(businessId, pageId, "/catalog/language-gaps").then((value) => { if (live) setGaps(value); }, () => undefined);
    return () => { live = false; };
  }, [otherShown, withNote, gaps, businessId, pageId]);

  const languages = (["ar", "en"] as const).map((value) => ({ value, label: languageName(value, locale) }));
  const help = mode === "both"
    ? pick(locale, `Guests see ${languageName(first, locale)} first and can switch with the EN/ع button.`,
      `يرى الزوار ${languageName(first, locale)} أولًا ويمكنهم التبديل بزر EN/ع.`)
    : pick(locale, `Guests see your page in ${languageName(mode, locale)} only.`, `يرى الزوار صفحتك ب${languageName(mode, locale)} فقط.`);
  const note = otherShown && withNote ? missingNote(locale, other, pageMissingCount(model, other), gaps?.products[other] ?? 0) : "";

  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">{pick(locale, "Guest page language", "لغة صفحة الزوار")}</span>
      <Segmented
        label={pick(locale, "Guest page language", "لغة صفحة الزوار")}
        value={mode}
        options={[...languages, { value: "both" as const, label: pick(locale, "Both", "الاثنتان") }]}
        onChange={(next) => onChange(withGuestLanguage(model, next))}
      />
      {mode === "both" && (
        <>
          <span className="text-sm font-medium">{pick(locale, "Shows first", "تظهر أولًا")}</span>
          <Segmented
            label={pick(locale, "Shows first", "تظهر أولًا")}
            value={first}
            options={languages}
            onChange={(next) => onChange(withGuestLanguage(model, "both", next))}
          />
        </>
      )}
      <p className="text-xs text-muted-foreground">{help}</p>
      {note && <p role="status" className="rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary">{note}</p>}
    </div>
  );
}
