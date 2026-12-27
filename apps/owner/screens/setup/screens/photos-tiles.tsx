// Owns the tiles of the "photos" screen: each takes many photos at once and shows how many of its items have one; a big
// section is in parts that say which items they still wait for, with the switch that makes them real sections; the photos
// still to check or to send again, and the photo tips. Excludes the rules (photos-model.ts) and the work (photos-job.ts).
import { useRef, useState } from "react";
import { Camera, ChevronRight, CircleHelp, FolderTree, Loader2, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogDraft, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { ProductThumb } from "@/apps/owner/screens/catalog/product-row";
import { Switch } from "@/apps/owner/screens/live-editor/editors/controls";
import { MAX_PHOTO_BYTES, megabytes } from "../reading-files";
import { useSetup, useStepFrame } from "../step";
import { NameBoxes } from "./menu-fields";
import { say, type Lang } from "./menu-model";
import { addPhotos, dropFailed, readSplits, retryFailed, writeMenu, writeSplits, type Into, type Job, type JobState } from "./photos-job";
import { sectionName } from "./photos-items";
import { joinSections, makeSections, tilesOf, uploadGroups, type Big, type Section, type Splits, type Tile } from "./photos-model";
import { Heading, LostPhotos, problemWords, ReportLines } from "./photos-report";
import { SetupRow } from "./setup-row";
import { SetupSheet } from "./setup-sheet";

/** A tile's name: its own, or what stands for it until the owner names it. */
export function tileName(tile: Tile, among: readonly Tile[], locale: Lang): string {
  if (tile.title) return say(tile.title, locale);
  if (among.length < 2) return sectionName({ title: null }, locale);
  if (among.filter((each) => each.title).length === among.length - 1) return locale === "en" ? "Other items" : "باقي الأصناف";
  return locale === "en" ? `Group ${among.indexOf(tile) + 1}` : `المجموعة ${among.indexOf(tile) + 1}`;
}

/** The first few names of these items: "Shakshuka, Foul plate, Boiled eggs and 12 more". */
function someOf(items: Tile["items"], locale: Lang): string {
  const names = items.slice(0, 3).map((item) => say(item.title, locale)).join(locale === "en" ? ", " : "، ");
  const more = items.length - 3;
  if (more <= 0) return names;
  return locale === "en" ? `${names} and ${more} more` : `${names} و${arCount(more, ["صنف آخر", "صنفان آخران", "أصناف أخرى", "صنفًا آخر"])}`;
}

/** `wide`: a part of a big section, on its own row, saying which items it still waits for. */
function PhotoTile({ tile, name, wide, working, busy, onAdd, onOpen }: { tile: Tile; name: string; wide?: boolean; working: JobState["working"]; busy: boolean; onAdd: () => void; onOpen: () => void }) {
  const { businessId, pageId, locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const withPhoto = tile.items.filter((item) => item.imageAssetId);
  const waiting = tile.items.filter((item) => !item.imageAssetId);
  const done = withPhoto.length;
  const total = tile.items.length;
  const add = (
    <button type="button" data-add disabled={busy} aria-label={t(`Add photos to ${name}`, `أضف صورًا إلى «${name}»`)} onClick={onAdd}
      className={cn("relative grid size-9 shrink-0 place-content-center rounded-[9px] bg-background outline-none transition-transform after:absolute after:-inset-1 focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 disabled:opacity-40", wide && "size-11 rounded-xl")}>
      <Plus aria-hidden="true" className="size-5" />
    </button>
  );
  const thumbs = done > 0 && (
    // as many of the first three as the tile is wide enough for
    <span aria-hidden="true" className="flex h-9 min-w-0 flex-wrap gap-1 overflow-hidden">
      {withPhoto.slice(0, 3).map((item) => <ProductThumb key={item.id} businessId={businessId} pageId={pageId} locale={locale} product={item} className="size-9 rounded-[9px] bg-background" />)}
    </span>
  );
  const status = working ? (
    <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Loader2 aria-hidden="true" className="size-3.5 shrink-0 motion-safe:animate-spin" />
      {t(`Sorting ${enCount(working.total, "photo")}`, `نوزّع ${arCount(working.total, ["صورة واحدة", "صورتين", "صور", "صورة"])}`)}
      {working.done > 0 && working.done < working.total && <bdi dir="ltr">{working.done}/{working.total}</bdi>}
    </span>
  ) : (
    <span className="text-xs text-muted-foreground">{t(`${done} of ${total} ${done === 1 ? "has" : "have"} a photo`, `${done} من ${total} لها صورة`)}</span>
  );
  const bar = (
    <span aria-hidden="true" className="mt-1 block h-[5px] overflow-hidden rounded bg-border">
      <span className="block h-full rounded bg-foreground transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(done / total) * 100}%` }} />
    </span>
  );
  const open = "min-w-0 rounded-lg text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

  if (wide) {
    return (
      <li data-tile={tile.key} className="grid min-w-0 gap-2 rounded-2xl bg-muted p-3">
        <div className="flex items-center gap-2">
          <span className="grid min-w-0 flex-1">
            <span className="font-semibold break-words"><bdi>{name}</bdi></span>
            {status}
          </span>
          {add}
        </div>
        {thumbs}
        <button type="button" data-open onClick={onOpen} className={cn("grid gap-1", open)}>
          <span data-waiting className="text-sm break-words">
            {waiting.length ? <>{t("Waiting for photos of: ", "ننتظر صور: ")}<bdi>{someOf(waiting, locale)}</bdi></> : t("Every item has a photo.", "لكل صنف صورة.")}
          </span>
          <span className="flex items-center gap-1 text-sm font-medium">
            {t(`See all ${total}`, `اعرض الكل (${total})`)}
            <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
          </span>
          {bar}
        </button>
      </li>
    );
  }
  return (
    <li data-tile={tile.key} className="grid min-w-0 content-start gap-1.5 rounded-2xl bg-muted p-2">
      <div className="flex h-9 items-center gap-1">
        {thumbs}
        {add}
      </div>
      <button type="button" data-open onClick={onOpen} className={cn("grid gap-0.5", open)}>
        <span className="font-semibold break-words"><bdi>{name}</bdi></span>
        {status}
        {bar}
      </button>
    </li>
  );
}

export function PhotoTiles({ menu, sections, job, state, problem, onOpen, onCheck }: {
  menu: CatalogDraft; sections: Section[]; job: Job; state: JobState; problem: string; onOpen: (tileKey: string) => void; onCheck: () => void;
}) {
  const { businessId, pageId, locale, ctx, model } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<Into>({ key: "", sectionId: "" });
  const [splits, setSplits] = useState(() => readSplits(businessId, pageId));
  // the names of the parts that their items gave none
  const [naming, setNaming] = useState<{ section: Section; names: Localized[] } | null>(null);
  const [tips, setTips] = useState(false);
  const [switching, setSwitching] = useState(false);

  useStepFrame({
    hint: problemWords(state.problem, locale) || problem,
    onPrimary: () => {
      if (!state.picks.some((entry) => !entry.later)) return true;
      onCheck();
      return false;
    },
  });

  const { plain, big } = tilesOf(sections, splits);
  const add = (tile: Tile) => { target.current = { key: tile.key, sectionId: tile.sectionId, expected: tile.expected }; input.current?.click(); };
  const keep = (next: Splits) => { writeSplits(businessId, pageId, next); setSplits(next); };

  /** The parts become real sections under the names on their tiles; `typed` names the ones that had none, in order. */
  async function split(section: Section, typed: Localized[] = []) {
    const left = [...typed];
    const groups = uploadGroups(section).map((group) => {
      const name = (group.title ?? left.shift()!) as Localized;
      // one language typed fills both, as a section added by hand does
      return { title: { en: name.en.trim() || name.ar.trim(), ar: name.ar.trim() || name.en.trim() }, ids: group.items.map((item) => item.id) };
    });
    setSwitching(true);
    let made: string[] = [];
    await writeMenu(job, ctx, (now) => { const result = makeSections(now, section.id, groups); made = result.made; return result.draft; });
    keep({ ...readSplits(businessId, pageId), [section.id]: { made, title: section.title } });
    setSwitching(false);
  }
  async function join(entry: Big) {
    setSwitching(true);
    await writeMenu(job, ctx, (now) => joinSections(now, entry.section.id, entry.made!));
    keep(Object.fromEntries(Object.entries(readSplits(businessId, pageId)).filter(([id]) => id !== entry.section.id)));
    setSwitching(false);
  }
  function flip(entry: Big) {
    if (switching || state.working) return;
    if (entry.made) { void join(entry); return; }
    const unnamed = uploadGroups(entry.section).filter((group) => !group.title);
    // a part its items gave no name is named by the owner before guests see it
    if (unnamed.length) setNaming({ section: entry.section, names: unnamed.map(() => ({ en: "", ar: "" })) });
    else void split(entry.section);
  }

  const grid = (tiles: Tile[], wide?: boolean) => (
    <ul className={cn("grid gap-2", !wide && "grid-cols-2")}>
      {tiles.map((tile) => (
        <PhotoTile key={tile.key} tile={tile} name={tileName(tile, wide ? tiles : [tile], locale)} wide={Boolean(wide)} working={state.working?.key === tile.key ? state.working : null} busy={state.working !== null}
          onAdd={() => add(tile)} onOpen={() => onOpen(tile.key)} />
      ))}
    </ul>
  );

  return (
    <div className="grid gap-3">
      <input ref={input} type="file" accept="image/*" multiple hidden data-many-photos onChange={(event) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = "";
        void addPhotos(job, { ctx, into: target.current, files, model, menu });
      }} />
      <div className="grid gap-1">
        <Heading />
        <p className="text-sm text-muted-foreground">{t("One section at a time, many photos at once. We put each on its item.", "قسمًا بعد قسم، وعدة صور معًا. نضع كل صورة على صنفها.")}</p>
      </div>
      <LostPhotos job={job} state={state} sections={sections} />
      <ReportLines state={state} />
      {state.picks.length > 0 && (
        <div className="rounded-2xl border px-3">
          <SetupRow testId="unsure" icon={CircleHelp} onPress={onCheck}
            title={t(`${enCount(state.picks.length, "photo")} to check`, `${arCount(state.picks.length, ["صورة واحدة", "صورتان", "صور", "صورة"])} للمراجعة`)}
            sub={t("Say which item each one is", "حدّد صنف كل صورة")} />
        </div>
      )}
      {state.failed.length > 0 && (
        <div role="status" data-failed className="grid gap-2 rounded-2xl border p-3">
          <p className="text-sm">{t(`${enCount(state.failed.length, "photo")} did not go through. Try again, or press the section and add each one by hand.`,
            `تعذّر وضع ${arCount(state.failed.length, ["صورة واحدة", "صورتين", "صور", "صورة"])}. حاول مرة أخرى، أو اضغط القسم وأضف كل صورة بنفسك.`)}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="touch" disabled={state.working !== null} onClick={() => void retryFailed(job, { ctx, model, menu })}>{t("Try again", "حاول مرة أخرى")}</Button>
            <Button type="button" variant="ghost" size="touch" onClick={() => dropFailed(job)}>{t("Leave them out", "اتركها")}</Button>
          </div>
        </div>
      )}
      {plain.length > 0 && grid(plain)}
      {big.map((entry) => {
        const n = entry.tiles.length;
        const items = entry.tiles.reduce((sum, tile) => sum + tile.items.length, 0);
        const name = sectionName({ title: entry.title }, locale);
        const names = entry.tiles.map((tile) => tileName(tile, entry.tiles, locale));
        return (
          <section key={entry.section.id} data-big={entry.section.id} className="grid gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground">
              {entry.made
                ? t(`${name}, now ${n} sections`, `«${name}» صار ${arCount(n, ["قسمًا واحدًا", "قسمين", "أقسام", "قسمًا"])}`)
                : t(`${name} has ${items} items, so it is in ${n} groups`, `في «${name}» ${arCount(items, ["صنف واحد", "صنفان", "أصناف", "صنفًا"])}، فقسمناه ${arCount(n, ["مجموعة واحدة", "مجموعتين", "مجموعات", "مجموعة"])}`)}
            </h2>
            {grid(entry.tiles, true)}
            {entry.section.id && (
              <div aria-busy={switching} data-row="split" className="flex min-h-14 items-center gap-3 border-b py-1.5">
                {/* its own row, not SetupRow: the title must wrap on a narrow phone */}
                <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><FolderTree className="size-5" /></span>
                <span className="grid min-w-0 flex-1">
                  <span className="font-semibold">{n === 2 ? t("Make these 2 real sections", "اجعلهما قسمين حقيقيين") : t(`Make these ${n} real sections`, `اجعلها ${n} أقسام حقيقية`)}</span>
                  <span className="text-sm break-words text-muted-foreground">{entry.made
                    ? t(`On: guests see ${names.join(", ")}`, `مفعّل: يرى العميل ${names.map((each) => `«${each}»`).join("، ")}`)
                    : t(`Off: guests see one ${name}`, `متوقف: يرى العميل قسم «${name}» واحدًا`)}</span>
                </span>
                <Switch checked={Boolean(entry.made)} label={t(`Real sections for ${name}`, `أقسام حقيقية من «${name}»`)} onCheckedChange={() => flip(entry)} />
              </div>
            )}
          </section>
        );
      })}
      <div>
        <SetupRow testId="tips" icon={Camera} title={t("Good photo tips", "نصائح لصورة جيدة")} sub={t(`Up to ${megabytes(MAX_PHOTO_BYTES)} MB each`, `حتى ${megabytes(MAX_PHOTO_BYTES)} ميجابايت للصورة`)} onPress={() => setTips(true)} />
      </div>

      <SetupSheet open={tips} locale={locale} title={t("Good photo tips", "نصائح لصورة جيدة")} onClose={() => setTips(false)}>
        <ul className="grid list-disc gap-2 ps-5 text-[15px]">
          <li>{t("Daylight near a window is best. No flash.", "الأفضل ضوء النهار قرب نافذة، دون فلاش.")}</li>
          <li>{t("One item in each photo, filling most of it.", "صنف واحد في كل صورة، يملأ معظمها.")}</li>
          <li>{t("A clean, plain table behind it.", "خلفية بسيطة، مثل طاولة نظيفة.")}</li>
          <li>{t("No writing or stickers on the photo.", "دون كتابة أو ملصقات على الصورة.")}</li>
        </ul>
      </SetupSheet>
      <SetupSheet open={naming !== null} locale={locale} title={naming && naming.names.length > 1 ? t("Name the new sections", "سمِّ الأقسام الجديدة") : t("Name the new section", "سمِّ القسم الجديد")} onClose={() => setNaming(null)}>
        {naming && (
          <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); setNaming(null); void split(naming.section, naming.names); }}>
            <p className="text-sm text-muted-foreground">{t("Guests see this name on your menu.", "يرى العملاء هذا الاسم في قائمتك.")}</p>
            {uploadGroups(naming.section).filter((group) => !group.title).map((group, index) => (
              <fieldset key={group.key} className="grid gap-2">
                <legend className="mb-2 text-sm break-words"><bdi>{someOf(group.items, locale)}</bdi></legend>
                <NameBoxes locale={locale} value={naming.names[index]!} onChange={(next) => setNaming({ ...naming, names: naming.names.map((each, at) => (at === index ? next : each)) })} />
              </fieldset>
            ))}
            <Button type="submit" size="touch" className="h-[52px] rounded-xl text-base font-semibold" disabled={naming.names.some((value) => !value.en.trim() && !value.ar.trim())}>{t("Make them real sections", "اجعلها أقسامًا حقيقية")}</Button>
          </form>
        )}
      </SetupSheet>
    </div>
  );
}
