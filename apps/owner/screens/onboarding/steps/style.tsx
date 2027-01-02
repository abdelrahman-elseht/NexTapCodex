// Owns the page style screen (the page editor's Look): the style looked at in a swiped preview with its name and "See the full page", colour
// circles ("for you" first), moods inside a colour, a strip of small pages, and a search that opens in place. A style chosen already (it
// is one-time) shows alone and locked. Excludes the confirm sheet and the choice (live-editor/look/style-screen.tsx) and the full page
// (template-preview.tsx).
import { useState } from "react";
import { Lock, Maximize2, Search, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { siteTemplate, type SiteTemplateGroup } from "@/workers/phase1-foundation/src/domain/site-templates";
import { colourOf, FOR_YOU_SWATCH, forYouStyles, moodsIn, searchStyles, STYLE_COLOURS, stylesIn, SWATCHES, type StyleFilter } from "../style-colours";
import { StyleCarousel, StylePage, StyleStrip, type StyleFrames } from "../style-carousel";
import type { Locale } from "../types";

/** The list the full page pages through, and what it is called ("Green", "For you"). */
export type StyleList = { ids: string[]; label: string };
export type StyleScreenProps = {
  frames: StyleFrames; locale: Locale; suggested: string[]; closest: string | null; current: string; fixed: string | null;
  onPick: (id: string) => void; onFull: (list: StyleList) => void;
};

export function StyleScreen({ frames, locale, suggested, closest, current, fixed, onPick, onFull }: StyleScreenProps) {
  const { t } = frames;
  const forYou = forYouStyles(suggested, closest);
  const [filter, setFilter] = useState<StyleFilter>(() => (forYou.includes(current) ? "forYou" : colourOf(current)));
  const [mood, setMood] = useState<SiteTemplateGroup | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const listOf = (colour: StyleFilter, within: SiteTemplateGroup | null) => (colour === "forYou" ? forYou : stylesIn(colour, within));
  const found = query?.trim() ? searchStyles(query) : null;
  const listed = found ?? listOf(filter, mood);
  // the preview always shows a listed style, so "Use this style" is the one on screen; with nothing found the last one stays
  const ids = listed.length ? listed : [current];
  const show = (next: string[]) => { if (next.length && !next.includes(current)) onPick(next[0]!); };
  const pickFilter = (colour: StyleFilter) => { setFilter(colour); setMood(null); show(listOf(colour, null)); };
  const pickMood = (value: SiteTemplateGroup | null) => { setMood(value); show(listOf(filter, value)); };
  const search = (value: string) => { setQuery(value); if (value.trim()) show(searchStyles(value)); };
  const label = found ? t.styles.results(found.length) : filter === "forYou" ? t.styles.forYou : t.styles.colours[filter];
  const full = (
    <Button type="button" variant="secondary" size="touch" className="shrink-0 rounded-[10px] px-3.5 text-[14.5px] font-semibold" data-help="tour.style.full" onClick={() => onFull(fixed ? { ids: [fixed], label: t.page.fixedStyle } : { ids: [...ids], label })}>
      <Maximize2 aria-hidden="true" />{t.styles.full}
    </Button>
  );

  if (fixed) {
    return (
      <section className="grid justify-items-center gap-3" aria-label={t.page.fixedStyle}>
        <h1 className="justify-self-start text-xl font-semibold leading-snug">{t.page.fixedStyle}</h1>
        <div data-template={fixed} className="w-[220px] overflow-hidden rounded-[14px] border"><StylePage id={fixed} frames={frames} height={640} /></div>
        <p data-help="tour.style.chosen" className="flex items-center gap-1.5 text-base font-semibold"><bdi dir="ltr">{siteTemplate(fixed).nameEn}</bdi><Lock aria-hidden="true" className="size-4" /></p>
        {full}
      </section>
    );
  }

  const moods = !found && filter !== "forYou" ? moodsIn(filter) : [];
  return (
    <section className="-mt-1.5 grid gap-1" aria-label={t.page.chooseStyle}>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h1 className="text-xl font-semibold leading-snug">{t.page.chooseStyle}</h1>
        <Button type="button" variant="secondary" size="touch-icon" className="rounded-[10px]" data-help="tour.style.search" aria-label={t.styles.search} aria-expanded={query !== null} onClick={() => setQuery(query === null ? "" : null)}><Search aria-hidden="true" /></Button>
      </div>
      {query !== null && (
        <div className="flex gap-2">
          <Input type="search" autoFocus dir="auto" aria-label={t.styles.search} placeholder={t.styles.searchHint} value={query} className="h-12 min-w-0 flex-1 rounded-[10px] px-3 text-base [&::-webkit-search-cancel-button]:hidden" onChange={(event) => search(event.target.value)} />
          <Button type="button" variant="ghost" size="touch-icon" className="size-12" aria-label={t.styles.clear} onClick={() => setQuery(query ? "" : null)}><X aria-hidden="true" /></Button>
        </div>
      )}
      {found && <p role="status" className="text-sm text-muted-foreground">{found.length ? t.styles.results(found.length) : t.styles.noResults}</p>}
      <StyleCarousel frames={frames} locale={locale} ids={ids} current={current} onSelect={onPick} />
      <div className="flex min-h-11 items-center justify-between gap-2">
        <div className="grid min-w-0">
          <bdi dir="ltr" data-help="tour.style.name" className="justify-self-start break-words text-[17px] font-semibold leading-snug" aria-live="polite">{siteTemplate(current).nameEn}</bdi>
          {current === closest && <span className="text-[13.5px] text-muted-foreground">{t.styles.closest}</span>}
        </div>
        {full}
      </div>
      {!found && (
        <div role="group" data-help="tour.style.colours" aria-label={t.styles.colourGroup} className="grid grid-cols-6 gap-1">
          {(["forYou", ...STYLE_COLOURS] as const).map((colour) => {
            const on = filter === colour;
            return (
              <button key={colour} type="button" aria-pressed={on} data-colour={colour} onClick={() => pickFilter(colour)} className={`grid min-h-11 content-start justify-items-center gap-1 py-0.5 text-center text-[11.5px] leading-tight ${on ? "font-bold" : "text-muted-foreground"}`}>
                <span aria-hidden="true" className={`size-11 rounded-full ${on ? "outline-3 outline-offset-2 outline-foreground" : ""}`} style={{ background: colour === "forYou" ? FOR_YOU_SWATCH : SWATCHES[colour] }} />
                {colour === "forYou" ? t.styles.forYou : t.styles.colours[colour]}
              </button>
            );
          })}
        </div>
      )}
      {moods.length > 0 && (
        <div role="group" aria-label={t.styles.moodGroup} className="-mx-4 flex gap-4 overflow-x-auto px-4">
          {[null, ...moods].map((value) => (
            <button key={value ?? "all"} type="button" aria-pressed={mood === value} data-mood={value ?? "all"} onClick={() => pickMood(value)}
              className={`min-h-11 min-w-11 shrink-0 border-b-2 text-sm ${mood === value ? "border-foreground font-bold" : "border-transparent text-muted-foreground"}`}>{value ? t.styles.groups[value] : t.styles.all}</button>
          ))}
        </div>
      )}
      {(!found || found.length > 0) && <StyleStrip frames={frames} ids={ids} current={current} onSelect={onPick} />}
    </section>
  );
}
