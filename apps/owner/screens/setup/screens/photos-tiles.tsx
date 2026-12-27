// Owns the section tiles of the "photos" screen: each takes many photos at once and shows how many of its items have one,
// a big section in two groups with the switch that makes them real sections, the photos still to check or to send again,
// and the photo tips. Excludes the rules (photos-model.ts) and the work (photos-job.ts).
import { useRef, useState } from "react";
import { Camera, CircleHelp, FolderTree, Loader2, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogDraft, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { ProductThumb } from "@/apps/owner/screens/catalog/product-row";
import { Switch } from "@/apps/owner/screens/live-editor/editors/controls";
import { MAX_PHOTO_BYTES, megabytes } from "../reading-files";
import { useSetup, useStepFrame } from "../step";
import { NameBoxes } from "./menu-fields";
import { say } from "./menu-model";
import { addPhotos, dropFailed, readSplits, retryFailed, writeMenu, writeSplits, type Job, type JobState } from "./photos-job";
import { sectionName } from "./photos-items";
import { joinSections, makeSections, uploadGroups, type Group, type Section, type Splits } from "./photos-model";
import { Heading, problemWords, ReportLines } from "./photos-report";
import { SetupRow } from "./setup-row";
import { SetupSheet } from "./setup-sheet";

type Tile = Group & { sectionId: string; name: string };

function PhotoTile({ tile, working, busy, onAdd, onOpen }: { tile: Tile; working: JobState["working"]; busy: boolean; onAdd: () => void; onOpen: () => void }) {
  const { businessId, pageId, locale } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const withPhoto = tile.items.filter((item) => item.imageAssetId);
  const done = withPhoto.length;
  const total = tile.items.length;
  return (
    <li data-tile={tile.key} className="grid min-w-0 content-start gap-1.5 rounded-2xl bg-muted p-2">
      <div className="flex h-9 items-center gap-1">
        {done > 0 && (
          // as many of the first three as the tile is wide enough for
          <span aria-hidden="true" className="flex h-9 min-w-0 flex-wrap gap-1 overflow-hidden">
            {withPhoto.slice(0, 3).map((item) => <ProductThumb key={item.id} businessId={businessId} pageId={pageId} locale={locale} product={item} className="size-9 rounded-[9px] bg-background" />)}
          </span>
        )}
        <button type="button" data-add disabled={busy} aria-label={t(`Add photos to ${tile.name}`, `أضف صورًا إلى «${tile.name}»`)} onClick={onAdd}
          className="relative grid size-9 shrink-0 place-content-center rounded-[9px] bg-background outline-none transition-transform after:absolute after:-inset-1 focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 disabled:opacity-40">
          <Plus aria-hidden="true" className="size-5" />
        </button>
      </div>
      <button type="button" data-open onClick={onOpen} className="grid min-w-0 gap-0.5 rounded-lg text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="font-semibold break-words"><bdi>{tile.name}</bdi></span>
        {working ? (
          <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 aria-hidden="true" className="size-3.5 shrink-0 motion-safe:animate-spin" />
            {t(`Sorting ${enCount(working.total, "photo")}`, `نوزّع ${arCount(working.total, ["صورة واحدة", "صورتين", "صور", "صورة"])}`)}
            {working.done > 0 && working.done < working.total && <bdi dir="ltr">{working.done}/{working.total}</bdi>}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">{t(`${done} of ${total} ${done === 1 ? "has" : "have"} a photo`, `${done} من ${total} لها صورة`)}</span>
        )}
        <span aria-hidden="true" className="mt-1 block h-[5px] overflow-hidden rounded bg-border">
          <span className="block h-full rounded bg-foreground transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${(done / total) * 100}%` }} />
        </span>
      </button>
    </li>
  );
}

/** A section filled in groups: cut by the screen, or already made into real sections by the switch. */
type Big = { section: Section; name: string; tiles: Tile[]; made: string[] | null };

export function PhotoTiles({ menu, sections, job, state, problem, onOpen, onCheck }: {
  menu: CatalogDraft; sections: Section[]; job: Job; state: JobState; problem: string; onOpen: (sectionId: string) => void; onCheck: () => void;
}) {
  const { businessId, pageId, locale, ctx, model } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef("");
  const [splits, setSplits] = useState(() => readSplits(businessId, pageId));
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

  const tileOf = (section: Section, group: Group): Tile => ({ ...group, sectionId: section.id, name: group.title ? say(group.title, locale) : sectionName(section, locale) });
  const plain: Tile[] = [];
  const big: Big[] = [];
  const taken = new Set<string>();
  for (const section of sections) {
    if (taken.has(section.id)) continue;
    const made = (splits[section.id] ?? []).map((id) => sections.find((each) => each.id === id)).filter((each): each is Section => Boolean(each));
    if (made.length) {
      made.forEach((each) => taken.add(each.id));
      big.push({ section, name: sectionName(section, locale), made: made.map((each) => each.id), tiles: [section, ...made].map((each) => tileOf(each, { key: each.id, title: each.title, items: each.items })) });
      continue;
    }
    const groups = uploadGroups(section);
    if (groups.length === 1) plain.push(tileOf(section, groups[0]!));
    else big.push({ section, name: sectionName(section, locale), made: null, tiles: groups.map((group) => tileOf(section, group)) });
  }

  const add = (sectionId: string) => { target.current = sectionId; input.current?.click(); };
  const keep = (next: Splits) => { writeSplits(businessId, pageId, next); setSplits(next); };

  async function split(section: Section, groups: Array<{ title: Localized; ids: string[] }>) {
    setSwitching(true);
    let made: string[] = [];
    await writeMenu(job, ctx, (now) => { const result = makeSections(now, section.id, groups); made = result.made; return result.draft; });
    keep({ ...readSplits(businessId, pageId), [section.id]: made });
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
    const later = uploadGroups(entry.section).slice(1);
    const names = later.map((group) => ({ en: group.title?.en ?? "", ar: group.title?.ar ?? "" }));
    // a group named only by its number is named by the owner before guests see it
    if (later.some((group) => group.numbered)) setNaming({ section: entry.section, names });
    else void split(entry.section, later.map((group, index) => ({ title: names[index]!, ids: group.items.map((item) => item.id) })));
  }

  const grid = (tiles: Tile[]) => (
    <ul className="grid grid-cols-2 gap-2">
      {tiles.map((tile) => (
        <PhotoTile key={tile.key} tile={tile} working={state.working && state.working.sectionId === tile.sectionId ? state.working : null} busy={state.working !== null}
          onAdd={() => add(tile.sectionId)} onOpen={() => onOpen(tile.sectionId)} />
      ))}
    </ul>
  );

  return (
    <div className="grid gap-3">
      <input ref={input} type="file" accept="image/*" multiple hidden data-many-photos onChange={(event) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = "";
        void addPhotos(job, { ctx, sectionId: target.current, files, model, menu });
      }} />
      <div className="grid gap-1">
        <Heading />
        <p className="text-sm text-muted-foreground">{t("One section at a time, many photos at once. We put each on its item.", "قسمًا بعد قسم، وعدة صور معًا. نضع كل صورة على صنفها.")}</p>
      </div>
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
        const names = entry.tiles.map((tile) => tile.name);
        return (
          <section key={entry.section.id} data-big={entry.section.id} className="grid gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground">
              {entry.made
                ? t(`${entry.name}, now ${n} sections`, `«${entry.name}» صار ${arCount(n, ["قسمًا واحدًا", "قسمين", "أقسام", "قسمًا"])}`)
                : t(`${entry.name} has ${items} items, so it is in ${n} groups`, `في «${entry.name}» ${arCount(items, ["صنف واحد", "صنفان", "أصناف", "صنفًا"])}، فقسمناه ${arCount(n, ["مجموعة واحدة", "مجموعتين", "مجموعات", "مجموعة"])}`)}
            </h2>
            {grid(entry.tiles)}
            {entry.section.id && (
              <div aria-busy={switching} data-row="split" className="flex min-h-14 items-center gap-3 border-b py-1.5">
                {/* its own row, not SetupRow: the title must wrap on a narrow phone */}
                <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><FolderTree className="size-5" /></span>
                <span className="grid min-w-0 flex-1">
                  <span className="font-semibold">{n === 2 ? t("Make these 2 real sections", "اجعلهما قسمين حقيقيين") : t(`Make these ${n} real sections`, `اجعلها ${n} أقسام حقيقية`)}</span>
                  <span className="text-sm break-words text-muted-foreground">{entry.made
                    ? t(`On: guests see ${names.join(" and ")}`, `مفعّل: يرى العميل ${names.map((name) => `«${name}»`).join(" و")}`)
                    : t(`Off: guests see one ${entry.name}`, `متوقف: يرى العميل قسم «${entry.name}» واحدًا`)}</span>
                </span>
                <Switch checked={Boolean(entry.made)} label={t(`Real sections for ${entry.name}`, `أقسام حقيقية من «${entry.name}»`)} onCheckedChange={() => flip(entry)} />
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
      <SetupSheet open={naming !== null} locale={locale} title={t("Name the new section", "سمِّ القسم الجديد")} onClose={() => setNaming(null)}>
        {naming && (
          <form className="grid gap-3" onSubmit={(event) => {
            event.preventDefault();
            const later = uploadGroups(naming.section).slice(1);
            setNaming(null);
            void split(naming.section, later.map((group, index) => ({ title: naming.names[index]!, ids: group.items.map((item) => item.id) })));
          }}>
            <p className="text-sm text-muted-foreground">{t("Guests see this name on your menu.", "يرى العملاء هذا الاسم في قائمتك.")}</p>
            {naming.names.map((value, index) => (
              <NameBoxes key={index} locale={locale} value={value} onChange={(next) => setNaming({ ...naming, names: naming.names.map((each, at) => (at === index ? next : each)) })} />
            ))}
            <Button type="submit" size="touch" className="h-[52px] rounded-xl text-base font-semibold" disabled={naming.names.some((value) => !value.en.trim() && !value.ar.trim())}>{t("Make them real sections", "اجعلها أقسامًا حقيقية")}</Button>
          </form>
        )}
      </SetupSheet>
    </div>
  );
}
